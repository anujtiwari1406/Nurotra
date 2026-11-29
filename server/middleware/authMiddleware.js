const jwt = require("jsonwebtoken");
const User = require("../models/User");
const mongoose = require("mongoose");

const protect = async (req, res, next) => {
    let token;

    if (
        req.headers.authorization &&
        req.headers.authorization.startsWith("Bearer")
    ) {
        token = req.headers.authorization.split(" ")[1];
    } else if (req.query.token) {
        token = req.query.token;
    }

    if (token) {
        // Database Resilience: Allow state 1 (connected) or 2 (connecting)
        if (mongoose.connection.readyState !== 1 && mongoose.connection.readyState !== 2) {
            console.warn(`[Auth] Database is offline (State: ${mongoose.connection.readyState}). Rejecting request.`);
            return res.status(503).json({ message: "Service temporarily unavailable. Database offline." });
        }

        try {
            if (!process.env.JWT_SECRET) {
                console.error("[Auth] CRITICAL: JWT_SECRET environment variable is missing.");
                return res.status(500).json({ message: "Server configuration error." });
            }

            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            
            // Fail-fast DB lookup with timeout
            req.user = await User.findById(decoded.id).select("-password -gmailAccessToken -gmailRefreshToken -googleAccessToken -googleRefreshToken -zoomAccessToken -zoomRefreshToken -microsoftAccessToken -microsoftRefreshToken -extensionToken -slackBotAccessToken -slackUserAccessToken").maxTimeMS(2000);
            
            if (!req.user) {
                console.error(`[Auth] Security Alert: Valid token presented for non-existent User ID: ${decoded.id}`);
                return res.status(401).json({ message: "Session invalid. Please log in again." });
            }
            
            // Enforce onboarding
            const allowedPaths = ['/api/auth/me', '/api/auth/onboarding', '/api/auth/logout'];
            const currentPath = req.originalUrl.split('?')[0];
            if (req.user.onboarding_completed === false && !allowedPaths.includes(currentPath)) {
                return res.status(403).json({ message: "Onboarding required", requireOnboarding: true });
            }

            return next();
        } catch (error) {
            if (error.name === 'TokenExpiredError') {
                const expiredAt = new Date(error.expiredAt).toISOString();
                console.warn(`[Auth] Token Expired at ${expiredAt}. Rejecting request.`);
                return res.status(401).json({ message: "Your session has expired. Please log in again.", expiredAt });
            }
            console.error(`[Auth] Authentication failed: ${error.message}`);
            return res.status(401).json({ message: "Invalid session. Please log in again." });
        }
    }

    if (!token) {
        return res.status(401).json({ message: "Authentication required. No token provided." });
    }
};

const admin = (req, res, next) => {
    if (req.user && req.user.role === "admin") {
        next();
    } else {
        res.status(403).json({ message: "Not authorized as an admin" });
    }
};

module.exports = { protect, admin };
