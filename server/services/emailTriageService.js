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

// ─── Brand & Social Domain Denylist ─────────────────────────────────────────
const SOCIAL_AND_BRAND_DOMAINS = [
    // Social & Professional Networks
    "linkedin.com", "facebookmail.com", "facebook.com", "instagram.com", "twitter.com", "x.com",
    "tiktok.com", "pinterest.com", "snapchat.com", "redditmail.com", "reddit.com", "quora.com",
    "discordapp.com", "discord.com", "slack.com", "threads.net", "youtube.com", "medium.com", "substack.com",

    // Developer & SaaS Tooling (Automated notifications)
    "github.com", "gitlab.com", "bitbucket.org", "atlassian.net", "jira.com", "trello.com",
    "notion.so", "figma.com", "canva.com", "loom.com", "miro.com", "zoom.us", "sentry.io",
    "pagerduty.com", "datadoghq.com", "vercel.com", "netlify.com", "heroku.com", "cloudflare.com",

    // E-Commerce, Retail & Marketplaces
    "amazon.com", "amazon.in", "flipkart.com", "myntra.com", "ajio.com", "meesho.com",
    "walmart.com", "ebay.com", "aliexpress.com", "target.com", "bestbuy.com", "apple.com",

    // Food, Delivery, Transport & Travel
    "swiggy.in", "zomato.com", "uber.com", "ola.com", "zepto.co", "blinkit.com", "instamart.in",
    "dominos.com", "doordash.com", "grubhub.com", "postmates.com", "deliveroo.com", "lyft.com",
    "makemytrip.com", "goibibo.com", "irctc.co.in", "airbnb.com", "booking.com", "expedia.com",

    // Streaming, Entertainment & Media
    "netflix.com", "spotify.com", "hotstar.com", "primevideo.com", "disneyplus.com", "hulu.com", "bookmyshow.com",

    // Financial, Wallets, Billing & Payment Gateways
    "stripe.com", "paypal.com", "razorpay.com", "paytm.com", "phonepe.com", "cred.club", "billdesk.com",

    // Marketing & Bulk Email Service Providers (ESPs) / CRMs
    "mailchimp.com", "sendgrid.net", "sendinblue.com", "brevo.com", "hubspot.com", "mandrillapp.com",
    "mailgun.org", "intercom-mail.com", "zendesk.com", "freshdesk.com", "constantcontact.com",
    "klaviyo.com", "convertkit.com", "activecampaign.com", "mailerlite.com", "salesforce.com"
];

function isSocialOrBrandDomain(emailStr) {
    if (!emailStr || typeof emailStr !== "string") return false;
    const lower = emailStr.toLowerCase().trim();
    return SOCIAL_AND_BRAND_DOMAINS.some(d => 
        lower === d || 
        lower.endsWith(`.${d}`) || 
        lower.endsWith(`@${d}`) || 
        lower.includes(`@${d}`) ||
        lower.includes(`.${d}`)
    );
}

// ─── Heuristic noise patterns (zero-token pre-filter) ──────────────────────
const NOISE_SENDER_PATTERNS = [
    /noreply/i, /no-reply/i, /donotreply/i, /do-not-reply/i, /mailer-daemon/i,
    /notifications?@/i, /newsletter@/i, /updates?@/i, /automated@/i,
    /bounce@/i, /postmaster@/i, /invitations?(-noreply)?@/i, /messages?-noreply@/i,
    /hit-reply@/i, /jobalerts?(-noreply)?@/i, /member(s)?@/i, /billing@/i,
    /invoice@/i, /receipts?@/i, /orders?@/i, /support@/i, /marketing@/i,
    /promotions?@/i, /system@/i, /security@/i, /team@/i,
    /announcements?@/i, /news@/i, /alerts?@/i, /info@/i
];

const NOISE_SENDER_NAME_PATTERNS = [
    /via\s+(linkedin|instagram|twitter|facebook|github|slack|zoom)/i,
    /\b(linkedin|instagram|facebook|twitter|youtube|tiktok|pinterest)\b/i,
    /\b(newsletter|digest|bulletin)\b/i,
    /\bteam\b/i,
    /\b(support|customer care|help desk|notifications?)\b/i,
    /\b(no[- ]reply|do not reply)\b/i
];

