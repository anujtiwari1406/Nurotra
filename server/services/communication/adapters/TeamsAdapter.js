const CommunicationAdapter = require("../CommunicationAdapter");
const axios = require("axios");

/**
 * TeamsAdapter — Sends messages to Microsoft Teams via Incoming Webhooks.
 *
 * Required ENV vars:
 *   TEAMS_WEBHOOK_URL   — The Incoming Webhook URL from your Teams channel.
 *                         (Teams channel → Manage channel → Connectors → Incoming Webhook)
 *
 * Optional ENV vars (for reading messages via Microsoft Graph API):
 *   TEAMS_TENANT_ID     — Azure AD Tenant ID
 *   TEAMS_CLIENT_ID     — Azure App Client ID
 *   TEAMS_CLIENT_SECRET — Azure App Client Secret
 *   TEAMS_TEAM_ID       — The Teams group ID to read from
 *   TEAMS_CHANNEL_ID    — The channel ID to read from
 *
 * Notes:
 *   - Sending via webhook requires NO OAuth — just the webhook URL.
 *   - Reading messages requires an Azure App Registration with
 *     ChannelMessage.Read.All permission (application-level).
 */
class TeamsAdapter extends CommunicationAdapter {
    constructor() {
        super();

        // For sending (Incoming Webhook — no auth needed)
        this.webhookUrl = process.env.TEAMS_WEBHOOK_URL;

        // For reading (Microsoft Graph API — requires Azure App)
        this.tenantId     = process.env.TEAMS_TENANT_ID;
        this.clientId     = process.env.TEAMS_CLIENT_ID;
        this.clientSecret = process.env.TEAMS_CLIENT_SECRET;
        this.teamId       = process.env.TEAMS_TEAM_ID;
        this.channelId    = process.env.TEAMS_CHANNEL_ID;

        if (!this.webhookUrl) {
            console.warn(
                "[TeamsAdapter] TEAMS_WEBHOOK_URL is not set. " +
                "Create an Incoming Webhook in your Teams channel and add it to server/.env."
            );
        }
    }

    /**
     * Send a message to a Teams channel via Incoming Webhook.
     *
     * @param {string} userId - Nurotra user ID (used for logging).
     * @param {object} data   - { body: string, subject?: string, recipients?: string[] }
     *                          body    — The message text (supports Markdown)
     *                          subject — Optional card title/heading
     *                          recipients is not used for webhook (sends to the configured channel)
     * @returns {Promise<object>} { success, message, results }
     */
    async sendMessage(userId, data) {
        if (!this.webhookUrl) {
            throw new Error(
                "Teams is not configured. Please add TEAMS_WEBHOOK_URL to your " +
                "server/.env file. Get it from: Teams channel → Manage channel → Connectors → Incoming Webhook."
            );
        }

        const { body, subject } = data;

        if (!body || body.trim().length === 0) {
            throw new Error("Teams message body cannot be empty.");
        }

        try {
            // Build an Adaptive Card payload for a richer look
            const payload = {
                type: "message",
                attachments: [
                    {
                        contentType: "application/vnd.microsoft.card.adaptive",
                        content: {
                            $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
                            type: "AdaptiveCard",
                            version: "1.4",
                            body: [
                                // Optional header block
                                ...(subject
                                    ? [
                                          {
                                              type: "TextBlock",
                                              text: subject,
                                              weight: "Bolder",
                                              size: "Medium",
                                              wrap: true
                                          }
                                      ]
                                    : []),
                                // Main message body
                                {
                                    type: "TextBlock",
                                    text: body,
                                    wrap: true
                                },
                                // Footer — sent by Nurotra
                                {
                                    type: "TextBlock",
                                    text: `_Sent by Nurotra · ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}_`,
                                    wrap: true,
                                    isSubtle: true,
                                    size: "Small"
                                }
                            ]
                        }
                    }
                ]
            };

            const response = await axios.post(this.webhookUrl, payload, {
                headers: { "Content-Type": "application/json" }
            });

            // Teams webhook returns HTTP 200 with body "1" on success
            console.log(
                `[TeamsAdapter] Message posted to Teams channel. Status: ${response.status}`
            );

            return {
                success: true,
                results: [{ recipient: "teams-channel", status: "sent" }],
                message: "Message posted to Teams channel successfully."
            };

        } catch (error) {
            const status = error.response?.status;
            const errorMsg = error.response?.data || error.message || "Unknown error";

            let hint = "";
            if (status === 400) hint = " (Bad request — check your Adaptive Card payload format.)";
            if (status === 403) hint = " (Forbidden — the webhook URL may be expired or invalid.)";
            if (status === 429) hint = " (Rate limited — Teams throttled the webhook. Wait and retry.)";

            console.error(`[TeamsAdapter] Failed to post to Teams: [${status}] ${JSON.stringify(errorMsg)}`);

            throw new Error(`Failed to send Teams message: ${JSON.stringify(errorMsg)}${hint}`);
        }
    }

