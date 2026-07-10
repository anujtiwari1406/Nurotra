const axios = require("axios");
const User = require("../models/User");

/**
 * Service to handle Microsoft Graph API Interactions
 * Uses user's securely stored OAuth tokens
 */
class Microsoft365Service {
    
    /**
     * Retrieves a valid Microsoft Access Token for the user.
     * Auto-refreshes the token if expired.
     */
    async getValidAccessToken(userId) {
        const user = await User.findById(userId);
        if (!user || (!user.microsoftAccessToken && !user.microsoftRefreshToken)) {
            throw new Error("Microsoft 365 account not connected.");
        }

        try {
            // First try a fast validation of the current token by hitting the 'me' endpoint
            await axios.get('https://graph.microsoft.com/v1.0/me', {
                headers: { Authorization: `Bearer ${user.microsoftAccessToken}` }
            });
            return user.microsoftAccessToken;
        } catch (error) {
            // If 401 Unauthorized, token is expired. Use Refresh Token.
            if (error.response && error.response.status === 401 && user.microsoftRefreshToken) {
                console.log(`[Microsoft365] Token expired for user ${userId}, refreshing...`);
                
                const params = new URLSearchParams();
                params.append('client_id', process.env.MICROSOFT_CLIENT_ID);
                params.append('client_secret', process.env.MICROSOFT_CLIENT_SECRET);
                params.append('grant_type', 'refresh_token');
                params.append('refresh_token', user.microsoftRefreshToken);
                params.append('scope', 'User.Read Files.ReadWrite.All Mail.Send offline_access');

                try {
                    const refreshResponse = await axios.post('https://login.microsoftonline.com/common/oauth2/v2.0/token', params, {
                        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
                    });

                    // Save new tokens
                    user.microsoftAccessToken = refreshResponse.data.access_token;
                    if (refreshResponse.data.refresh_token) {
                        user.microsoftRefreshToken = refreshResponse.data.refresh_token;
                    }
                    await user.save();
                    
                    console.log(`[Microsoft365] Successfully refreshed token for user ${userId}.`);
                    return user.microsoftAccessToken;
                } catch (refreshError) {
                    console.error("[Microsoft365] Token refresh failed:", refreshError.response?.data || refreshError.message);
                    throw new Error("Microsoft session expired. Please reconnect.");
                }
            }
            throw error;
        }
    }

    /**
     * Uploads a file (Buffer) to the user's root OneDrive directory.
     * Useful for Docs Agent generated PPTs, Word, and Excel files.
     */
    async uploadToOneDrive(userId, fileBuffer, fileName) {
        try {
            const accessToken = await this.getValidAccessToken(userId);
            
            // PUT /me/drive/root:/filename:/content
            const endpoint = `https://graph.microsoft.com/v1.0/me/drive/root:/${encodeURIComponent(fileName)}:/content`;
            
            console.log(`[Microsoft365] Uploading ${fileName} to OneDrive for user ${userId}...`);
            
            const response = await axios.put(endpoint, fileBuffer, {
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/octet-stream'
                }
            });

            console.log(`[Microsoft365] Upload successful! Web URL: ${response.data.webUrl}`);
            return response.data;
        } catch (error) {
            console.error("[Microsoft365] OneDrive Upload Error:", error.response?.data || error.message);
            throw new Error(`Failed to upload to OneDrive: ${error.response?.data?.error?.message || error.message}`);
        }
    }

    /**
     * Sends an email via the user's Outlook account.
     * Useful for Communication Agent.
     */
    async sendOutlookEmail(userId, toAddress, subject, htmlContent) {
        try {
            const accessToken = await this.getValidAccessToken(userId);
            
            const emailPayload = {
                message: {
                    subject: subject,
                    body: {
                        contentType: "HTML",
                        content: htmlContent
                    },
                    toRecipients: [
                        {
                            emailAddress: {
                                address: toAddress
                            }
                        }
                    ]
                },
                saveToSentItems: "true"
            };

            console.log(`[Microsoft365] Sending Outlook email to ${toAddress} for user ${userId}...`);
            
            await axios.post('https://graph.microsoft.com/v1.0/me/sendMail', emailPayload, {
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                }
            });

            console.log(`[Microsoft365] Email sent successfully.`);
            return { success: true, message: "Email sent via Outlook." };
        } catch (error) {
            console.error("[Microsoft365] Outlook Send Error:", error.response?.data || error.message);
            throw new Error(`Failed to send via Outlook: ${error.response?.data?.error?.message || error.message}`);
        }
    }
}

module.exports = new Microsoft365Service();
