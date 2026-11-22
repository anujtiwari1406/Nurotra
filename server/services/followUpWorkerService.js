const mongoose = require('mongoose');
const CommMessage = require('../models/CommMessage');
const User = require('../models/User');
const orchestratorChatController = require('../controllers/orchestratorChatController');
const { getIO } = require('../socket/socketHandler');

let _openai = null;
const getOpenAI = () => {
    if (!_openai) {
        const OpenAI = require("openai");
        _openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    }
    return _openai;
};

class FollowUpWorkerService {
    constructor() {
        this.interval = null;
        this.isProcessing = false;
    }

    start() {
        console.log('⏰ Follow-Up Worker Service started.');
        // Run every minute (for testing/production, can be adjusted)
        this.interval = setInterval(() => this.processFollowUps(), 60000);
    }

    stop() {
        if (this.interval) clearInterval(this.interval);
    }

    async processFollowUps() {
        if (this.isProcessing) return;
        this.isProcessing = true;

        try {
            let processedCount = 0;
            while (true) {
                const now = new Date();
                const leaseExpiry = new Date(now.getTime() + 5 * 60 * 1000);
                
                // Atomic claim with 5-minute lease
                const originalMsg = await CommMessage.findOneAndUpdate(
                    {
                        "followUp.enabled": true,
                        replyReceived: false,
                        "followUp.nextFollowUpAt": { $lte: now }
                    },
                    {
                        $set: { "followUp.nextFollowUpAt": leaseExpiry }
                    },
                    { new: true }
                ).lean();

                if (!originalMsg) {
                    break; // No more due follow-ups
                }

                processedCount++;
                await this.executeFollowUp(originalMsg);
            }
            
            if (processedCount > 0) {
                console.log(`[FollowUpWorker] Processed ${processedCount} due follow-ups.`);
            }
        } catch (err) {
            console.error('[FollowUpWorker] Error:', err);
        } finally {
            this.isProcessing = false;
        }
    }