    /**
     * Fetch recent messages from a Teams channel via Microsoft Graph API.
     *
     * Requires TEAMS_TENANT_ID, TEAMS_CLIENT_ID, TEAMS_CLIENT_SECRET,
     * TEAMS_TEAM_ID, and TEAMS_CHANNEL_ID in .env.
     *
     * @param {string} userId - Nurotra user ID (for logging).
     * @param {object} filter - { limit: number }
     * @returns {Promise<Array>} Array of normalised message objects.
     */
    async readMessages(userId, filter = {}) {
        const { tenantId, clientId, clientSecret, teamId, channelId } = this;

        if (!tenantId || !clientId || !clientSecret || !teamId || !channelId) {
            throw new Error(
                "Reading Teams messages requires TEAMS_TENANT_ID, TEAMS_CLIENT_ID, " +
                "TEAMS_CLIENT_SECRET, TEAMS_TEAM_ID, and TEAMS_CHANNEL_ID in your .env file. " +
                "See: https://learn.microsoft.com/en-us/graph/api/channel-list-messages"
            );
        }

        try {
            // Step 1 — Get an access token via client credentials flow
            const tokenRes = await axios.post(
                `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
                new URLSearchParams({
                    grant_type:    "client_credentials",
                    client_id:     clientId,
                    client_secret: clientSecret,
                    scope:         "https://graph.microsoft.com/.default"
                }).toString(),
                { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
            );

            const accessToken = tokenRes.data.access_token;

            // Step 2 — Fetch channel messages via Graph API
            const limit = filter.limit || 20;
            const messagesRes = await axios.get(
                `https://graph.microsoft.com/v1.0/teams/${teamId}/channels/${channelId}/messages?$top=${limit}`,
                {
                    headers: { Authorization: `Bearer ${accessToken}` }
                }
            );

            const messages = messagesRes.data.value || [];

            return messages.map(msg => ({
                platform: "teams",
                sender: msg.from?.user?.displayName || msg.from?.application?.displayName || "Unknown",
                message: msg.body?.content || "",
                contentType: msg.body?.contentType || "text",
                messageId: msg.id,
                timestamp: new Date(msg.createdDateTime).getTime()
            }));

        } catch (error) {
            const status = error.response?.status;
            const errorMsg = error.response?.data?.error?.message || error.message;

            let hint = "";
            if (status === 401) hint = " (Unauthorized — check your Azure App client credentials.)";
            if (status === 403) hint = " (Forbidden — ensure the Azure App has ChannelMessage.Read.All permission and admin consent is granted.)";

            console.error(`[TeamsAdapter] Failed to read messages: [${status}] ${errorMsg}`);
            throw new Error(`Could not fetch Teams messages: ${errorMsg}${hint}`);
        }
    }
}

module.exports = TeamsAdapter;
