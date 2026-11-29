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
     * Search Slack history based on a query string to fetch context.
     */
    /**
     * Search Slack history based on a query string to fetch context.
     */
    async searchHistory(userId, query) {
        let slackToken = process.env.SLACK_BOT_TOKEN;
        if (userId && userId !== "test") {
            try {
                const user = await User.findById(userId).select("slackUserAccessToken slackBotAccessToken");
                if (user?.slackUserAccessToken) {
                    slackToken = user.slackUserAccessToken;
                } else if (user?.slackBotAccessToken) {
                    slackToken = user.slackBotAccessToken;
                }
            } catch (e) {
                console.warn(`[SlackAdapter] DB lookup failed:`, e.message);
            }
        }

        if (!slackToken) {
            console.error("[SlackAdapter] Slack token not found. Cannot search.");
            return "";
        }

        // Clean natural language command fluff to isolate the core search keywords
        let cleaned = (query || "");
        // 1. Strip leading command directives
        cleaned = cleaned.replace(/^\s*(please\s+)?(can\s+you\s+)?(fetch|pull|retrieve|get|search|look\s*up|find|check|query)\s+(data|messages?|history|info|chats?|dms?)?\s*(from|in|on)?\s*(my\s+)?slack\s*(history|messages?|dms?|chats?)?\s*(regarding|about|for|on)?\s*/gi, "");
        cleaned = cleaned.replace(/^\s*(regarding|about|for|on)\s+/gi, "");
        // 2. Strip trailing report / document / email directives
        cleaned = cleaned.replace(/[,;]?\s*(and\s+)?(then\s+)?(create|generate|make|draft|compile|write|build)\s+(a\s+)?(comprehensive\s+)?(report|document|doc|presentation|deck|ppt|slides?|summary|brief|overview|sheet)\b.*/gi, "");
        cleaned = cleaned.replace(/[,;]?\s*(and\s+)?(then\s+)?(email|send|mail|forward|ping|notify|share)\s+(it|this|them)?\s*(to\s+.*)?$/gi, "");
        cleaned = cleaned.replace(/[,;]?\s*(and\s+)?(tell\s+me|summarize|what\s+is|what\s+are|report\s+back|give\s+me|find\s+out)\b.*/gi, "");
        // 3. Strip trailing punctuation
        cleaned = cleaned.replace(/[.,;:!?]+$/, "").trim();

        const searchQuery = cleaned.length >= 2 ? cleaned : query;
        console.log(`[SlackAdapter] Searching Slack with query: "${searchQuery}" (raw query: "${query}")`);

        const executeSearch = async (term) => {
            try {
                const response = await axios.get("https://slack.com/api/search.messages", {
                    params: { query: term, count: 20 },
                    headers: { "Authorization": `Bearer ${slackToken}` }
                });
                if (response.data.ok && response.data.messages?.matches) {
                    return response.data.messages.matches;
                }
                if (!response.data.ok) {
                    console.warn(`[SlackAdapter] Search API error for "${term}":`, response.data.error);
                }
                return [];
            } catch (err) {
                console.error(`[SlackAdapter] Search request failed for "${term}":`, err.message);
                return [];
            }
        };

        try {
            // Stage 1: Search with cleaned query
            let matches = await executeSearch(searchQuery);

            // Stage 2: If no matches and query has multiple words, fallback to leading key entity words
            if (matches.length === 0 && searchQuery.includes(" ")) {
                const words = searchQuery.split(/\s+/).filter(w => w.length > 2);
                if (words.length >= 2) {
                    const fallbackTerm = words.slice(0, 2).join(" ");
                    console.log(`[SlackAdapter] Stage 1 returned 0 results. Retrying with fallback term: "${fallbackTerm}"`);
                    matches = await executeSearch(fallbackTerm);
                }
            }

            // Stage 3: Bot-token fallback via conversations.list + conversations.history
            // (search.messages requires a user xoxp- token; bot xoxb- tokens must read channel history)
            if (matches.length === 0) {
                try {
                    const channelsRes = await axios.get("https://slack.com/api/conversations.list", {
                        params: { types: "public_channel,private_channel", limit: 15, exclude_archived: true },
                        headers: { "Authorization": `Bearer ${slackToken}` }
                    });
                    if (channelsRes.data.ok && Array.isArray(channelsRes.data.channels)) {
                        const keywords = searchQuery.toLowerCase().split(/\s+/).filter(w => w.length > 2);
                        const collected = [];
                        for (const ch of channelsRes.data.channels.slice(0, 6)) {
                            const histRes = await axios.get("https://slack.com/api/conversations.history", {
                                params: { channel: ch.id, limit: 15 },
                                headers: { "Authorization": `Bearer ${slackToken}` }
                            }).catch(() => null);
                            const msgs = histRes?.data?.ok ? (histRes.data.messages || []) : [];
                            for (const m of msgs) {
                                if (!m.text) continue;
                                const lowerText = m.text.toLowerCase();
                                const isMatch = keywords.length === 0 || keywords.some(kw => lowerText.includes(kw));
                                if (isMatch) {
                                    collected.push({ username: m.user || ch.name || 'Slack', text: `[#${ch.name}] ${m.text}` });
                                }
                            }
                        }
                        if (collected.length > 0) {
                            matches = collected.slice(0, 20);
                            console.log(`[SlackAdapter] Stage 3 channel-history fallback found ${matches.length} message(s).`);
                        }
                    }
                } catch (histErr) {
                    console.warn(`[SlackAdapter] Channel-history fallback failed:`, histErr.message);
                }
            }

            if (matches.length > 0) {
                console.log(`[SlackAdapter] Found ${matches.length} matching Slack message(s).`);
                const formatted = matches.map(m => `[Slack - ${m.username || 'Unknown'}]: ${m.text}`);
                return formatted.join("\n\n");
            }

            console.warn(`[SlackAdapter] No matching Slack messages found for: "${searchQuery}"`);
            return "";
        } catch (error) {
            console.error("[SlackAdapter] Search failed:", error.message);
            return "";
        }
    }

    /**
     * Inbound messages are handled by the webhook route, not by polling.
     */
    async readMessages(userId, filter = {}) {
        throw new Error("Slack inbound messages are handled asynchronously via Incoming Webhooks.");
    }
}

module.exports = SlackAdapter;
