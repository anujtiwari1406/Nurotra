const CommunicationAdapter = require("../CommunicationAdapter");
const { google } = require("googleapis");
const MailComposer = require("nodemailer/lib/mail-composer");
const User = require("../../../models/User");
const { getBackendUrl } = require("../../../utils/urlHelper");

class EmailAdapter extends CommunicationAdapter {
    /**
     * Helper to get an authenticated Gmail client for the user.
     * [FIX] Forces a token refresh to prevent invalid_grant errors from stale access tokens.
     */
    async _getGmailClient(userId) {
        const user = await User.findById(userId);
        if (!user || !user.gmailRefreshToken) {
            throw new Error("Gmail is not connected for this user. Please click 'Connect Gmail' in the Nurotra dashboard first.");
        }

        const backendUrl = getBackendUrl();

        const oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            `${backendUrl}/api/integrations/google/callback`
        );

        // [FIX] Set access_token, refresh_token, and expiry_date to prevent redundant refreshes when the token is still valid.
        oauth2Client.setCredentials({
            access_token: user.gmailAccessToken,
            refresh_token: user.gmailRefreshToken,
            expiry_date: user.gmailTokenExpiry
        });

        // Listen for automatic token refreshes and persist them to the database
        oauth2Client.on('tokens', async (tokens) => {
            try {
                const updates = {};
                if (tokens.access_token) updates.gmailAccessToken = tokens.access_token;
                if (tokens.refresh_token) updates.gmailRefreshToken = tokens.refresh_token;
                if (tokens.expiry_date) updates.gmailTokenExpiry = tokens.expiry_date;
                
                if (Object.keys(updates).length > 0) {
                    await User.findByIdAndUpdate(userId, updates);
                    console.log(`[EmailAdapter] Automatically persisted refreshed tokens for user ${userId}`);
                }
            } catch (err) {
                console.error("[EmailAdapter] Failed to persist refreshed tokens:", err.message);
            }
        });

        // [FIX] Proactively get a fresh token and persist it to avoid rate-limited refreshes
        try {
            // Defensively race the token retrieval against an 8-second timeout to prevent infinite socket hangs
            const tokenResponse = await Promise.race([
                oauth2Client.getAccessToken(),
                new Promise((_, reject) => setTimeout(() => reject(new Error("Connection to Google Auth Services timed out. Please verify your internet connection or re-link Gmail.")), 8000))
            ]);
            
            const freshToken = tokenResponse?.token;
            if (freshToken && freshToken !== user.gmailAccessToken) {
                // Persist refreshed token so future calls are instant
                await User.findByIdAndUpdate(userId, { 
                    gmailAccessToken: freshToken,
                    gmailTokenExpiry: oauth2Client.credentials.expiry_date
                });
                console.log(`[EmailAdapter] Token refreshed and persisted for user ${userId}`);
            }
        } catch (refreshErr) {
            console.warn(`[EmailAdapter] Token refresh warning/error: ${refreshErr.message}`);
            if (refreshErr.message && (refreshErr.message.includes("invalid_grant") || refreshErr.message.includes("expired") || refreshErr.message.includes("Connection to Google"))) {
                throw new Error("Your Gmail session has expired, been revoked, or is unreachable. Please go to the Nurotra dashboard, disconnect, and click 'Connect Gmail' to re-authenticate.");
            }
        }

