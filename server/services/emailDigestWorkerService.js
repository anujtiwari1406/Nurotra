const User = require("../models/User");
const InboxEmail = require("../models/InboxEmail");
const EmailDigestLog = require("../models/EmailDigestLog");
const { classifyAndStore } = require("./emailTriageService");
const OpenAI = require("openai");

let _openai = null;
const getOpenAI = () => {
    if (!_openai) _openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    return _openai;
};

// ─── Digest windows in IST (UTC+5:30) ────────────────────────────────────
// Slot 1: 08:00 IST = 02:30 UTC
// Slot 2: 14:00 IST = 08:30 UTC
// Slot 3: 20:00 IST = 14:30 UTC
const DIGEST_SLOTS = [
    { slot: 1, utcHour: 2,  utcMinute: 30, label: "Morning"   },
    { slot: 2, utcHour: 8,  utcMinute: 30, label: "Afternoon"  },
    { slot: 3, utcHour: 14, utcMinute: 30, label: "Evening"    }
];

// Delay between processing each user during scrape cycle (ms)
const INTER_USER_DELAY_MS = 2000;

// Max users to process per scrape cycle
const MAX_USERS_PER_CYCLE = 50;

/**
 * Email Digest Worker Service
 * Two loops:
 *  A) Scraper: every 15 min — fetch new Gmail emails for all connected users, classify, store
 *  B) Digest Scheduler: every 5 min — check if a digest window is due, build + deliver it
 */
class EmailDigestWorkerService {
    constructor() {
        this.scraperInterval = null;
        this.digestInterval = null;
        this.isScraping = false;
        this.isDigesting = false;
    }

    start() {
        console.log("📬 Email Digest Worker Service started.");
        console.log("   Scraper: every 15 minutes | Digest: 08:00, 14:00, 20:00 IST");

        // Scraper: every 15 minutes (900,000 ms)
        this.scraperInterval = setInterval(() => this.runScraperCycle(), 15 * 60 * 1000);

        // Digest scheduler: every 5 minutes (300,000 ms)
        this.digestInterval = setInterval(() => this.checkAndSendDigests(), 5 * 60 * 1000);

        // Run once on startup (delayed by 30s to let server settle)
        setTimeout(() => {
            this.runScraperCycle().catch(e => console.error("[DigestWorker] Initial scrape error:", e));
        }, 30000);
    }

    stop() {
        if (this.scraperInterval) clearInterval(this.scraperInterval);
        if (this.digestInterval) clearInterval(this.digestInterval);
        console.log("📬 Email Digest Worker Service stopped.");
    }

    // ─── Loop A: Scraper ───────────────────────────────────────────────────
    async runScraperCycle() {
        if (this.isScraping) {
            console.log("[DigestWorker] Scraper already running, skipping cycle.");
            return;
        }
        this.isScraping = true;
        const startTime = Date.now();

        try {
            // Get all users with Gmail connected
            const users = await User.find({
                gmailRefreshToken: { $exists: true, $ne: null, $ne: "" }
            }).select("_id gmailRefreshToken gmailEmail").limit(MAX_USERS_PER_CYCLE).lean();

            if (users.length === 0) {
                console.log("[DigestWorker] No users with Gmail connected. Skipping scrape.");
                return;
            }

            console.log(`[DigestWorker] 🔍 Scraping inbox for ${users.length} user(s)...`);

            const EmailAdapter = require("./communication/adapters/EmailAdapter");
            const adapter = new EmailAdapter();

            for (const user of users) {
                try {
                    // Find the most recent email we have stored for this user
                    const lastStored = await InboxEmail.findOne({ userId: user._id })
                        .sort({ receivedAt: -1 })
                        .select("receivedAt")
                        .lean();

                    const sinceDate = lastStored
                        ? new Date(lastStored.receivedAt.getTime() - 5 * 60 * 1000) // 5 min overlap to avoid gaps
                        : new Date(Date.now() - 24 * 60 * 60 * 1000); // Default: last 24h on first scrape

                    const rawEmails = await adapter.getMessagesSince(user._id.toString(), sinceDate, 25);

                    if (rawEmails.length > 0) {
                        const saved = await classifyAndStore(user._id.toString(), rawEmails);
                        if (saved.length > 0) {
                            console.log(`[DigestWorker] ✅ User ${user._id}: +${saved.length} new emails classified`);
                        }
                    }

                    // Polite delay between users to avoid Gmail rate limits
                    await new Promise(r => setTimeout(r, INTER_USER_DELAY_MS));
                } catch (userErr) {
                    console.error(`[DigestWorker] Scrape failed for user ${user._id}:`, userErr.message);
                    // Continue to next user — one failure shouldn't stop the cycle
                }
            }

            const duration = ((Date.now() - startTime) / 1000).toFixed(1);
            console.log(`[DigestWorker] Scraper cycle complete in ${duration}s`);
        } catch (err) {
            console.error("[DigestWorker] Scraper cycle error:", err.message);
        } finally {
            this.isScraping = false;
        }
    }

