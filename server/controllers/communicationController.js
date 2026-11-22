const communicationService = require("../services/communicationService");
const CommunicationFactory = require("../services/communication/CommunicationFactory");
const MeetingModel = require("../models/Meeting");
const BulkCampaign = require("../models/BulkCampaign");
const Contact = require("../models/Contact");
const CommMessage = require("../models/CommMessage");
const CommRule = require("../models/CommRule");
const learningService = require("../services/learningService");

/**
 * Main Conversational Endpoint
 * POST /api/communication/chat
 * All 10 capabilities are accessed through natural language here.
 */
const chat = async (req, res) => {
    const { prompt, history = [] } = req.body;

    if (!prompt) {
        return res.status(400).json({ message: "Prompt is required." });
    }

    try {
        const userId = req.user?._id;

        if (!userId) {
            return res.status(401).json({ message: "Authentication required." });
        }

        const result = await communicationService.processMessage(userId, prompt, history);

        // TRIGGER LEARNING: Analyze the interaction in the background
        const fullConversation = [...history, { role: "user", content: prompt }, { role: "assistant", content: result.message }];
        learningService.analyzeInteraction(userId, fullConversation).catch(err => 
            console.error("[CommController] Learning Trigger failed:", err)
        );

        res.json({
            success: true,
            intent: result.intent,
            message: result.message,
            action: result.action,
            // Compatibility with useAgentChat's content filter
            content: [{ type: "text", text: result.message }]
        });
    } catch (error) {
        console.error("[CommController] Chat error:", error.stack || error);
        res.status(500).json({
            message: "Communication Agent encountered an error.",
            error: error.message
        });
    }
};