        return google.gmail({ version: "v1", auth: oauth2Client, timeout: 10000 });
    }

    /**
     * Send email via Gmail API using MailComposer for robust attachment support.
     */
    async sendMessage(userId, data) {
        const { recipients = [], subject, body, attachments = [] } = data;
        const gmail = await this._getGmailClient(userId);

        const results = [];
        let successCount = 0;

        for (const recipient of recipients) {
            try {
                const formattedHtmlBody = String(body || '')
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
                    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
                    .replace(/\n/g, '<br>');

                const mailOptions = {
                    to: recipient,
                    subject: subject || "Message from Nurotra",
                    html: formattedHtmlBody,
                    attachments: attachments.map(att => ({
                        filename: att.filename,
                        content: att.content,
                        contentType: att.contentType
                    })),
                    textEncoding: 'base64'
                };

                console.log(`[EmailAdapter] Preparing to send to ${recipient}. Attachments count: ${attachments.length}`);
                if (attachments.length > 0) {
                    console.log(`[EmailAdapter] First attachment: ${attachments[0].filename}, Type: ${attachments[0].contentType}`);
                }

                const mail = new MailComposer(mailOptions);
                const message = await mail.compile().build();
                console.log(`[EmailAdapter] MailComposer built message. Raw buffer size: ${message.length} bytes`);

                
                // Gmail API requires base64url format
                const encodedMessage = Buffer.from(message)
                    .toString("base64")
                    .replace(/\+/g, "-")
                    .replace(/\//g, "_")
                    .replace(/=+$/, "");

                const res = await gmail.users.messages.send({
                    userId: "me", // Solves the "Username and Password not accepted" error
                    requestBody: {
                        raw: encodedMessage
                    }
                });

                console.log(`[EmailAdapter] Message sent to ${recipient}: ${res.data.id}`);
                
                results.push({ recipient, status: "sent", messageId: res.data.id });
                successCount++;
            } catch (error) {
                console.error(`[EmailAdapter] Failed to send to ${recipient}:`, error.message);
                results.push({ recipient, status: "failed", error: error.message });
            }
        }

        return {
            success: successCount > 0,
            results,
            message: `Sent ${successCount}/${recipients.length} emails.`
        };
    }

    /**
     * Fetch latest messages from Inbox to sync.
     * Returns normalized messages including gmailMessageId for deduplication.
     */
    async readMessages(userId, filter = { maxResults: 10 }) {
        const gmail = await this._getGmailClient(userId);

        try {
            const listRes = await gmail.users.messages.list({
                userId: "me",
                labelIds: ["INBOX"],
                maxResults: filter.maxResults || 10
            });

            const messages = listRes.data.messages || [];
            const normalizedMessages = [];

            for (const msg of messages) {
                try {
                    const content = await gmail.users.messages.get({ userId: "me", id: msg.id, format: "full" });
                    const headers = content.data.payload.headers || [];
                    const subject = headers.find(h => h.name.toLowerCase() === "subject")?.value || "(No Subject)";
                    const from = headers.find(h => h.name.toLowerCase() === "from")?.value || "";
                    const date = headers.find(h => h.name.toLowerCase() === "date")?.value || "";
                    const listUnsubscribe = headers.find(h => h.name.toLowerCase() === "list-unsubscribe")?.value || "";
                    const listId = headers.find(h => h.name.toLowerCase() === "list-id")?.value || "";
                    const precedence = headers.find(h => h.name.toLowerCase() === "precedence")?.value || "";
                    const autoSubmitted = headers.find(h => h.name.toLowerCase() === "auto-submitted")?.value || "";
                    const labelIds = content.data.labelIds || [];
                    let bodySnippet = content.data.snippet || "";

                    const hasUnsubscribe = !!(
                        listUnsubscribe ||
                        listId ||
                        (precedence && /bulk|list/i.test(precedence)) ||
                        (autoSubmitted && !/^no$/i.test(autoSubmitted))
                    );

                    // Parse sender name and email from "Name <email>" format
                    const emailMatch = from.match(/<([^>]+)>/);
                    const senderEmail = emailMatch ? emailMatch[1].toLowerCase() : from.toLowerCase().trim();
                    const senderName = emailMatch ? from.replace(/<[^>]+>/, "").trim().replace(/"/g, "") : senderEmail.split("@")[0];

                    // Process attachments and append them to snippet/message
                    const attachments = await this._processAttachments(gmail, userId, msg.id, content.data.payload.parts);
                    if (attachments.length > 0) {
                        const attachmentLinks = attachments.map(a => `📎 [Attachment: ${a.filename}](${a.downloadUrl})`).join("\n");
                        bodySnippet = `${bodySnippet}\n\n${attachmentLinks}`;
                    }

                    normalizedMessages.push({
                        platform: "email",
                        gmailMessageId: msg.id,           // deduplication ID
                        sender: senderName,
                        senderEmail,
                        fromRaw: from,
                        subject,
                        message: bodySnippet,
                        snippet: bodySnippet,
                        receivedAt: date ? new Date(date) : new Date(parseInt(content.data.internalDate)),
                        timestamp: parseInt(content.data.internalDate),
                        labelIds,
                        hasUnsubscribe
                    });
                } catch (msgErr) {
                    console.warn(`[EmailAdapter] Skipping message ${msg.id}: ${msgErr.message}`);
                }
            }

            return normalizedMessages;
        } catch (error) {
            console.error("[EmailAdapter] Failed to read messages:", error.message);
            throw new Error("Could not read messages from Gmail: " + error.message);
        }
    }

    /**
     * Fetch messages received since a specific date.
     * Used by the background digest worker to get only new emails.
     * @param {string} userId
     * @param {Date} sinceDate  - fetch emails after this timestamp
     * @param {number} maxResults
     */
    async getMessagesSince(userId, sinceDate, maxResults = 25) {
        const gmail = await this._getGmailClient(userId);

        try {
            // Gmail 'after' query uses Unix epoch seconds
            const afterEpoch = sinceDate ? Math.floor(sinceDate.getTime() / 1000) : 0;
            const query = afterEpoch > 0 ? `after:${afterEpoch}` : "";

            const listRes = await gmail.users.messages.list({
                userId: "me",
                labelIds: ["INBOX"],
                maxResults,
                ...(query ? { q: query } : {})
            });

            const messages = listRes.data.messages || [];
            if (messages.length === 0) return [];

            const normalizedMessages = [];

            for (const msg of messages) {
                try {
                    const content = await gmail.users.messages.get({ 
                        userId: "me", 
                        id: msg.id, 
                        format: "metadata", 
                        metadataHeaders: ["Subject", "From", "Date", "List-Unsubscribe", "List-Id", "Precedence", "Auto-Submitted", "X-Auto-Response-Suppress"] 
                    });
                    const headers = content.data.payload.headers || [];
                    const subject = headers.find(h => h.name.toLowerCase() === "subject")?.value || "(No Subject)";
                    const from = headers.find(h => h.name.toLowerCase() === "from")?.value || "";
                    const date = headers.find(h => h.name.toLowerCase() === "date")?.value || "";
                    const listUnsubscribe = headers.find(h => h.name.toLowerCase() === "list-unsubscribe")?.value || "";
                    const listId = headers.find(h => h.name.toLowerCase() === "list-id")?.value || "";
                    const precedence = headers.find(h => h.name.toLowerCase() === "precedence")?.value || "";
                    const autoSubmitted = headers.find(h => h.name.toLowerCase() === "auto-submitted")?.value || "";
                    const labelIds = content.data.labelIds || [];
                    const snippet = content.data.snippet || "";

                    const hasUnsubscribe = !!(
                        listUnsubscribe ||
                        listId ||
                        (precedence && /bulk|list/i.test(precedence)) ||
                        (autoSubmitted && !/^no$/i.test(autoSubmitted))
                    );

                    const emailMatch = from.match(/<([^>]+)>/);
                    const senderEmail = emailMatch ? emailMatch[1].toLowerCase() : from.toLowerCase().trim();
                    const senderName = emailMatch ? from.replace(/<[^>]+>/, "").trim().replace(/"/g, "") : senderEmail.split("@")[0];

                    normalizedMessages.push({
                        gmailMessageId: msg.id,
                        sender: senderName,
                        senderEmail,
                        fromRaw: from,
                        subject,
                        snippet,
                        receivedAt: date ? new Date(date) : new Date(parseInt(content.data.internalDate)),
                        labelIds,
                        hasUnsubscribe
                    });
                } catch (msgErr) {
                    console.warn(`[EmailAdapter:getMessagesSince] Skipping ${msg.id}: ${msgErr.message}`);
                }
            }

            return normalizedMessages;
        } catch (error) {
            console.error("[EmailAdapter] getMessagesSince failed:", error.message);
            return []; // Non-fatal: return empty so worker continues
        }
    }

    /**
     * Search Gmail history based on a query string to fetch context.
     * Maps to Autonomous Data Gatherer intent.
     */
    async searchHistory(userId, query) {
        try {
            const gmail = await this._getGmailClient(userId);
            
            // Search top 10 relevant emails
            const listRes = await gmail.users.messages.list({
                userId: "me",
                q: query,
                maxResults: 10
            });

            const messages = listRes.data.messages || [];
            if (messages.length === 0) {
                return `[Google Data] No relevant emails found for query: "${query}".`;
            }

            let compiledContext = `### [GOOGLE/GMAIL CONTEXT FOR: "${query}"] ###\n\n`;
            
            for (const msg of messages) {
                try {
                    const content = await gmail.users.messages.get({ 
                        userId: "me", 
                        id: msg.id, 
                        format: "full" 
                    });
                    
                    const headers = content.data.payload.headers;
                    const subject = headers.find(h => h.name.toLowerCase() === "subject")?.value || "No Subject";
                    const from = headers.find(h => h.name.toLowerCase() === "from")?.value || "Unknown Sender";
                    let bodySnippet = content.data.snippet || "No text available.";

                    // Process attachments and append them to snippet/message
                    const attachments = await this._processAttachments(gmail, userId, msg.id, content.data.payload.parts);
                    if (attachments.length > 0) {
                        const attachmentLinks = attachments.map(a => `📎 [Attachment: ${a.filename}](${a.downloadUrl})`).join("\n");
                        bodySnippet = `${bodySnippet}\n\n${attachmentLinks}`;
                    }

                    compiledContext += `--- Email from ${from} ---\n`;
                    compiledContext += `Date: ${date}\n`;
                    compiledContext += `Subject: ${subject}\n`;
                    compiledContext += `Content Snippet: ${bodySnippet}\n\n`;
                } catch (e) {
                    console.warn(`[EmailAdapter] Failed to fetch individual email ${msg.id}:`, e.message);
                }
            }

            return compiledContext;
        } catch (error) {
            console.error("[EmailAdapter] Failed to search Gmail history:", error.message);
            return `[Google Data Error] Could not retrieve Gmail context: ${error.message}`;
        }
    }

    /**
     * Traverses the parts of a Gmail message to extract, download, and save attachments as WorkspaceFiles.
     */
    async _processAttachments(gmail, userId, msgId, parts) {
        const found = [];
        if (!parts) return found;

        const traverse = (partsList) => {
            let list = [];
            for (const part of partsList) {
                if (part.body && part.body.attachmentId) {
                    list.push({
                        attachmentId: part.body.attachmentId,
                        filename: part.filename || "attachment",
                        mimeType: part.mimeType,
                        size: part.body.size || 0
                    });
                }
                if (part.parts) {
                    list = list.concat(traverse(part.parts));
                }
            }
            return list;
        };

        const attachments = traverse(parts);
        if (attachments.length === 0) return found;

        const Document = require("../../../models/Document");
        const WorkspaceFile = require("../../../models/WorkspaceFile");

        for (const att of attachments) {
            try {
                console.log(`[EmailAdapter] Downloading attachment "${att.filename}" (ID: ${att.attachmentId})`);
                const attachmentResponse = await gmail.users.messages.attachments.get({
                    userId: "me",
                    messageId: msgId,
                    id: att.attachmentId
                });

                if (attachmentResponse?.data?.data) {
                    // Base64url decode
                    const base64Data = attachmentResponse.data.data
                        .replace(/-/g, "+")
                        .replace(/_/g, "/");
                    const fileBuffer = Buffer.from(base64Data, "base64");

                    // Determine file extension
                    const filename = att.filename;
                    const ext = filename.includes(".") ? filename.split(".").pop().toLowerCase() : "bin";

                    // 1. Create a Document entry to reference
                    const newDoc = await Document.create({
                        userId,
                        name: filename,
                        type: ['docx', 'xlsx', 'pptx', 'pdf'].includes(ext) ? (ext === 'docx' ? 'word' : ext === 'xlsx' ? 'excel' : ext === 'pptx' ? 'ppt' : ext) : 'generic',
                        status: 'final',
                        description: `Email attachment from message ${msgId}`,
                    });

                    // 2. Create the WorkspaceFile entry
                    await WorkspaceFile.create({
                        userId,
                        documentId: newDoc._id,
                        fileName: filename,
                        fileType: ext,
                        fileData: fileBuffer,
                        size: fileBuffer.length
                    });

                    const backendUrl = getBackendUrl();
                    const downloadUrl = `${backendUrl}/api/workspace/download/${newDoc._id}`;
                    found.push({
                        filename,
                        downloadUrl,
                        docId: newDoc._id
                    });
                    console.log(`[EmailAdapter] Successfully saved attachment "${filename}" as document ${newDoc._id}`);
                }
            } catch (err) {
                console.error(`[EmailAdapter] Failed to download or save attachment "${att.filename}":`, err.message);
            }
        }
        return found;
    }
}

module.exports = EmailAdapter;

