const CommunicationAdapter = require("../CommunicationAdapter");
const { google } = require("googleapis");
const MailComposer = require("nodemailer/lib/mail-composer");
const User = require("../../../models/User");

class EmailAdapter extends CommunicationAdapter {
    /**
     * Helper to get an authenticated Gmail client for the user.
     */
    async _getGmailClient(userId) {
        const user = await User.findById(userId);
        if (!user || !user.gmailRefreshToken) {
            throw new Error("Gmail is not connected for this user. Please click 'Connect Gmail' in the Nurotra dashboard first.");
        }

        // Redirect URI must match the one registered in Google Cloud Console
        const backendUrl = process.env.NODE_ENV === "production"
            ? "https://nurotra.online"
            : "http://localhost:5000";

        const oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            `${backendUrl}/api/integrations/gmail/callback`
        );

        // Set credentials using the stored refresh token
        oauth2Client.setCredentials({
            refresh_token: user.gmailRefreshToken,
            ...(user.gmailAccessToken && { access_token: user.gmailAccessToken })
        });

        return google.gmail({ version: "v1", auth: oauth2Client });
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
                const mailOptions = {
                    to: recipient,
                    subject: subject || "Message from Nurotra",
                    html: body.replace(/\n/g, '<br>'), // Simple text to HTML conversion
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
     * Fetch latest messages from Inbox to sync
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
                const content = await gmail.users.messages.get({ userId: "me", id: msg.id, format: "full" });
                const headers = content.data.payload.headers;
                const subject = headers.find(h => h.name.toLowerCase() === "subject")?.value || "";
                const from = headers.find(h => h.name.toLowerCase() === "from")?.value || "";
                const bodySnippet = content.data.snippet;

                normalizedMessages.push({
                    platform: "email",
                    sender: from,
                    receiver: userId,
                    subject: subject,
                    message: bodySnippet,
                    timestamp: parseInt(content.data.internalDate)
                });
            }

            return normalizedMessages;
        } catch (error) {
            console.error("[EmailAdapter] Failed to read messages:", error.message);
            throw new Error("Could not read messages from Gmail: " + error.message);
        }
    }
}

module.exports = EmailAdapter;

