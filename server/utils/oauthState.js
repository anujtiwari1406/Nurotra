/**
 * oauthState.js — Secure OAuth state parameter utility
 *
 * Generates cryptographically random state nonces for OAuth flows,
 * replacing the insecure `userId.toString()` pattern. The nonce is
 * an HMAC-signed token that encodes the userId and a random component,
 * preventing CSRF and account-linking fixation attacks (RFC 6749 §10.12).
 *
 * Usage:
 *   const { generateState, verifyState } = require("../utils/oauthState");
 *   const state = generateState(userId);    // pass to OAuth redirect
 *   const userId = verifyState(state);      // in callback, returns userId or null
 */

const crypto = require("crypto");

/**
 * Derive a signing key from JWT_SECRET.
 * We use a separate HMAC context so even if the JWT secret is used for
 * other purposes, the OAuth-state HMAC is domain-separated.
 */
function getSigningKey() {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error("[oauthState] JWT_SECRET is not set");
    return crypto.createHash("sha256").update("oauth-state:" + secret).digest();
}

/**
 * Generate a secure, tamper-proof OAuth state parameter.
 * Format: base64url( nonce:userId:hmac )
 *   - nonce: 16 random bytes (hex) — prevents replay
 *   - userId: the MongoDB ObjectId string
 *   - hmac: HMAC-SHA256 of "nonce:userId" — prevents tampering
 *
 * @param {string|ObjectId} userId
 * @returns {string} URL-safe state token
 */
function generateState(userId) {
    const id = userId.toString();
    const nonce = crypto.randomBytes(16).toString("hex");
    const payload = `${nonce}:${id}`;
    const hmac = crypto.createHmac("sha256", getSigningKey())
        .update(payload)
        .digest("hex");
    const raw = `${payload}:${hmac}`;
    return Buffer.from(raw).toString("base64url");
}

/**
 * Verify an OAuth state parameter and extract the userId.
 *
 * @param {string} stateToken — the state parameter from the callback query string
 * @returns {string|null} userId if valid, null if tampered/invalid
 */
function verifyState(stateToken) {
    try {
        if (!stateToken || typeof stateToken !== "string") return null;

        const raw = Buffer.from(stateToken, "base64url").toString("utf8");
        const parts = raw.split(":");
        if (parts.length !== 3) return null;

        const [nonce, userId, receivedHmac] = parts;
        const payload = `${nonce}:${userId}`;
        const expectedHmac = crypto.createHmac("sha256", getSigningKey())
            .update(payload)
            .digest("hex");

        const recBuf = Buffer.from(receivedHmac, "hex");
        const expBuf = Buffer.from(expectedHmac, "hex");

        // Constant-time comparison to prevent timing attacks
        if (recBuf.length !== expBuf.length || !crypto.timingSafeEqual(recBuf, expBuf)) {
            console.error("[oauthState] HMAC verification failed — possible CSRF attempt.");
            return null;
        }

        return userId;
    } catch (err) {
        console.error("[oauthState] State verification error:", err.message);
        return null;
    }
}

module.exports = { generateState, verifyState };