const getContacts = async (req, res) => {
    try {
        const userId = req.user?._id;
        const contacts = await Contact.find({ userId }).sort({ name: 1 });
        res.json({ success: true, contacts });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const getHistory = async (req, res) => {
    try {
        const userId = req.user?._id;
        const messages = await CommMessage.find({ userId }).sort({ timestamp: -1 }).limit(50);
        res.json({ success: true, messages });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const getRules = async (req, res) => {
    try {
        const userId = req.user?._id;
        const rules = await CommRule.find({ userId }).sort({ createdAt: -1 });
        res.json({ success: true, rules });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const toggleRule = async (req, res) => {
    try {
        const { id } = req.params;
        const rule = await CommRule.findById(id);
        if (!rule) return res.status(404).json({ success: false, message: "Rule not found" });
        rule.enabled = !rule.enabled;
        await rule.save();
        res.json({ success: true, rule });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const deleteRule = async (req, res) => {
    try {
        const { id } = req.params;
        await CommRule.findByIdAndDelete(id);
        res.json({ success: true, message: "Rule deleted" });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const getAnalytics = async (req, res) => {
    try {
        const userId = req.user?._id;
        const messages = await CommMessage.find({ userId });
        const analytics = {
            totalMessages: messages.length,
            inbound: messages.filter(m => m.direction === 'inbound').length,
            outbound: messages.filter(m => m.direction === 'outbound').length,
            byChannel: messages.reduce((acc, m) => {
                acc[m.channel] = (acc[m.channel] || 0) + 1;
                return acc;
            }, {})
        };
        res.json({ success: true, analytics });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * List Meetings
 * GET /api/communication/meetings
 */
const getMeetings = async (req, res) => {
    try {
        const meetings = await MeetingModel.find({ userId: req.user._id })
            .sort({ startTime: 1 });
        res.json({ success: true, meetings });
    } catch (error) {
        console.error("[CommController] Meetings error:", error);
        res.status(500).json({ message: "Failed to fetch meetings." });
    }
};

/**
 * Trigger Lifecycle Sync
 * POST /api/communication/meetings/sync
 */
const syncMeetings = async (req, res) => {
    try {
        const result = await communicationService.syncMeetingLifecycle(req.user._id);
        res.json({ success: true, ...result });
    } catch (error) {
        console.error("[CommController] Sync error:", error);
        res.status(500).json({ message: "Failed to sync meetings." });
    }
};

/**
 * List Bulk Campaigns
 * GET /api/communication/campaigns
 */
const getCampaigns = async (req, res) => {
    try {
        const campaigns = await BulkCampaign.find({ userId: req.user._id })
            .sort({ createdAt: -1 });
        res.json({ success: true, campaigns });
    } catch (error) {
        console.error("[CommController] Campaigns error:", error);
        res.status(500).json({ message: "Failed to fetch campaigns." });
    }
};

/**
 * Get Campaign Detail with individual messages
 * GET /api/communication/campaigns/:id
 */
const getCampaignDetail = async (req, res) => {
    try {
        const campaign = await BulkCampaign.findOne({ _id: req.params.id, userId: req.user._id });
        if (!campaign) return res.status(404).json({ message: "Campaign not found." });

        const messages = await CommMessage.find({ campaignId: campaign._id })
            .populate("contactId", "name email");

        res.json({ success: true, campaign, messages });
    } catch (error) {
        console.error("[CommController] Campaign detail error:", error);
        res.status(500).json({ message: "Failed to fetch campaign details." });
    }
};

/**
 * Central Webhook Handler for all platforms 
 * POST /api/communication/webhook/:platform
 */
const handleWebhook = async (req, res) => {
    const platform = req.params.platform;
    try {
        const adapter = CommunicationFactory.getService(platform);
        await adapter.handleWebhook(req.body);
        res.status(200).send("Webhook received");
    } catch (error) {
        console.error(`[CommController] Webhook error for ${platform}:`, error);
        res.status(200).send("Ignored or Error");
    }
};

/**
 * GET /api/communication/inbox
 * Returns stored InboxEmail records (paginated, filterable by category)
 * Includes auto-sanitization to ensure no social/brand/automated emails are presented as "real".
 */
const getInbox = async (req, res) => {
    try {
        const userId = req.user._id;
        const { category, limit = 30, page = 1 } = req.query;
        const InboxEmail = require("../models/InboxEmail");

        // Self-healing sanitization: reclassify any legacy brand/social emails incorrectly marked as "real"
        await InboxEmail.updateMany(
            {
                userId,
                "classification.category": "real",
                $or: [
                    { senderEmail: { $regex: /(linkedin|instagram|facebook|twitter|tiktok|reddit|quora|github|amazon|swiggy|zomato|uber|netflix|spotify|noreply|donotreply)/i } },
                    { sender: { $regex: /(linkedin|instagram|facebook|twitter|via\s+linkedin)/i } },
                    { subject: { $regex: /(wants to connect|connection request|invitation to connect|unread messages? from)/i } }
                ]
            },
            {
                $set: {
                    "classification.category": "notification",
                    "classification.urgency": "none",
                    "classification.requiredAction": "archive"
                }
            }
        );

        const query = { userId, isArchivedByUser: false };
        if (category === "real") {
            query["classification.category"] = "real";
            // Strict defense-in-depth: exclude any brand, social, or automated sender patterns
            query.senderEmail = { 
                $not: /(linkedin\.com|facebookmail\.com|instagram\.com|twitter\.com|x\.com|noreply|no-reply|donotreply|notifications?@|updates?@|newsletter@|automated@|bounce@)/i 
            };
            query.subject = {
                $not: /(wants to connect|connection request|invitation to connect|unread messages? from)/i
            };
        } else if (category && category !== "all") {
            query["classification.category"] = category;
        }

        const emails = await InboxEmail
            .find(query)
            .sort({ receivedAt: -1 })
            .skip((parseInt(page) - 1) * parseInt(limit))
            .limit(parseInt(limit))
            .lean();

        const total = await InboxEmail.countDocuments(query);
        const realCount = await InboxEmail.countDocuments({ 
            userId, 
            "classification.category": "real", 
            isArchivedByUser: false,
            senderEmail: { $not: /(linkedin\.com|facebookmail\.com|instagram\.com|twitter\.com|x\.com|noreply|no-reply|donotreply|notifications?@|updates?@|newsletter@|automated@|bounce@)/i },
            subject: { $not: /(wants to connect|connection request|invitation to connect|unread messages? from)/i }
        });

        res.json({ success: true, emails, total, realCount, page: parseInt(page), limit: parseInt(limit) });
    } catch (err) {
        console.error("[CommController] getInbox error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

/**
 * GET /api/communication/inbox/digest
 * Returns digest history — used on login to show missed digests
 */
const getDigestHistory = async (req, res) => {
    try {
        const userId = req.user._id;
        const { limit = 10 } = req.query;

        const digests = await require("../models/EmailDigestLog")
            .find({ userId })
            .sort({ deliveredAt: -1 })
            .limit(parseInt(limit))
            .lean();

        res.json({ success: true, digests });
    } catch (err) {
        console.error("[CommController] getDigestHistory error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

/**
 * POST /api/communication/inbox/:id/read
 * Mark an email as read by the user
 */
const markEmailRead = async (req, res) => {
    try {
        const userId = req.user._id;
        const { id } = req.params;

        await require("../models/InboxEmail").findOneAndUpdate(
            { _id: id, userId },
            { $set: { isReadByUser: true } }
        );

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

/**
 * POST /api/communication/inbox/:id/archive
 * Archive an email in local DB
 */
const archiveEmail = async (req, res) => {
    try {
        const userId = req.user._id;
        const { id } = req.params;

        await require("../models/InboxEmail").findOneAndUpdate(
            { _id: id, userId },
            { $set: { isArchivedByUser: true } }
        );

        res.json({ success: true, message: "Email archived." });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

/**
 * POST /api/communication/inbox/scrape
 * Manually trigger a scrape cycle for the logged-in user (for testing)
 */
const triggerManualScrape = async (req, res) => {
    try {
        const userId = req.user._id;
        const emailTriageService = require("../services/emailTriageService");
        const EmailAdapter = require("../services/communication/adapters/EmailAdapter");
        const adapter = new EmailAdapter();

        const rawEmails = await adapter.readMessages(userId.toString(), { maxResults: 25 });
        const saved = await emailTriageService.classifyAndStore(userId.toString(), rawEmails);

        res.json({
            success: true,
            fetched: rawEmails.length,
            newlySaved: saved.length,
            message: `Scraped ${rawEmails.length} emails, ${saved.length} new ones classified and stored.`
        });
    } catch (err) {
        console.error("[CommController] Manual scrape error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

/**
 * POST /api/communication/inbox/digest/test
 * Manually trigger a digest for the current user (for testing)
 */
const triggerTestDigest = async (req, res) => {
    try {
        const userId = req.user._id.toString();
        const worker = require("../services/emailDigestWorkerService");

        const now = new Date();
        const dateStr = now.toISOString().split("T")[0];
        const slotLabel = req.body.slot || "Morning";
        const slotMap = { Morning: 1, Afternoon: 2, Evening: 3 };
        const slotNum = slotMap[slotLabel] || 1;

        // Force delete any existing digest for this slot today to allow re-test
        await require("../models/EmailDigestLog").deleteOne({
            userId, digestDate: dateStr, digestSlot: slotNum
        });

        await worker.sendDigestToUser(userId, { slot: slotNum, label: slotLabel, utcHour: 0, utcMinute: 0 }, dateStr, now);

        res.json({ success: true, message: `Test digest (${slotLabel}) triggered for user ${userId}.` });
    } catch (err) {
        console.error("[CommController] Test digest error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

/**
 * POST /api/communication/inbox/digest/:id/seen
 * Mark a digest as seen by the user
 */
const markDigestSeen = async (req, res) => {
    try {
        const userId = req.user._id;
        await require("../models/EmailDigestLog").findOneAndUpdate(
            { _id: req.params.id, userId },
            { $set: { isSeenByUser: true } }
        );
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

/**
 * POST /api/communication/inbox/:id/draft
 * Generate an AI draft reply tailored to the sender's tone/seniority
 */
const generateDraft = async (req, res) => {
    try {
        const userId = req.user._id;
        const { id } = req.params;
        const emailDoc = await require("../models/InboxEmail").findOne({ _id: id, userId });
        if (!emailDoc) return res.status(404).json({ success: false, message: "Email not found" });

        const { isSocialOrBrandDomain } = require("../services/emailTriageService");
        if (
            emailDoc.classification?.category !== "real" ||
            isSocialOrBrandDomain(emailDoc.senderEmail) ||
            /(noreply|no-reply|donotreply|invitations?|messages?-noreply|notifications?@)/i.test(emailDoc.senderEmail)
        ) {
            return res.status(400).json({
                success: false,
                message: "Cannot generate automated draft reply for social platform invitations, brand notifications, or automated emails."
            });
        }

        const OpenAI = require("openai");
        const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

        const User = require("../models/User");
        const userDoc = await User.findById(req.user?._id || req.user?.id || req.body?.userId);

        let userName = userDoc ? (userDoc.fullName || userDoc.name) : null;
        if (!userName && req.user && req.user.name) userName = req.user.name;

        const signOffRule = (userName && userName.trim() !== "" && userName.toLowerCase() !== "user" && userName.toLowerCase() !== "the user")
            ? `\n5. End the reply with the user's name: ${userName}`
            : `\n5. Sign off with a generic closing like "Best regards," and nothing else. Do NOT use any bracketed placeholders for names.`;

        const prompt = `You are a professional assistant for an academic/professor. 
Write a draft reply to the following email.
CRITICAL RULES:
1. Guess the relationship (Junior/Student, Peer/Colleague, Senior/VIP) based on the sender's name, email domain, and email content.
2. Adapt the tone accordingly (direct/helpful for students, collegial for peers, formal/respectful for seniors).
3. Draft a complete, professional reply based on the context. If the user provided any specific instructions, follow them. If not, draft a reasonable default response.
4. Output ONLY the reply text, no quotes or explanations.${signOffRule}

Email Details:
From: ${emailDoc.sender} <${emailDoc.senderEmail}>
Subject: ${emailDoc.subject}
Content: ${emailDoc.snippet}`;

        const response = await openai.chat.completions.create({
            model: "gpt-4o",
            messages: [{ role: "user", content: prompt }],
            temperature: 0.5
        });

        res.json({ success: true, draft: response.choices[0].message.content.trim() });
    } catch (err) {
        console.error("[CommController] generateDraft error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

/**
 * POST /api/communication/inbox/:id/send
 * Send the approved draft reply via EmailAdapter
 */
const sendDraftReply = async (req, res) => {
    try {
        const userId = req.user._id;
        const { id } = req.params;
        const { text } = req.body;
        
        if (!text) return res.status(400).json({ success: false, message: "Reply text is required" });

        const emailDoc = await require("../models/InboxEmail").findOne({ _id: id, userId });
        if (!emailDoc) return res.status(404).json({ success: false, message: "Email not found" });

        const { isSocialOrBrandDomain } = require("../services/emailTriageService");
        if (
            emailDoc.classification?.category !== "real" ||
            isSocialOrBrandDomain(emailDoc.senderEmail) ||
            /(noreply|no-reply|donotreply|invitations?|messages?-noreply|notifications?@)/i.test(emailDoc.senderEmail)
        ) {
            return res.status(400).json({
                success: false,
                message: "Cannot generate automated draft reply for social platform invitations, brand notifications, or automated emails."
            });
        }

        const EmailAdapter = require("../services/communication/adapters/EmailAdapter");
        const adapter = new EmailAdapter();

        const sendRes = await adapter.sendMessage(userId.toString(), {
            recipients: [emailDoc.senderEmail],
            subject: emailDoc.subject.toLowerCase().startsWith('re:') ? emailDoc.subject : `Re: ${emailDoc.subject}`,
            body: text
        });

        if (!sendRes.success) {
            return res.status(500).json({ success: false, message: "Failed to send email via Gmail API." });
        }

        // --- Phase 2: Follow-Up Tracker (Outbound Tracking) ---
        // Create a CommMessage record for this outbound reply with a 24-hour follow-up timer
        const CommMessage = require("../models/CommMessage");
        const nextFollowUpAt = new Date();
        nextFollowUpAt.setHours(nextFollowUpAt.getHours() + 24); // 24-hour timer

        await CommMessage.create({
            userId,
            direction: "sent",
            platform: "email",
            subject: emailDoc.subject.toLowerCase().startsWith('re:') ? emailDoc.subject : `Re: ${emailDoc.subject}`,
            body: text,
            recipientEmail: emailDoc.senderEmail,
            recipientName: emailDoc.sender,
            status: "sent",
            sentAt: new Date(),
            followUp: {
                enabled: true,
                intervalHours: 24,
                maxAttempts: 1,
                attemptsMade: 0,
                nextFollowUpAt: nextFollowUpAt
            }
        });

        // Mark as action taken / read
        emailDoc.isReadByUser = true;
        emailDoc.classification.requiredAction = "none";
        await emailDoc.save();

        res.json({ success: true, message: "Reply sent successfully." });
    } catch (err) {
        console.error("[CommController] sendDraftReply error:", err);
        res.status(500).json({ success: false, message: err.message });
    }
};

module.exports = {
    chat,
    getCampaigns,
    getContacts,
    getHistory,
    getRules,
    toggleRule,
    deleteRule,
    getAnalytics,
    getMeetings,
    syncMeetings,
    getCampaignDetail,
    handleWebhook,
    // ── Email Triage ──
    getInbox,
    getDigestHistory,
    markEmailRead,
    archiveEmail,
    triggerManualScrape,
    triggerTestDigest,
    markDigestSeen,
    generateDraft,
    sendDraftReply
};