    async executeFollowUp(originalMsg) {
        console.log(`[FollowUpWorker] Processing follow-up for message ${originalMsg._id} to ${originalMsg.recipientEmail}`);
        
        try {
            // Guard: Never perform follow-ups on brand, social network, or automated platform emails
            const NOISE_EMAIL_PATTERN = /(noreply|no-reply|donotreply|linkedin|instagram|facebook|twitter|notifications?@|updates?@|invitations?@)/i;
            if (NOISE_EMAIL_PATTERN.test(originalMsg.recipientEmail)) {
                console.log(`[FollowUpWorker] Disabling follow-up for automated/brand address ${originalMsg.recipientEmail}`);
                await CommMessage.updateOne(
                    { _id: originalMsg._id },
                    { $set: { "followUp.enabled": false } }
                );
                return;
            }

            // Privacy Check: Ensure contact allows automation
            const Contact = require('../models/Contact');
            const contact = await Contact.findOne({ userId: originalMsg.userId, email: originalMsg.recipientEmail });
            if (contact && contact.allowAutomation === false) {
                console.log(`[FollowUpWorker] Skipping follow-up for ${originalMsg.recipientEmail} due to strict privacy rules.`);
                // Disable tracker to prevent infinite loops
                const privacyCheck = await CommMessage.findOneAndUpdate(
                    { 
                        _id: originalMsg._id, 
                        "followUp.enabled": true,
                        "followUp.nextFollowUpAt": originalMsg.followUp.nextFollowUpAt
                    }, 
                    { $set: { "followUp.enabled": false } }
                );
                if (!privacyCheck) {
                    console.log(`[FollowUpWorker] Privacy ownership check failed for ${originalMsg._id}. Task already reclaimed.`);
                }
                return;
            }

            const openai = getOpenAI();
            const User = require('../models/User');
            const userDoc = await User.findById(originalMsg.userId);
            let userName = userDoc ? (userDoc.fullName || userDoc.name) : null;
            
            const signOffRule = (userName && userName.trim() !== "" && userName.toLowerCase() !== "user" && userName.toLowerCase() !== "the user")
                ? `Sign off with the sender's name: "${userName}". Do NOT use placeholders like [Your Name] or [Name].`
                : `Sign off with a generic closing like "Best regards,". Do NOT use any bracketed placeholders for names.`;
            
            // 1. Generate the draft
            const prompt = `You are a professional assistant. The user sent an email 24 hours ago and hasn't received a reply. 
Draft a polite, short 1-2 sentence follow-up email.
Original subject: ${originalMsg.subject}
Original message: ${originalMsg.body}
Recipient: ${originalMsg.recipientName || originalMsg.recipientEmail}

CRITICAL RULES:
- Return ONLY the body of the follow-up email, no quotes or intro.
- ${signOffRule}`;

            const response = await openai.chat.completions.create({
                model: "gpt-4o-mini",
                messages: [{ role: "user", content: prompt }],
                temperature: 0.3
            });

            let draftText = response.choices[0].message.content.trim();

            // Safety net: replace any remaining [Your Name] placeholders with actual name
            if (userName) {
                draftText = draftText.replace(/\[Your Name\]/gi, userName);
                draftText = draftText.replace(/\[Name\]/gi, userName);
                draftText = draftText.replace(/\[Sender'?s? Name\]/gi, userName);
            }

            // 2. Save the new follow-up message as a draft in DB FIRST
            // This prevents data loss if DB fails, as the original message is still enabled and will retry.
            const draftDoc = await CommMessage.create({
                userId: originalMsg.userId,
                direction: "sent",
                platform: originalMsg.platform,
                subject: originalMsg.subject, // keep same subject for threading
                body: draftText,
                recipientEmail: originalMsg.recipientEmail,
                recipientName: originalMsg.recipientName,
                status: "draft"
            });

            // 3. Final ownership check and disable the follow-up timer on the original message
            const ownershipCheck = await CommMessage.findOneAndUpdate(
                { 
                    _id: originalMsg._id, 
                    "followUp.enabled": true,
                    "followUp.nextFollowUpAt": originalMsg.followUp.nextFollowUpAt
                },
                {
                    $set: { "followUp.enabled": false },
                    $inc: { "followUp.attemptsMade": 1 }
                },
                { new: true }
            );

            if (!ownershipCheck) {
                console.log(`[FollowUpWorker] Ownership check failed for ${originalMsg._id}. Another worker completed it. Removing duplicate draft.`);
                try {
                    await CommMessage.findByIdAndDelete(draftDoc._id);
                } catch (e) {
                    console.error('[FollowUpWorker] Failed to clean up duplicate draft:', e);
                }
                return;
            }

            // 4. Notify the user in Orchestrator
            const io = getIO();
            const userId = originalMsg.userId.toString();
            
            const alertData = {
                type: 'followup',
                recipient: originalMsg.recipientName || originalMsg.recipientEmail,
                subject: originalMsg.subject,
                draft: draftText,
                draftId: draftDoc._id
            };

            if (io) {
                // Send browser push alert
                io.to(userId).emit('followup_alert', alertData);
                
                // Emulate Communication Agent in Orchestrator Chat stream
                io.to(userId).emit('orchestra_update', {
                    phase: 'comm_result',
                    content: `⏰ **Follow-Up Alert**\n\nYou haven't received a reply from **${alertData.recipient}** regarding "${originalMsg.subject}".\n\nI have drafted a follow-up for you. Please review and send.`,
                    isThought: false,
                    data: {
                        intent: 'setup_followup',
                        platform: 'email',
                        recipients: [originalMsg.recipientEmail],
                        status: 'draft',
                        draft: draftText,
                        message: `Follow-up draft ready for ${alertData.recipient}.`
                    }
                });
            }

            // Save to recent chat if possible
            const recentChat = await orchestratorChatController.getOrCreateChat(userId, null, "Follow-Up Notification");
            if (recentChat && recentChat._id) {
                await orchestratorChatController.saveMessage(recentChat._id, null, `⏰ **Follow-Up Alert**\n\nI have drafted a follow-up for ${alertData.recipient}. Draft:\n\n${draftText}`);
            }

        } catch (err) {
            console.error(`[FollowUpWorker] Failed to execute follow-up for ${originalMsg._id}:`, err);
        }
    }
}

module.exports = new FollowUpWorkerService();
