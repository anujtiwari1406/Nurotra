const mongoose = require("mongoose");

/**
 * Waitlist / Role-Gate Submission Log
 *
 * Now used for two purposes:
 *   1. Legacy domain-waitlist entries (authType: "manual" | "google", gateType: "domain")
 *   2. Role-gate submissions — people who tried to access Nurotra but were soft-blocked
 *      because their profession is not in scope (e.g. students).
 *      gateType: "role" — enforces the 24hr re-attempt cooldown.
 */
const WaitlistSchema = new mongoose.Schema({
    name:     { type: String, required: true },
    email:    { type: String, required: true },
    authType: { type: String, enum: ["manual", "google", "preflight"], default: "preflight" },
    role:     { type: String, default: "user" },
    status:   { type: String, enum: ["pending", "invited"], default: "pending" },

    // "domain" = old email-based restriction (legacy)
    // "role"   = new profession-based soft block
    gateType:   { type: String, enum: ["domain", "role"], default: "role" },
    profession: { type: String }, // submitted profession string (for role-gate entries)

    // ISO timestamp of the submission — used to enforce 24hr cooldown on client
    submittedAt: { type: Date, default: Date.now },

    createdAt: { type: Date, default: Date.now }
});

// Compound index: allows fast lookup per email + gateType
WaitlistSchema.index({ email: 1, gateType: 1 });

module.exports = mongoose.model("Waitlist", WaitlistSchema);
