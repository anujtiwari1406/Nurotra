const OpenAI = require("openai");
const Contact = require("../models/Contact");
const InboxEmail = require("../models/InboxEmail");
const User = require("../models/User");

// Lazy OpenAI client — initialized on first use to avoid module-load-time errors
let _openai = null;
const getOpenAI = () => {
    if (!_openai) _openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    return _openai;
};

// ─── Heuristic noise patterns (zero-token pre-filter) ──────────────────────
const NOISE_SENDER_PATTERNS = [
    /noreply/i, /no-reply/i, /donotreply/i, /mailer-daemon/i,
    /notifications?@/i, /newsletter@/i, /updates?@/i, /automated@/i,
    /bounce@/i, /postmaster@/i
];

const NOISE_SUBJECT_PATTERNS = [
    /\[newsletter\]/i, /unsubscribe/i, /\d+%\s*off/i, /your receipt/i,
    /order confirm/i, /transaction id/i, /verify your email/i,
    /you have a new notification/i, /weekly digest/i, /monthly digest/i,
    /alert:/i, /auto-generated/i, /do not reply/i, /security alert/i,
    /password reset/i, /account summary/i, /invoice #/i
];

const PROMO_SUBJECT_PATTERNS = [
    /sale/i, /offer/i, /deal/i, /discount/i, /coupon/i,
    /limited time/i, /exclusive/i, /free shipping/i, /flash sale/i
];

/**
 * Heuristic pre-classifier: zero OpenAI tokens used.
 * Returns { category, priority, requiredAction, urgency, method: 'heuristic' } or null if ambiguous.
 */
function heuristicClassify(email) {
    const { sender = "", senderEmail = "", subject = "" } = email;

    // Check sender domain for obvious noise
    const isNoiseSender = NOISE_SENDER_PATTERNS.some(p => p.test(senderEmail) || p.test(sender));
    if (isNoiseSender) {
        return { category: "notification", priority: 5, summary: "Automated notification email", requiredAction: "archive", urgency: "none", method: "heuristic" };
    }

    // Check subject for promotional patterns
    const isPromo = PROMO_SUBJECT_PATTERNS.some(p => p.test(subject));
    if (isPromo) {
        return { category: "promotional", priority: 10, summary: "Promotional or marketing email", requiredAction: "archive", urgency: "none", method: "heuristic" };
    }

    // Check subject for newsletter/notification patterns
    const isNoise = NOISE_SUBJECT_PATTERNS.some(p => p.test(subject));
    if (isNoise) {
        return { category: "newsletter", priority: 8, summary: "Newsletter or automated digest", requiredAction: "archive", urgency: "none", method: "heuristic" };
    }

    // Ambiguous — needs AI
    return null;
}

/**
 * Batch-classify emails with GPT-4o-mini.
 * Processes in groups of 15 to minimize API calls.
 */
async function aiClassifyBatch(emails) {
    if (!emails.length) return [];
    const openai = getOpenAI();

    const emailList = emails.map((e, i) =>
        `[${i}] FROM: ${e.sender} <${e.senderEmail}> | SUBJECT: ${e.subject} | PREVIEW: ${e.snippet?.substring(0, 120) || ""}` 
    ).join("\n");

    const prompt = `You are an email triage AI. Classify each email below as one of: real, newsletter, notification, promotional, spam.

"real" = a genuine email from a human requiring attention (colleague, client, friend, recruiter, etc.)
"newsletter" = subscription content, blog updates, digests
"notification" = automated system/app notifications, alerts, receipts
"promotional" = marketing, sales, offers
"spam" = unsolicited junk

For each classified as "real", also assign:
- priority: 0-100 (100 = extremely urgent from important person)
- summary: one short sentence describing what the email is about
- requiredAction: "reply" | "review" | "archive" | "none"
- urgency: "high" | "medium" | "low"

Respond with ONLY a valid JSON array. One object per email, index matching the input [0], [1], etc.

Format:
[
  { "index": 0, "category": "real", "priority": 75, "summary": "Meeting invite from John", "requiredAction": "reply", "urgency": "high" },
  { "index": 1, "category": "newsletter", "priority": 5, "summary": "Weekly digest", "requiredAction": "archive", "urgency": "none" }
]

Emails to classify:
${emailList}`;

    try {
        const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: prompt }],
            temperature: 0.1,
            response_format: { type: "json_object" }
        });

        const raw = response.choices[0].message.content;
        const parsed = JSON.parse(raw);
        // Handle both array at root and wrapped { results: [...] }
        const arr = Array.isArray(parsed) ? parsed : (parsed.results || parsed.classifications || Object.values(parsed)[0] || []);
        return arr;
    } catch (err) {
        console.error("[emailTriageService] AI batch classify failed:", err.message);
        // Return fallback classifications
        return emails.map((_, i) => ({
            index: i,
            category: "real",
            priority: 30,
            summary: "Unclassified email",
            requiredAction: "review",
            urgency: "low"
        }));
    }
}

/**
 * Main triage function: classify and store a batch of raw email objects.
 * @param {string} userId
 * @param {Array} rawEmails - from EmailAdapter.readMessages() or getMessagesSince()
 * @returns {Array} classified emails (InboxEmail documents)
 */