    // ─── Loop B: Digest Scheduler ──────────────────────────────────────────
    async checkAndSendDigests() {
        if (this.isDigesting) return;
        this.isDigesting = true;

        try {
            const now = new Date();
            const utcHour = now.getUTCHours();
            const utcMinute = now.getUTCMinutes();

            // Check if we're within 5 minutes of any digest window
            const dueSlot = DIGEST_SLOTS.find(slot => {
                const diffMinutes = (utcHour * 60 + utcMinute) - (slot.utcHour * 60 + slot.utcMinute);
                return diffMinutes >= 0 && diffMinutes < 5; // within the 5-minute check window
            });

            if (!dueSlot) return; // Not a digest window

            const dateStr = now.toISOString().split("T")[0]; // "YYYY-MM-DD"
            console.log(`[DigestWorker] 📊 Digest slot ${dueSlot.slot} (${dueSlot.label}) triggered for ${dateStr}`);

            // Get all users with Gmail connected
            const users = await User.find({
                gmailRefreshToken: { $exists: true, $ne: null, $ne: "" }
            }).select("_id").limit(MAX_USERS_PER_CYCLE).lean();

            for (const user of users) {
                try {
                    await this.sendDigestToUser(user._id.toString(), dueSlot, dateStr, now);
                    await new Promise(r => setTimeout(r, 500)); // brief delay between users
                } catch (e) {
                    console.error(`[DigestWorker] Digest failed for user ${user._id}:`, e.message);
                }
            }
        } catch (err) {
            console.error("[DigestWorker] Digest scheduler error:", err.message);
        } finally {
            this.isDigesting = false;
        }
    }

    async sendDigestToUser(userId, slot, dateStr, now) {
        // 1. Check if digest already sent for this slot+day (idempotency)
        const existing = await EmailDigestLog.findOne({
            userId, digestDate: dateStr, digestSlot: slot.slot
        }).lean();

        if (existing) {
            // Already sent — skip silently
            return;
        }

        // 2. Collect all emails NOT yet in a digest
        const windowStart = this._getWindowStart(slot, dateStr);
        const windowEnd = now;

        const pendingEmails = await InboxEmail.find({
            userId,
            isNotifiedInDigest: false,
            receivedAt: { $gte: windowStart, $lte: windowEnd }
        }).sort({ receivedAt: -1 }).lean();

        // If no emails at all, still log the digest (so we don't repeat checking)
        const { isSocialOrBrandDomain, NOISE_SENDER_PATTERNS } = require("./emailTriageService");
        const realEmails = pendingEmails.filter(e => 
            e.classification?.category === "real" &&
            !isSocialOrBrandDomain(e.senderEmail) &&
            !NOISE_SENDER_PATTERNS.some(p => p.test(e.senderEmail)) &&
            !/(wants to connect|connection request|invitation to connect)/i.test(e.subject)
        );
        const totalCount = pendingEmails.length;
        const realCount = realEmails.length;
        const filteredCount = totalCount - realCount;

        // 3. Generate AI summary
        const summaryText = await this._generateDigestSummary(realEmails, slot.label, userId);

        // 4. Top emails snapshot (up to 5)
        const topEmails = realEmails.slice(0, 5).map(e => ({
            sender: e.sender,
            subject: e.subject,
            summary: e.classification?.summary || e.snippet?.substring(0, 100),
            urgency: e.classification?.urgency || "none",
            priority: e.classification?.priority || 0
        }));

        // 5. Save digest log (upsert to handle any race condition)
        const digestLog = await EmailDigestLog.create({
            userId,
            digestSlot: slot.slot,
            digestDate: dateStr,
            deliveredAt: now,
            window: { from: windowStart, to: windowEnd },
            totalScraped: totalCount,
            realEmailCount: realCount,
            filteredCount,
            summaryText,
            emailIds: pendingEmails.map(e => e._id),
            topEmails
        });

        // 6. Mark all pending emails as notified
        if (pendingEmails.length > 0) {
            await InboxEmail.updateMany(
                { _id: { $in: pendingEmails.map(e => e._id) } },
                { $set: { isNotifiedInDigest: true, digestId: digestLog._id } }
            );
        }

        // 7. Push via Socket.io (if user is online)
        const socketDelivered = this._pushToSocket(userId, {
            type: "email_digest",
            digestId: digestLog._id.toString(),
            slot: slot.slot,
            slotLabel: slot.label,
            dateStr,
            totalScraped: totalCount,
            realCount,
            filteredCount,
            summaryText,
            topEmails
        });

        // 8. Update delivery status
        await EmailDigestLog.findByIdAndUpdate(digestLog._id, {
            socketDelivered,
            wasDeliveredLive: socketDelivered
        });

        console.log(`[DigestWorker] ✉️ ${slot.label} digest sent to user ${userId}: ${realCount} real / ${totalCount} total (socket: ${socketDelivered})`);
    }

