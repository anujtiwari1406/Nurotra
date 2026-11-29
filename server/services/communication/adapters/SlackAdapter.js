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
        cleaned = cleaned.replace(/^\s*(please\s+)?(can\s+you\s+)?(fetch|pull|retrieve|get|search|look\s*up|find|check|query)\s+(all\s+)?(the\s+)?(latest|recent|previous|old|past)?\s*(status\s+updates?|updates?|data|messages?|history|info|details|chats?|dms?)?\s*(from|in|on)?\s*(my\s+)?slack\s*(history|messages?|dms?|chats?)?\s*(regarding|about|for|on)?\s*/gi, "");
        cleaned = cleaned.replace(/^\s*(regarding|about|for|on)\s+/gi, "");
        // 2. Strip trailing report / document / email / fluff directives
        cleaned = cleaned.replace(/[,;]?\s*(including|with)\s+(all\s+)?(relevant|recent|latest)?\s*(messages?|updates?|details?|data|info|metrics?)\b.*/gi, "");
        cleaned = cleaned.replace(/[,;]?\s*(and\s+)?(then\s+)?(create|generate|make|draft|compile|write|build)\s+(a\s+)?(comprehensive\s+|detailed\s+)?(report|document|doc|presentation|deck|ppt|slides?|summary|brief|overview|sheet)\b.*/gi, "");
        cleaned = cleaned.replace(/[,;]?\s*(and\s+)?(then\s+)?(email|send|mail|forward|ping|notify|share)\s+(it|this|them)?\s*(to\s+.*)?$/gi, "");
        cleaned = cleaned.replace(/[,;]?\s*(and\s+)?(tell\s+me|summarize|what\s+is|what\s+are|report\s+back|give\s+me|find\s+out)\b.*/gi, "");
        // 3. Strip quotes and trailing punctuation
        cleaned = cleaned.replace(/['"`]/g, "").replace(/[.,;:!?]+$/, "").trim();

        const stopWords = new Set([
            "retrieve", "fetch", "pull", "get", "search", "find", "check", "query",
            "data", "latest", "recent", "status", "update", "updates", "from", "slack",
            "regarding", "about", "for", "including", "all", "relevant", "message",
            "messages", "history", "info", "details", "the", "and", "with", "into"
        ]);
        const meaningfulWords = cleaned
            .replace(/[^\w\s-]/g, " ")
            .split(/\s+/)
            .map(w => w.trim())
            .filter(w => w.length > 2 && !stopWords.has(w.toLowerCase()));

        const searchQuery = meaningfulWords.length > 0
            ? meaningfulWords.join(" ")
            : (cleaned.length >= 2 ? cleaned : query);
        console.log(`[SlackAdapter] Searching Slack with query: "${searchQuery}" (raw query: "${query}")`);

        const executeSearch = async (term) => {
            try {
                const response = await axios.get("https://slack.com/api/search.messages", {
                    params: { query: term, count: 20 },
                    headers: { "Authorization": `Bearer ${slackToken}` },
                    timeout: 20000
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
            if (matches.length === 0 && meaningfulWords.length >= 2) {
                const fallbackTerm = meaningfulWords.slice(0, 2).join(" ");
                if (fallbackTerm.toLowerCase() !== searchQuery.toLowerCase()) {
                    console.log(`[SlackAdapter] Stage 1 returned 0 results. Retrying with fallback term: "${fallbackTerm}"`);
                    matches = await executeSearch(fallbackTerm);
                }
            }

            // Stage 3: Bot-token fallback via conversations.list + conversations.history
            // (search.messages requires a user xoxp- token; bot xoxb- tokens must read channel/DM history)
            if (matches.length === 0) {
                try {
                    let channelsRes = await axios.get("https://slack.com/api/conversations.list", {
                        params: { types: "public_channel,private_channel,mpim,im", limit: 100, exclude_archived: true },
                        headers: { "Authorization": `Bearer ${slackToken}` },
                        timeout: 20000
                    });
                    // Graceful fallback if DM scopes (im:read / mpim:read) are not granted on the token
                    if (!channelsRes.data?.ok) {
                        channelsRes = await axios.get("https://slack.com/api/conversations.list", {
                            params: { types: "public_channel,private_channel", limit: 100, exclude_archived: true },
                            headers: { "Authorization": `Bearer ${slackToken}` },
                            timeout: 20000
                        });
                    }
                    if (channelsRes.data?.ok && Array.isArray(channelsRes.data.channels)) {
                        const keywords = meaningfulWords.map(w => w.toLowerCase());
                        const candidateChannels = channelsRes.data.channels
                            .filter(ch => ch.is_im || ch.is_mpim || ch.is_member !== false)
                            .slice(0, 25);

                        const collected = [];
                        // Batch in chunks of 5 to respect Slack rate limits while keeping latency low
                        for (let idx = 0; idx < candidateChannels.length; idx += 5) {
                            const batch = candidateChannels.slice(idx, idx + 5);
                            const histResults = await Promise.all(
                                batch.map(ch =>
                                    axios.get("https://slack.com/api/conversations.history", {
                                        params: { channel: ch.id, limit: 30 },
                                        headers: { "Authorization": `Bearer ${slackToken}` },
                                        timeout: 20000
                                    }).then(res => ({ ch, res })).catch(() => ({ ch, res: null }))
                                )
                            );

                            for (const { ch, res } of histResults) {
                                const msgs = res?.data?.ok ? (res.data.messages || []) : [];
                                const channelLabel = ch.is_im ? 'DM' : `#${ch.name || ch.id}`;
                                for (const m of msgs) {
                                    if (!m.text) continue;
                                    const lowerText = m.text.toLowerCase();
                                    const hitCount = keywords.length === 0
                                        ? 1
                                        : keywords.reduce((acc, kw) => acc + (lowerText.includes(kw) ? 1 : 0), 0);
                                    if (hitCount > 0) {
                                        collected.push({
                                            username: m.user || channelLabel,
                                            text: `[${channelLabel}] ${m.text}`,
                                            score: hitCount
                                        });
                                    }
                                }
                            }
                        }

                        if (collected.length > 0) {
                            collected.sort((a, b) => b.score - a.score);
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
