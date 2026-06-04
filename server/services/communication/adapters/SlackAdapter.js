const CommunicationAdapter = require("../CommunicationAdapter");
const axios = require("axios");
const User = require("../../../models/User");

class SlackAdapter extends CommunicationAdapter {
    /**
     * Send a Slack message using the user's own bot token stored in MongoDB.
     * Falls back to the global .env token if no per-user token is found.
     */
    async sendMessage(userId, data) {
        const { recipients = [], subject, body } = data;

        // --- MULTI-TENANT: Load user-specific token from DB ---
        let slackToken = process.env.SLACK_BOT_TOKEN; // Global admin fallback
        let defaultChannel = process.env.SLACK_DEFAULT_CHANNEL;

        if (userId && userId !== "test") {
            try {
                const user = await User.findById(userId).select("slackBotAccessToken slackUserId");
                if (user?.slackBotAccessToken) {
                    slackToken = user.slackBotAccessToken;
                    defaultChannel = user.slackUserId; // DM the specific user who connected Slack
                    console.log(`[SlackAdapter] Using per-user token for userId: ${userId}, Slack UID: ${defaultChannel}`);
                } else {
                    console.log(`[SlackAdapter] No per-user Slack token found for ${userId}. Using global fallback.`);
                }
            } catch (e) {
                console.warn(`[SlackAdapter] DB lookup failed, using fallback token:`, e.message);
            }
        }

        if (!slackToken) {
            throw new Error("Slack is not configured. Please connect Slack from the Nurotra dashboard.");
        }

        // Use explicit recipients if provided, otherwise default to the user's own Slack DM
        const targets = recipients.length > 0 ? recipients : [defaultChannel].filter(Boolean);

        if (targets.length === 0) {
            throw new Error("No Slack recipient found. Please connect Slack from the Nurotra dashboard.");
        }

        const results = [];
        let successCount = 0;

        for (const recipient of targets) {
            try {
                const blocks = [
                    {
                        type: "section",
                        text: {
                            type: "mrkdwn",
                            text: `*${subject || "Nurotra Alert"}*\n\n${body}`
                        }
                    }
                ];

                const payload = { channel: recipient, text: body, blocks };

                const response = await axios.post("https://slack.com/api/chat.postMessage", payload, {
                    headers: {
                        "Authorization": `Bearer ${slackToken}`,
                        "Content-Type": "application/json"
                    }
                });

                if (response.data.ok) {
                    console.log(`[SlackAdapter] Message sent to ${recipient}: ts=${response.data.ts}`);
                    results.push({ recipient, status: "sent", messageId: response.data.ts });
                    successCount++;
                } else {
                    console.error(`[SlackAdapter] Slack API error for ${recipient}:`, response.data.error);
                    results.push({ recipient, status: "failed", error: response.data.error });
                }
            } catch (error) {
                console.error(`[SlackAdapter] Request failed to ${recipient}:`, error.message);
                results.push({ recipient, status: "failed", error: error.message });
            }
        }

        return {
            success: successCount > 0,
            results,
            message: `Sent ${successCount}/${targets.length} Slack messages.`
        };
    }

    /**
     * Inbound messages are handled by the webhook route, not by polling.
     */
    async readMessages(userId, filter = {}) {
        throw new Error("Slack inbound messages are handled asynchronously via Incoming Webhooks.");
    }
}

module.exports = SlackAdapter;
