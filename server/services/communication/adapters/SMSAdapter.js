const CommunicationAdapter = require("../CommunicationAdapter");
const axios = require("axios");

/**
 * SMSAdapter — Sends SMS messages via Twilio REST API.
 *
 * Required ENV vars:
 *   TWILIO_ACCOUNT_SID   — Your Twilio Account SID (starts with AC...)
 *   TWILIO_AUTH_TOKEN    — Your Twilio Auth Token
 *   TWILIO_FROM_NUMBER   — Your Twilio phone number (E.164 format, e.g. +14155552671)
 *
 * Twilio free-trial notes:
 *   - You can only send to verified numbers on a free trial account.
 *   - Upgrade your account to send to any number.
 */
class SMSAdapter extends CommunicationAdapter {
    constructor() {
        super();
        this.accountSid = process.env.TWILIO_ACCOUNT_SID;
        this.authToken = process.env.TWILIO_AUTH_TOKEN;
        this.fromNumber = process.env.TWILIO_FROM_NUMBER;

        if (!this.accountSid || !this.authToken || !this.fromNumber) {
            console.warn(
                "[SMSAdapter] Twilio credentials are missing. Set TWILIO_ACCOUNT_SID, " +
                "TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER in your .env file."
            );
        }

        // Twilio REST API base URL
        this.baseUrl = `https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`;
    }

    /**
     * Send an SMS to one or more recipients via Twilio.
     *
     * @param {string} userId  - Nurotra user ID (used for logging).
     * @param {object} data    - { recipients: [string], body: string }
     *                           recipients — phone numbers in E.164 format (+919876543210)
     *                           body       — the SMS text content (max 1600 chars)
     * @returns {Promise<object>} { success, message, results }
     */
    async sendMessage(userId, data) {
        const { recipients = [], body } = data;

        if (!this.accountSid || !this.authToken || !this.fromNumber) {
            throw new Error(
                "Twilio is not configured. Please add TWILIO_ACCOUNT_SID, " +
                "TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER to your server/.env file."
            );
        }

        if (!body || body.trim().length === 0) {
            throw new Error("SMS body cannot be empty.");
        }

        const results = [];
        let successCount = 0;

        for (const recipient of recipients) {
            try {
                // Normalise: strip spaces/dashes, ensure E.164 format
                let cleanNumber = recipient.replace(/[\s\-().]/g, "");
                if (!cleanNumber.startsWith("+")) {
                    // Assume Indian number if no country code given
                    cleanNumber = "+91" + cleanNumber.replace(/^0/, "");
                }

                // Twilio accepts form-encoded POST bodies
                const params = new URLSearchParams();
                params.append("To", cleanNumber);
                params.append("From", this.fromNumber);
                params.append("Body", body);

                const response = await axios.post(this.baseUrl, params.toString(), {
                    auth: {
                        username: this.accountSid,
                        password: this.authToken
                    },
                    headers: {
                        "Content-Type": "application/x-www-form-urlencoded"
                    }
                });

                console.log(
                    `[SMSAdapter] SMS sent to ${cleanNumber} | SID: ${response.data.sid}`
                );

                results.push({
                    recipient: cleanNumber,
                    status: "sent",
                    sid: response.data.sid
                });
                successCount++;

            } catch (error) {
                const twilioError = error.response?.data;
                const errorMsg = twilioError?.message || error.message || "Unknown error";
                const errorCode = twilioError?.code;

                // Give helpful hints for the most common Twilio error codes
                let hint = "";
                if (errorCode === 21608) hint = " (Unverified number — upgrade from Twilio trial or verify the number first.)";
                if (errorCode === 21211) hint = " (Invalid 'To' phone number format. Use E.164: +[country][number].)";
                if (errorCode === 20003) hint = " (Authentication failed — check TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.)";

                console.error(
                    `[SMSAdapter] Failed to send to ${recipient}: [${errorCode}] ${errorMsg}`
                );

                results.push({
                    recipient,
                    status: "failed",
                    error: `${errorMsg}${hint}`,
                    code: errorCode
                });
            }
        }

        return {
            success: successCount > 0,
            results,
            message: `Sent ${successCount}/${recipients.length} SMS messages.`
        };
    }

    /**
     * Fetch SMS message history from Twilio for a given phone number.
     *
     * @param {string} userId - Nurotra user ID (used for logging).
     * @param {object} filter - { to: string, from: string, limit: number }
     * @returns {Promise<Array>} Array of normalised message objects.
     */
    async readMessages(userId, filter = {}) {
        if (!this.accountSid || !this.authToken) {
            throw new Error("Twilio credentials are not configured.");
        }

        try {
            const params = new URLSearchParams();
            if (filter.to)   params.append("To",   filter.to);
            if (filter.from) params.append("From", filter.from);
            params.append("PageSize", String(filter.limit || 20));

            const response = await axios.get(
                `https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json?${params.toString()}`,
                {
                    auth: {
                        username: this.accountSid,
                        password: this.authToken
                    }
                }
            );

            const messages = response.data.messages || [];

            return messages.map(msg => ({
                platform: "sms",
                sender: msg.from,
                recipient: msg.to,
                message: msg.body,
                status: msg.status,
                sid: msg.sid,
                timestamp: new Date(msg.date_sent).getTime()
            }));

        } catch (error) {
            const twilioError = error.response?.data;
            const errorMsg = twilioError?.message || error.message;
            console.error("[SMSAdapter] Failed to read messages:", errorMsg);
            throw new Error("Could not fetch SMS history from Twilio: " + errorMsg);
        }
    }
}

module.exports = SMSAdapter;
