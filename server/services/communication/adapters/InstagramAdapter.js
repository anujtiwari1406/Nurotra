const CommunicationAdapter = require("../CommunicationAdapter");
const axios = require("axios");

/**
 * InstagramAdapter — Sends DMs and reads messages via the Instagram Messaging API
 * (part of Meta's Graph API — same platform as WhatsApp Business).
 *
 * Required ENV vars:
 *   INSTAGRAM_PAGE_ACCESS_TOKEN  — A long-lived Page Access Token from a Facebook Page
 *                                   that is connected to your Instagram Business/Creator account.
 *   INSTAGRAM_PAGE_ID            — The Facebook Page ID connected to your Instagram account.
 *
 * Prerequisites (one-time setup):
 *   1. Your Instagram account must be a Business or Creator account.
 *   2. It must be connected to a Facebook Page.
 *   3. Your Meta App must have "instagram_manage_messages" permission approved.
 *   4. The user you're DMing must have messaged your account first (within 7 days),
 *      unless you're using a template — Meta's "Human Agent" window policy.
 *
 * Reference:
 *   https://developers.facebook.com/docs/messenger-platform/instagram/get-started
 */
class InstagramAdapter extends CommunicationAdapter {
    constructor() {
        super();
        this.pageAccessToken = process.env.INSTAGRAM_PAGE_ACCESS_TOKEN;
        this.pageId          = process.env.INSTAGRAM_PAGE_ID;
        this.apiVersion      = "v22.0";
        this.baseUrl         = `https://graph.facebook.com/${this.apiVersion}`;

        if (!this.pageAccessToken || !this.pageId) {
            console.warn(
                "[InstagramAdapter] Missing INSTAGRAM_PAGE_ACCESS_TOKEN or INSTAGRAM_PAGE_ID. " +
                "See https://developers.facebook.com/docs/messenger-platform/instagram/get-started"
            );
        }
    }

    /**
     * Send a Direct Message to an Instagram user via the Messenger API for Instagram.
     *
     * @param {string} userId - Nurotra user ID (for logging).
     * @param {object} data   - { recipients: [string], body: string }
     *                          recipients — Instagram-scoped User IDs (IGSID).
     *                          body       — The text message to send.
     *
     * IMPORTANT: recipients must be Instagram-Scoped User IDs (IGSID), NOT usernames.
     * You obtain an IGSID when the user sends your Page a message first (from the webhook).
     *
     * @returns {Promise<object>} { success, message, results }
     */
    async sendMessage(userId, data) {
        if (!this.pageAccessToken || !this.pageId) {
            throw new Error(
                "Instagram is not configured. Add INSTAGRAM_PAGE_ACCESS_TOKEN and " +
                "INSTAGRAM_PAGE_ID to your server/.env file."
            );
        }

        const { recipients = [], body } = data;

        if (!body || body.trim().length === 0) {
            throw new Error("Instagram message body cannot be empty.");
        }

        const results = [];
        let successCount = 0;

        for (const recipient of recipients) {
            try {
                const response = await axios.post(
                    `${this.baseUrl}/${this.pageId}/messages`,
                    {
                        recipient: { id: recipient },
                        message:   { text: body },
                        messaging_type: "RESPONSE" // For replies within 24h window
                    },
                    {
                        params: { access_token: this.pageAccessToken },
                        headers: { "Content-Type": "application/json" }
                    }
                );

                console.log(
                    `[InstagramAdapter] DM sent to IGSID ${recipient} | Message ID: ${response.data.message_id}`
                );

                results.push({
                    recipient,
                    status: "sent",
                    messageId: response.data.message_id
                });
                successCount++;

            } catch (error) {
                const apiError = error.response?.data?.error;
                let errorMsg   = apiError?.message || error.message || "Unknown error";
                const code     = apiError?.code;
                const subCode  = apiError?.error_subcode;

                // Add contextual hints for the most common Instagram/Meta API errors
                if (code === 10 || subCode === 2534006) {
                    errorMsg += " (Permission denied — ensure instagram_manage_messages is approved for your app.)";
                } else if (code === 100 && errorMsg.includes("recipient")) {
                    errorMsg += " (Invalid recipient — must be an Instagram-Scoped User ID (IGSID), not a username.)";
                } else if (subCode === 2018109) {
                    errorMsg += " (Outside the 24-hour messaging window — the user hasn't sent you a message recently.)";
                } else if (code === 190) {
                    errorMsg += " (Access token expired or invalid — generate a new long-lived Page Access Token.)";
                }

                console.error(
                    `[InstagramAdapter] Failed to DM ${recipient}: [${code}/${subCode}] ${errorMsg}`
                );

                results.push({
                    recipient,
                    status: "failed",
                    error: errorMsg,
                    code
                });
            }
        }

        return {
            success: successCount > 0,
            results,
            message: `Sent ${successCount}/${recipients.length} Instagram DMs.`
        };
    }

    /**
     * Read conversations and recent messages from Instagram via the Graph API.
     *
     * @param {string} userId - Nurotra user ID (for logging).
     * @param {object} filter - { limit: number }
     * @returns {Promise<Array>} Array of normalised message thread objects.
     */
    async readMessages(userId, filter = {}) {
        if (!this.pageAccessToken || !this.pageId) {
            throw new Error("Instagram credentials are not configured.");
        }

        try {
            const limit = filter.limit || 10;

            // Fetch conversations on this Page (includes Instagram DMs)
            const convoRes = await axios.get(
                `${this.baseUrl}/${this.pageId}/conversations`,
                {
                    params: {
                        platform:     "instagram",
                        fields:       "participants,messages{message,from,created_time}",
                        limit,
                        access_token: this.pageAccessToken
                    }
                }
            );

            const conversations = convoRes.data.data || [];
            const allMessages   = [];

            for (const convo of conversations) {
                const participants = convo.participants?.data || [];
                const messages     = convo.messages?.data   || [];

                for (const msg of messages) {
                    allMessages.push({
                        platform:      "instagram",
                        sender:        msg.from?.name || msg.from?.id || "Unknown",
                        senderId:      msg.from?.id,
                        message:       msg.message || "[Non-text message]",
                        participants:  participants.map(p => p.name || p.id),
                        timestamp:     new Date(msg.created_time).getTime()
                    });
                }
            }

            return allMessages;

        } catch (error) {
            const apiError = error.response?.data?.error;
            const errorMsg = apiError?.message || error.message;
            console.error("[InstagramAdapter] Failed to read messages:", errorMsg);
            throw new Error("Could not fetch Instagram messages: " + errorMsg);
        }
    }

    /**
     * Handle incoming Instagram webhook events (messages, story replies, etc.)
     * This is called by your webhook endpoint when Meta POSTs to it.
     *
     * @param {object} payload - Raw webhook payload from Meta.
     * @returns {object|null} Normalised message or null if not a message event.
     */
    async handleWebhook(payload) {
        try {
            const entry    = payload.entry?.[0];
            const messaging = entry?.messaging?.[0];

            if (!messaging) return null;

            const senderId = messaging.sender?.id;
            const text     = messaging.message?.text || "[Non-text message]";
            const timestamp = messaging.timestamp;

            if (!messaging.message) return null; // Could be a read/delivery event

            return {
                platform:  "instagram",
                sender:    senderId,
                message:   text,
                timestamp: timestamp ? timestamp * 1000 : Date.now(),
                raw:       payload
            };

        } catch (error) {
            console.error("[InstagramAdapter] Webhook processing failed:", error.message);
            return null;
        }
    }
}

module.exports = InstagramAdapter;