async function classifyAndStore(userId, rawEmails) {
    if (!rawEmails || rawEmails.length === 0) return [];

    const newlyClassified = [];
    const needsAI = [];
    const heuristicResults = [];

    // Step 1: Deduplicate — skip already-stored emails
    const existingIds = new Set(
        (await InboxEmail.find({ userId, gmailMessageId: { $in: rawEmails.map(e => e.gmailMessageId) } })
            .select("gmailMessageId").lean()
        ).map(e => e.gmailMessageId)
    );

    const freshEmails = rawEmails.filter(e => !existingIds.has(e.gmailMessageId));
    if (freshEmails.length === 0) {
        console.log(`[emailTriageService] All ${rawEmails.length} emails already stored for user ${userId}`);
        return [];
    }

    // Step 2: Heuristic pre-filter
    for (let i = 0; i < freshEmails.length; i++) {
        const email = freshEmails[i];
        const hResult = heuristicClassify(email);
        if (hResult) {
            heuristicResults.push({ email, classification: hResult });
        } else {
            needsAI.push({ index: i, email });
        }
    }

    // Step 3: AI classify ambiguous ones (batch)
    let aiResults = [];
    if (needsAI.length > 0) {
        const aiEmails = needsAI.map(n => n.email);
        // Batch in groups of 15
        for (let i = 0; i < aiEmails.length; i += 15) {
            const batch = aiEmails.slice(i, i + 15);
            const batchResults = await aiClassifyBatch(batch);
            aiResults.push(...batchResults.map((r, j) => ({ email: aiEmails[i + j], classification: { ...r, method: "ai" } })));
        }
    }

    // Step 4: Enrich with contact matching + store in DB
    const allClassified = [...heuristicResults, ...aiResults];

    for (const { email, classification } of allClassified) {
        try {
            // Contact matching — boost priority if known contact
            let contactId = null;
            if (email.senderEmail) {
                const contact = await Contact.findOne({ userId, email: email.senderEmail }).lean();
                if (contact) {
                    contactId = contact._id;
                    // Known contact → boost priority by 20 points (cap at 100)
                    classification.priority = Math.min(100, (classification.priority || 30) + 20);
                }
            }

            const doc = await InboxEmail.create({
                userId,
                gmailMessageId: email.gmailMessageId,
                sender: email.sender || "",
                senderEmail: email.senderEmail || "",
                subject: email.subject || "(No Subject)",
                snippet: email.snippet || email.message || "",
                receivedAt: email.receivedAt || new Date(),
                classification: {
                    category: classification.category || "unclassified",
                    priority: classification.priority || 0,
                    summary: classification.summary || "",
                    requiredAction: classification.requiredAction || "none",
                    urgency: classification.urgency || "none"
                },
                contactId,
                classificationMethod: classification.method || "fallback"
            });

            newlyClassified.push(doc);
        } catch (err) {
            if (err.code === 11000) {
                // Duplicate key — race condition between workers, skip silently
                continue;
            }
            console.error(`[emailTriageService] Failed to store email ${email.gmailMessageId}:`, err.message);
        }
    }

    // Step 4.5: Phase 2 Inbound Reply Detection for Follow-Up Tracker
    // If we receive an email from someone we were waiting on, cancel the follow-up timer.
    const senders = newlyClassified.map(e => e.senderEmail).filter(Boolean);
    if (senders.length > 0) {
        try {
            const CommMessage = require("../models/CommMessage");
            const updateResult = await CommMessage.updateMany(
                { 
                    userId, 
                    direction: "sent", 
                    "followUp.enabled": true, 
                    recipientEmail: { $in: senders } 
                },
                { 
                    $set: { 
                        replyReceived: true, 
                        "followUp.enabled": false, 
                        repliedAt: new Date() 
                    } 
                }
            );
            if (updateResult.modifiedCount > 0) {
                console.log(`[emailTriageService] Marked ${updateResult.modifiedCount} pending follow-ups as replied.`);
            }
        } catch (err) {
            console.error(`[emailTriageService] Follow-Up Tracker inbound reply detection failed:`, err.message);
        }
    }

    // Step 5: Auto-Hold Reply for High Urgency Emails
    const highUrgencyEmails = newlyClassified.filter(e => e.classification.category === "real" && e.classification.urgency === "high");
    if (highUrgencyEmails.length > 0) {
        console.log(`[emailTriageService] Triggering Auto-Hold for ${highUrgencyEmails.length} high urgency emails.`);
        const EmailAdapter = require("./communication/adapters/EmailAdapter");
        const emailAdapter = new EmailAdapter();
        const openai = getOpenAI();
        const Contact = require("../models/Contact");

        const User = require("../models/User");
        const userDoc = await User.findById(userId);
        let userName = userDoc ? (userDoc.fullName || userDoc.name) : null;
        
        const signOffText = (userName && userName.trim() !== "" && userName.toLowerCase() !== "user" && userName.toLowerCase() !== "the user")
        ? `\n5. Sign off with the sender's name: "${userName}". Do NOT use placeholders like [Your Name] or [Name].`
        : `\n5. Sign off with a generic closing like "Best regards," and nothing else. Do NOT use any bracketed placeholders for names.`;

        for (const emailDoc of highUrgencyEmails) {
            try {
                // Privacy Check: Is automation allowed for this sender?
                const contact = await Contact.findOne({ userId, email: emailDoc.senderEmail });
                if (contact && contact.allowAutomation === false) {
                    console.log(`[emailTriageService] Skipping Auto-Hold for ${emailDoc.senderEmail} due to strict privacy/no-automation rules.`);
                    continue; // Skip holding reply
                }

                // Tone Enforcer: AI guesses relationship and drafts a holding reply
                const prompt = `You are a professional assistant for an academic/professor. 
Draft a short, polite holding reply acknowledging receipt of this email.
CRITICAL RULES:
1. Do NOT use the word "busy". 
2. Politely and respectfully ask for a bit of time to review the matter.
3. Guess the relationship (Junior/Student, Peer/Colleague, Senior/VIP) based on the sender's name, email domain, and email content. Adapt the tone accordingly (direct for students, collegial for peers, formal/respectful for seniors).
4. Output ONLY the reply text, no quotes or explanations.${signOffText}`;

Email Details:
From: ${emailDoc.sender} <${emailDoc.senderEmail}>
Subject: ${emailDoc.subject}
Content snippet: ${emailDoc.snippet}`;

                const response = await openai.chat.completions.create({
                    model: "gpt-4o",
                    messages: [{ role: "user", content: prompt }],
                    temperature: 0.3
                });

                let replyBody = response.choices[0].message.content.trim();

                // Safety net: replace any remaining [Your Name] placeholders with actual name
                if (senderName) {
                    replyBody = replyBody.replace(/\[Your Name\]/gi, senderName);
                    replyBody = replyBody.replace(/\[your name\]/gi, senderName);
                    replyBody = replyBody.replace(/\[Name\]/gi, senderName);
                    replyBody = replyBody.replace(/\[Sender'?s? Name\]/gi, senderName);
                }

                // Send the holding reply
                const sendRes = await emailAdapter.sendMessage(userId, {
                    recipients: [emailDoc.senderEmail],
                    subject: `Re: ${emailDoc.subject}`,
                    body: replyBody
                });

                if (sendRes.success) {
                    emailDoc.autoHoldSent = true;
                    await emailDoc.save();
                    
                    // Add Follow-Up Tracker for Auto-Hold replies
                    const CommMessage = require("../models/CommMessage");
                    const nextFollowUp = new Date();
                    nextFollowUp.setHours(nextFollowUp.getHours() + 24);

                    await CommMessage.create({
                        userId,
                        direction: "sent",
                        platform: "email",
                        subject: `Re: ${emailDoc.subject}`,
                        body: replyBody,
                        recipientEmail: emailDoc.senderEmail,
                        recipientName: emailDoc.sender,
                        status: "sent",
                        sentAt: new Date(),
                        followUp: {
                            enabled: true,
                            intervalHours: 24,
                            maxAttempts: 1,
                            attemptsMade: 0,
                            nextFollowUpAt: nextFollowUp
                        }
                    });

                    console.log(`[emailTriageService] Auto-Hold sent for: ${emailDoc.subject} (Follow-Up Tracker enabled)`);
                }
            } catch (err) {
                console.error(`[emailTriageService] Auto-Hold failed for ${emailDoc.gmailMessageId}:`, err.message);
            }
        }
    }

    console.log(`[emailTriageService] Stored ${newlyClassified.length} new emails for user ${userId} (${needsAI.length} AI-classified, ${heuristicResults.length} heuristic)`);
    return newlyClassified;
}

/**
 * On-demand triage: fetch + classify inbox for a user right now.
 * Called by the communication agent when user asks "check my inbox".
 */
async function triageInboxOnDemand(userId, options = {}) {
    const { maxResults = 20, onlyReal = false } = options;

    const EmailAdapter = require("./communication/adapters/EmailAdapter");
    const adapter = new EmailAdapter();

    try {
        // Fetch from Gmail
        const rawEmails = await adapter.readMessages(userId, { maxResults });

        // Classify and store new ones
        await classifyAndStore(userId, rawEmails);

        // Return from DB (includes previously classified ones too)
        const query = { userId, isArchivedByUser: false };
        if (onlyReal) query["classification.category"] = "real";

        const emails = await InboxEmail.find(query)
            .sort({ receivedAt: -1 })
            .limit(maxResults)
            .lean();

        const realEmails = emails.filter(e => e.classification.category === "real");
        const noiseEmails = emails.filter(e => e.classification.category !== "real");

        return {
            success: true,
            totalFetched: emails.length,
            realCount: realEmails.length,
            filteredCount: noiseEmails.length,
            emails: realEmails,
            allEmails: emails
        };
    } catch (err) {
        console.error("[emailTriageService] On-demand triage failed:", err.message);
        throw err;
    }
}

module.exports = {
    classifyAndStore,
    triageInboxOnDemand,
    heuristicClassify
};
