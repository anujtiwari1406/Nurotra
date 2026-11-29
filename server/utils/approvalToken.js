/**
 * approvalToken.js — Cryptographic Approval Token Utility
 *
 * Generates and verifies HMAC-signed, tamper-proof, time-limited approval tokens.
 * Links approvals directly to the specific taskId, action ('approve' | 'reject' | 'modify'),
 * and a cryptographic hash of the exact email content (to, subject, body).
 */

const crypto = require("crypto");

/**
 * Derive domain-separated signing key from JWT_SECRET
 */
function getSigningKey() {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error("[approvalToken] JWT_SECRET is not set in environment.");
    }
    return crypto.createHash("sha256").update("nurotra-approval-token:" + secret).digest();
}

/**
 * Generate a deterministic SHA-256 content hash of the email details
 * Any change to recipient, subject, or body will produce a different hash.
 */
function generateContentHash(to = "", subject = "", body = "") {
    const normalized = `${(to || "").trim().toLowerCase()}|${(subject || "").trim()}|${(body || "").trim()}`;
    return crypto.createHash("sha256").update(normalized).digest("hex");
}

/**
 * Generate a URL-safe signed approval token.
 * Format: base64url( taskId:action:contentHash:expiresAt:hmac )
 *
 * @param {Object} params
 * @param {string|ObjectId} params.taskId
 * @param {string} params.action - 'approve' | 'reject' | 'modify'
 * @param {string} params.contentHash - hex SHA-256 hash
 * @param {number|Date} params.expiresAt - timestamp in ms or Date object
 * @returns {string} URL-safe token
 */
function generateApprovalToken({ taskId, action, contentHash, expiresAt }) {
    const id = taskId.toString();
    const act = (action || "approve").toLowerCase();
    const hash = contentHash || "";
    const exp = expiresAt instanceof Date ? expiresAt.getTime() : Number(expiresAt);

    const payload = `${id}:${act}:${hash}:${exp}`;
    const hmac = crypto
        .createHmac("sha256", getSigningKey())
        .update(payload)
        .digest("hex");

    const raw = `${payload}:${hmac}`;
    return Buffer.from(raw).toString("base64url");
}

/**
 * Verify an approval token.
 * Validates HMAC signature, format, and expiration.
 *
 * @param {string} token - The raw base64url token string
 * @returns {Object} { valid: boolean, expired?: boolean, taskId?, action?, contentHash?, expiresAt?, error? }
 */
function verifyApprovalToken(token) {
    try {
        if (!token || typeof token !== "string") {
            return { valid: false, error: "Missing or invalid token parameter" };
        }

        const raw = Buffer.from(token, "base64url").toString("utf8");
        const parts = raw.split(":");
        if (parts.length !== 5) {
            return { valid: false, error: "Malformed token format" };
        }

        const [taskId, action, contentHash, expStr, receivedHmac] = parts;
        const expiresAt = Number(expStr);

        const payload = `${taskId}:${action}:${contentHash}:${expiresAt}`;
        const expectedHmac = crypto
            .createHmac("sha256", getSigningKey())
            .update(payload)
            .digest("hex");

        const recBuf = Buffer.from(receivedHmac, "hex");
        const expBuf = Buffer.from(expectedHmac, "hex");

        // Constant-time comparison to prevent timing attacks
        if (recBuf.length !== expBuf.length || !crypto.timingSafeEqual(recBuf, expBuf)) {
            console.error("[approvalToken] HMAC verification failed — potential URL tampering.");
            return { valid: false, error: "Invalid token signature" };
        }

        // Check expiration
        const now = Date.now();
        if (now > expiresAt) {
            return {
                valid: false,
                expired: true,
                taskId,
                action,
                contentHash,
                expiresAt,
                error: "Approval token has expired"
            };
        }

        return {
            valid: true,
            expired: false,
            taskId,
            action,
            contentHash,
            expiresAt
        };
    } catch (err) {
        console.error("[approvalToken] Token verification error:", err.message);
        return { valid: false, error: err.message };
    }
}

module.exports = {
    generateContentHash,
    generateApprovalToken,
    verifyApprovalToken
};