    /**
     * Generate an AI summary paragraph for the digest.
     */
    async _generateDigestSummary(realEmails, slotLabel, userId) {
        if (realEmails.length === 0) {
            return `Good ${slotLabel.toLowerCase()}! Your inbox is clear — no important emails since the last check.`;
        }

        const emailList = realEmails.slice(0, 8).map(e =>
            `- FROM: ${e.sender} | SUBJECT: ${e.subject} | ${e.classification?.summary || e.snippet?.substring(0, 80)}`
        ).join("\n");

        const openai = getOpenAI();
        try {
            const response = await openai.chat.completions.create({
                model: "gpt-4o-mini",
                messages: [{
                    role: "user",
                    content: `Write a brief, professional email digest summary for a busy professional. This is their ${slotLabel} digest.

Important emails to summarize:
${emailList}

Write 2-3 sentences max. Be direct, highlight urgency if any. Start with a greeting appropriate to the time (${slotLabel}). Don't use markdown.`
                }],
                temperature: 0.5,
                max_tokens: 150
            });

            return response.choices[0].message.content.trim();
        } catch (err) {
            console.warn("[DigestWorker] AI summary failed, using fallback:", err.message);
            const urgentCount = realEmails.filter(e => e.classification?.urgency === "high").length;
            return `${slotLabel} update: You have ${realEmails.length} important email${realEmails.length > 1 ? "s" : ""}${urgentCount > 0 ? ` including ${urgentCount} marked high urgency` : ""}. Check your Nurotra inbox to review and reply.`;
        }
    }

    /**
     * Compute the start of a digest window for a given slot and date.
     */
    _getWindowStart(slot, dateStr) {
        // Each slot covers from the previous slot's time to current
        const slotIndex = DIGEST_SLOTS.findIndex(s => s.slot === slot.slot);
        if (slotIndex === 0) {
            // Morning slot: cover from previous evening (yesterday 14:30 UTC)
            const yesterday = new Date(dateStr);
            yesterday.setDate(yesterday.getDate() - 1);
            return new Date(`${yesterday.toISOString().split("T")[0]}T14:30:00Z`);
        }
        const prevSlot = DIGEST_SLOTS[slotIndex - 1];
        return new Date(`${dateStr}T${String(prevSlot.utcHour).padStart(2, "0")}:${String(prevSlot.utcMinute).padStart(2, "0")}:00Z`);
    }

    /**
     * Push event to user via Socket.io. Returns true if user was online.
     */
    _pushToSocket(userId, payload) {
        try {
            const { getIO } = require("../socket/socketHandler");
            const io = getIO();
            if (!io) return false;

            // Each authenticated user auto-joins a room named by their userId
            const room = userId.toString();
            const sockets = io.sockets.adapter.rooms.get(room);
            const isOnline = sockets && sockets.size > 0;

            io.to(room).emit("email_digest", payload);
            return isOnline;
        } catch (e) {
            console.warn("[DigestWorker] Socket push failed:", e.message);
            return false;
        }
    }
}

module.exports = new EmailDigestWorkerService();
