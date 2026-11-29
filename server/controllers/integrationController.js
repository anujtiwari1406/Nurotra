const { google } = require("googleapis");
const User = require("../models/User");

const { getBackendUrl, getClientUrl } = require("../utils/urlHelper");
const { generateState, verifyState } = require("../utils/oauthState");

const getOAuthClient = (req) => {
    return new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        `${getBackendUrl(req)}/api/integrations/google/callback`
    );
};

/**
 * GET /api/integrations/gmail/auth
 * Redirects user to Google OAuth screen for Gmail integration.
 */
exports.authGmail = async (req, res) => {
    try {
        const userId = req.user._id;
        console.log(`[GmailAuth] Generating URL for user: ${userId}`);
        const oauth2Client = getOAuthClient(req);
        console.log(`[GmailAuth] Redirect URI: ${oauth2Client.redirectUri}`);

        const scopes = [
            "https://www.googleapis.com/auth/gmail.readonly",
            "https://www.googleapis.com/auth/gmail.send",
            "https://www.googleapis.com/auth/spreadsheets",
            "https://www.googleapis.com/auth/calendar",
            "https://www.googleapis.com/auth/calendar.events",
            "https://www.googleapis.com/auth/drive.readonly"
        ];

        console.log(`[GmailAuth] Scopes: ${scopes.join(', ')}`);

        // Pass userId in state so we know who is connecting
        const url = oauth2Client.generateAuthUrl({
            access_type: "offline",
            prompt: "consent select_account", // Force consent AND account selection
            scope: scopes,
            state: generateState(userId)
        });

        console.log(`[GmailAuth] Success! Returning URL...`);
        res.json({ url });
    } catch (error) {
        console.error("Auth Gmail Error:", error);
        res.status(500).json({ success: false, message: "Failed to generate Gmail auth URL", error: error.message });
    }
};

/**
 * GET /api/integrations/gmail/callback
 * Handles the redirect from Google OAuth.
 */
exports.callbackGmail = async (req, res) => {
    const code = req.query.code;
    const userId = verifyState(req.query.state);

    if (!code || !userId) {
        return res.status(400).send("Missing code or invalid state parameter.");
    }

    try {
        const oauth2Client = getOAuthClient(req);
        const { tokens } = await oauth2Client.getToken(code);
        oauth2Client.setCredentials(tokens);

        // Fetch user email from Google
        const gmail = google.gmail({ version: "v1", auth: oauth2Client });
        const profile = await gmail.users.getProfile({ userId: "me" });
        const gmailEmail = profile.data.emailAddress;

        // Update the user
        await User.findByIdAndUpdate(userId, {
            gmailAccessToken: tokens.access_token,
            gmailTokenExpiry: tokens.expiry_date, // [FIX] Save the access token expiry date (millisecond timestamp)
            gmailEmail: gmailEmail,
            // Only update refresh token if we received a new one 
            ...(tokens.refresh_token && { gmailRefreshToken: tokens.refresh_token })
        });

        // Redirect back to frontend
        const clientUrl = getClientUrl();
        res.redirect(`${clientUrl}/#/app?gmail_connected=true`);
    } catch (error) {
        const fs = require('fs');
        const logPath = 'c:\\Users\\hp\\OneDrive\\Desktop\\Nurotra\\server\\gmail_debug.log';
        fs.appendFileSync(logPath, `[${new Date().toISOString()}] Callback Gmail Error: ${error.stack || error.message}\n`);
        console.error("Callback Gmail Error:", error);
        res.status(500).send("Authentication failed. Please try again.");
    }
};

/**
 * Zoom Integration Logic
 */
exports.authZoom = (req, res) => {
    const userId = req.user._id;
    const redirectUri = `${getBackendUrl()}/api/integrations/zoom/callback`;
    const url = `https://zoom.us/oauth/authorize?response_type=code&client_id=${process.env.ZOOM_CLIENT_ID}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(generateState(userId))}`;
    res.redirect(url);
};