const NOISE_SUBJECT_PATTERNS = [
    // Social network actions & connection requests
    /wants to connect/i,
    /invitation to connect/i,
    /connection request/i,
    /invited you to (join|connect|view)/i,
    /unread messages? from/i,
    /people you may know/i,
    /who viewed your profile/i,
    /appears in search/i,
    /job alert/i,
    /jobs you may be interested in/i,
    /start a conversation with/i,
    /congratulate .* on/i,
    /new follower/i,
    /tagged you/i,
    /mentioned you/i,
    /sent you a direct message/i,

    // Automated transactional, security & newsletters
    /\[newsletter\]/i, /unsubscribe/i, /\d+%\s*off/i, /your receipt/i,
    /order confirm/i, /transaction id/i, /verify your email/i,
    /you have a new notification/i, /weekly digest/i, /monthly digest/i,
    /alert:/i, /auto-generated/i, /do not reply/i, /security alert/i,
    /password reset/i, /account summary/i, /invoice #/i, /statement for/i,
    /otp|one-time password/i, /login verification/i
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
    const { sender = "", senderEmail = "", subject = "", labelIds = [], hasUnsubscribe = false, fromRaw = "" } = email;

    // 1. Gmail System Labels
    if (Array.isArray(labelIds) && labelIds.length > 0) {
        if (labelIds.includes("CATEGORY_SOCIAL")) {
            return { category: "notification", priority: 5, summary: "Social network notification", requiredAction: "archive", urgency: "none", method: "heuristic" };
        }
        if (labelIds.includes("CATEGORY_PROMOTIONS")) {
            return { category: "promotional", priority: 5, summary: "Promotional or marketing email", requiredAction: "archive", urgency: "none", method: "heuristic" };
        }
        if (labelIds.includes("CATEGORY_UPDATES")) {
            return { category: "notification", priority: 5, summary: "Automated update or transactional notification", requiredAction: "archive", urgency: "none", method: "heuristic" };
        }
        if (labelIds.includes("CATEGORY_FORUMS")) {
            return { category: "newsletter", priority: 5, summary: "Forum or group discussion update", requiredAction: "archive", urgency: "none", method: "heuristic" };
        }
        if (labelIds.includes("SPAM")) {
            return { category: "spam", priority: 0, summary: "Spam email", requiredAction: "archive", urgency: "none", method: "heuristic" };
        }
    }

    // 2. Unsubscribe / Bulk Mailing List Headers
    if (hasUnsubscribe) {
        return { category: "newsletter", priority: 5, summary: "Subscription or mailing list email", requiredAction: "archive", urgency: "none", method: "heuristic" };
    }

    // 3. Known Social and Brand Domains (e.g. LinkedIn, Instagram, Amazon, etc.)
    if (isSocialOrBrandDomain(senderEmail) || isSocialOrBrandDomain(sender)) {
        const isSocial = /linkedin|instagram|facebook|twitter|tiktok|pinterest|reddit|quora/i.test(senderEmail);
        return {
            category: isSocial ? "notification" : "promotional",
            priority: 5,
            summary: `Automated platform message from ${sender || senderEmail}`,
            requiredAction: "archive",
            urgency: "none",
            method: "heuristic"
        };
    }

    // 4. Sender address contains automated prefix/suffix
    const isNoiseSender = NOISE_SENDER_PATTERNS.some(p => p.test(senderEmail) || p.test(sender));
    if (isNoiseSender) {
        return { category: "notification", priority: 5, summary: "Automated notification email", requiredAction: "archive", urgency: "none", method: "heuristic" };
    }

    // 5. Sender Name indicates platform notification (e.g. "Rachayeta D. via LinkedIn", "Team Spotify")
    if (NOISE_SENDER_NAME_PATTERNS.some(p => p.test(sender) || (fromRaw && p.test(fromRaw)))) {
        return { category: "notification", priority: 5, summary: `Platform notification from ${sender}`, requiredAction: "archive", urgency: "none", method: "heuristic" };
    }

    // 6. Subject indicates promotional pattern
    const isPromo = PROMO_SUBJECT_PATTERNS.some(p => p.test(subject));
    if (isPromo) {
        return { category: "promotional", priority: 10, summary: "Promotional or marketing email", requiredAction: "archive", urgency: "none", method: "heuristic" };
    }

    // 7. Subject indicates social invite, connection request, or noise
    const isNoise = NOISE_SUBJECT_PATTERNS.some(p => p.test(subject));
    if (isNoise) {
        return { category: "notification", priority: 5, summary: subject || "Automated notification", requiredAction: "archive", urgency: "none", method: "heuristic" };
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

    const prompt = `You are a strict email triage AI. Classify each email below into EXACTLY one category: real, newsletter, notification, promotional, spam.

CRITICAL RULES FOR "real":
- "real" is STRICTLY AND ONLY for personal 1-to-1 emails sent directly by a genuine individual human being from their own personal or work email address (colleague, client, partner, student, friend) directly to the user.
- "real" MUST NEVER be assigned to:
  * ANY social network notification or invite (LinkedIn, Instagram, Facebook, Twitter, GitHub, etc.), EVEN IF it contains a person's name (e.g. "Rachayeta D. wants to connect on LinkedIn", "Connection request from Manav Tyagi", "New message from Stuti on LinkedIn"). These are ALWAYS "notification".
  * ANY brand, company, e-commerce, or subscription email (Amazon, Uber, Swiggy, Netflix, Canva, Notion, etc.).
  * ANY automated receipt, OTP, system alert, job alert, or confirmation.

CATEGORIES:
- "real": Direct personal human-to-human email requiring human attention.
- "notification": Automated app/platform notifications, social media invites/connection requests, alerts, receipts, OTPs.
- "newsletter": Subscriptions, blogs, digests, company bulletins.
- "promotional": Marketing, deals, discounts, brand campaigns, commercial offers.
- "spam": Unsolicited mass junk or phishing.

For each email classified as "real", also assign:
- priority: 0-100 (100 = urgent from VIP/client/boss)
- summary: one short sentence describing the human's message
- requiredAction: "reply" | "review" | "archive" | "none"
- urgency: "high" | "medium" | "low"

For non-real emails, set priority: 5, requiredAction: "archive", urgency: "none".

Respond with ONLY a valid JSON array. One object per email, index matching the input [0], [1], etc.

Format:
[
  { "index": 0, "category": "notification", "priority": 5, "summary": "LinkedIn connection request from Rachayeta D.", "requiredAction": "archive", "urgency": "none" },
  { "index": 1, "category": "real", "priority": 80, "summary": "Client Sarah asking for project timeline update", "requiredAction": "reply", "urgency": "high" }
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
        // Safe fallback: do NOT mark as "real" to avoid spam/noise pollution
        return emails.map((_, i) => ({
            index: i,
            category: "unclassified",
            priority: 10,
            summary: "Unclassified email (classification deferred)",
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
            // Contact matching — boost priority ONLY for genuine "real" emails from humans
            let contactId = null;
            if (email.senderEmail && classification.category === "real" && !isSocialOrBrandDomain(email.senderEmail)) {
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

    // Step 5: Auto-Hold Reply for High Urgency Emails (Strictly Genuine Humans Only)
    const highUrgencyEmails = newlyClassified.filter(e => 
        e.classification.category === "real" && 
        e.classification.urgency === "high" &&
        !isSocialOrBrandDomain(e.senderEmail) &&
        !NOISE_SENDER_PATTERNS.some(p => p.test(e.senderEmail))
    );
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
4. Output ONLY the reply text, no quotes or explanations.${signOffText}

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
    heuristicClassify,
    isSocialOrBrandDomain,
    SOCIAL_AND_BRAND_DOMAINS,
    NOISE_SENDER_PATTERNS
};