exports.callbackZoom = async (req, res) => {
    const { code } = req.query;
    const userId = verifyState(req.query.state);
    if (!code || !userId) return res.status(400).send("Missing code or invalid state.");

    try {
        const redirectUri = `${getBackendUrl()}/api/integrations/zoom/callback`;
        const auth = Buffer.from(`${process.env.ZOOM_CLIENT_ID}:${process.env.ZOOM_CLIENT_SECRET}`).toString('base64');

        const axios = require("axios"); 
        const response = await axios.post('https://zoom.us/oauth/token', null, {
            params: {
                grant_type: 'authorization_code',
                code,
                redirect_uri: redirectUri
            },
            headers: {
                Authorization: `Basic ${auth}`,
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        });

        await User.findByIdAndUpdate(userId, {
            zoomAccessToken: response.data.access_token,
            zoomRefreshToken: response.data.refresh_token
        });

        const clientUrl = getClientUrl();
        res.redirect(`${clientUrl}/dashboard?zoom_connected=true`);
    } catch (error) {
        console.error("Zoom Callback Error:", error.response?.data || error.message);
        res.status(500).send("Zoom Authentication failed.");
    }
};

/**
 * Microsoft 365 Integration Logic
 */
exports.authMicrosoft = (req, res) => {
    const userId = req.user._id;
    const redirectUri = `${getBackendUrl()}/api/integrations/microsoft/callback`;
    // We request scopes for OneDrive (Files.ReadWrite.All) and Outlook (Mail.Send)
    const scope = "User.Read Files.ReadWrite.All Mail.Send offline_access";
    
    const url = `https://login.microsoftonline.com/common/oauth2/v2.0/authorize` +
        `?client_id=${process.env.MICROSOFT_CLIENT_ID}` +
        `&response_type=code` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}` +
        `&response_mode=query` +
        `&scope=${encodeURIComponent(scope)}` +
        `&state=${encodeURIComponent(generateState(userId))}`;
        
    res.redirect(url);
};

exports.callbackMicrosoft = async (req, res) => {
    const { code, error: msError } = req.query;
    const userId = verifyState(req.query.state);
    
    if (msError) {
        console.error(`[MicrosoftCallback] Error: ${msError}`);
        const clientUrl = getClientUrl();
        return res.redirect(`${clientUrl}/dashboard?microsoft_error=${msError}`);
    }
    if (!code || !userId) return res.status(400).send("Missing code or invalid state.");

    try {
        const redirectUri = `${getBackendUrl()}/api/integrations/microsoft/callback`;
        const axios = require("axios"); 
        
        const params = new URLSearchParams();
        params.append('client_id', process.env.MICROSOFT_CLIENT_ID);
        params.append('scope', 'User.Read Files.ReadWrite.All Mail.Send offline_access');
        params.append('code', code);
        params.append('redirect_uri', redirectUri);
        params.append('grant_type', 'authorization_code');
        params.append('client_secret', process.env.MICROSOFT_CLIENT_SECRET);

        const response = await axios.post('https://login.microsoftonline.com/common/oauth2/v2.0/token', params, {
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        });

        await User.findByIdAndUpdate(userId, {
            microsoftAccessToken: response.data.access_token,
            microsoftRefreshToken: response.data.refresh_token
        });

        const clientUrl = getClientUrl();
        res.redirect(`${clientUrl}/dashboard?microsoft_connected=true`);
    } catch (error) {
        console.error("Microsoft Callback Error:", error.response?.data || error.message);
        res.status(500).send("Microsoft Authentication failed.");
    }
};

/**
 * Action Agent: Google Auth
 * Specialized flow to secure a Refresh Token for the Browser Agent.
 */
exports.authGoogleAgent = async (req, res) => {
    try {
        const userId = req.user._id;
        const oauth2Client = getOAuthClient();

        // Standard profile scopes + offline access for background persistence
        const scopes = ["profile", "email"];

        const url = oauth2Client.generateAuthUrl({
            access_type: "offline",
            prompt: "consent", 
            scope: scopes,
            state: generateState(userId)
        });

        res.json({ url });
    } catch (error) {
        console.error("Auth Google Agent Error:", error);
        res.status(500).json({ success: false, message: "Agent auth failed." });
    }
};

/**
 * Action Agent: Google Callback
 * Saves tokens specifically to the Integration model (Identity Vault).
 */
exports.callbackGoogleAgent = async (req, res) => {
    const { code } = req.query;
    const userId = verifyState(req.query.state);
    const Integration = require("../models/Integration");

    if (!code || !userId) return res.status(400).send("Missing code or invalid state.");

    try {
        const oauth2Client = getOAuthClient();
        const { tokens } = await oauth2Client.getToken(code);

        // Store in the specialized Identity Vault (Integration model)
        // NOT interfering with the core User collection
        await Integration.findOneAndUpdate(
            { userId, platform: "google_agent" },
            {
                userId,
                platform: "google_agent",
                authType: "oauth2",
                credentials: {
                    accessToken: tokens.access_token,
                    refreshToken: tokens.refresh_token,
                    expiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null
                },
                status: "connected",
                "sessionData.isAgentActive": true
            },
            { upsert: true, new: true }
        );

        const clientUrl = getClientUrl();
        res.redirect(`${clientUrl}/dashboard?agent_synced=google`);
    } catch (error) {
        console.error("Callback Google Agent Error:", error);
        res.status(500).send("Agent sync failed.");
    }
};

/**
 * Slack OAuth - Step 1: Redirect user to Slack consent screen
 * GET /api/integrations/slack/auth
 */
exports.authSlack = async (req, res) => {
    try {
        const userId = req.user._id;
        const backendUrl = getBackendUrl(req);
        const redirectUri = `${backendUrl}/api/integrations/slack/callback`;

        const slackAuthUrl = new URL("https://slack.com/oauth/v2/authorize");
        slackAuthUrl.searchParams.set("client_id", process.env.SLACK_CLIENT_ID);
        slackAuthUrl.searchParams.set("scope", "chat:write,im:write,users:read,channels:history");
        slackAuthUrl.searchParams.set("user_scope", "identify,search:read");
        slackAuthUrl.searchParams.set("redirect_uri", redirectUri);
        slackAuthUrl.searchParams.set("state", generateState(userId));

        console.log(`[SlackAuth] Redirecting user ${userId} to Slack OAuth with callback: ${redirectUri}...`);
        res.json({ url: slackAuthUrl.toString() });
    } catch (error) {
        console.error("Slack Auth Error:", error);
        res.status(500).json({ success: false, message: "Failed to generate Slack auth URL." });
    }
};

/**
 * Slack OAuth - Step 2: Handle redirect from Slack, save tokens to user profile
 * GET /api/integrations/slack/callback
 */
exports.callbackSlack = async (req, res) => {
    const { code, error: slackError } = req.query;
    const userId = verifyState(req.query.state);

    if (slackError) {
        console.error(`[SlackCallback] Slack denied access: ${slackError}`);
        const clientUrl = getClientUrl();
        return res.redirect(`${clientUrl}/#/app?slack_error=${slackError}`);
    }

    if (!code || !userId) {
        return res.status(400).send("Missing code or state parameter.");
    }

    try {
        const axios = require("axios");
        const backendUrl = getBackendUrl(req);
        const redirectUri = `${backendUrl}/api/integrations/slack/callback`;

        // Exchange the temporary code for a persistent access token
        const response = await axios.post("https://slack.com/api/oauth.v2.access", null, {
            params: {
                client_id: process.env.SLACK_CLIENT_ID,
                client_secret: process.env.SLACK_CLIENT_SECRET,
                code,
                redirect_uri: redirectUri
            },
            headers: { "Content-Type": "application/x-www-form-urlencoded" }
        });

        const data = response.data;

        if (!data.ok) {
            console.error("[SlackCallback] Token exchange failed:", data.error);
            return res.status(500).send(`Slack auth failed: ${data.error}`);
        }

        // data.authed_user.id = Slack member ID of the user who installed the app
        // data.access_token = Bot token for the workspace
        const slackUserId = data.authed_user?.id;
        const slackBotAccessToken = data.access_token;
        const slackUserAccessToken = data.authed_user?.access_token;

        console.log(`[SlackCallback] Slack connected for user ${userId}. Slack UID: ${slackUserId}`);

        // Save to the user's profile in MongoDB
        await User.findByIdAndUpdate(userId, {
            slackBotAccessToken,
            slackUserAccessToken,
            slackUserId
        });

        const clientUrl = getClientUrl();
        res.redirect(`${clientUrl}/#/app?slack_connected=true`);
    } catch (error) {
        console.error("[SlackCallback] Error:", error.message);
        res.status(500).send("Slack authentication failed. Please try again.");
    }
};

/**
 * GET /api/integrations/slack/status
 * Returns whether the current user has connected Slack
 */
exports.getSlackStatus = async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select("slackBotAccessToken slackUserId");
        const isConnected = !!(user?.slackBotAccessToken || user?.slackUserId);
        res.json({
            success: true,
            connected: isConnected,
            isSlackConnected: isConnected,
            slackUserId: user?.slackUserId || null
        });
    } catch (error) {
        console.error("Slack Status Error:", error);
        res.status(500).json({ success: false, connected: false });
    }
};

/**
 * POST /api/integrations/slack/disconnect
 * Disconnects Slack integration for current user
 */
exports.disconnectSlack = async (req, res) => {
    try {
        await User.findByIdAndUpdate(req.user._id, {
            $unset: {
                slackBotAccessToken: 1,
                slackUserAccessToken: 1,
                slackUserId: 1
            }
        });
        res.json({ success: true, message: "Slack disconnected successfully." });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

