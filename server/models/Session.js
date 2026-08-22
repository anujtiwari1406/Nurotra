const mongoose = require("mongoose");
const { v4: uuidv4 } = require("uuid");

/**
 * Session — one record per derived user session.
 *
 * Sessions are NOT driven by login/logout events. They are computed via the
 * 30-minute inactivity-gap rule: any sequence of ActivityLog events for a
 * user with no gap > 30 minutes belongs to the same session.
 *
 * HOW RECORDS ARE CREATED:
 *   1. When the first activity arrives for a user with no open session, a new
 *      Session document is created with status "open".
 *   2. Subsequent activities extend endTime and refresh the derived counters.
 *   3. A background worker (or on-read computation) marks sessions as "closed"
 *      when the gap since the last activity exceeds 30 minutes.
 *
 * ⚠️  Dependency flag: the sessionId string written here must also be stamped
 * onto Command and ActivityLog documents so events can be grouped by session.
 *
 * ⚠️  Legacy note: no dependency on brand/influencer fields in User.js.
 */

const SessionSchema = new mongoose.Schema(
    {
        // Stable string ID used as the foreign key in Command and ActivityLog.
        // Using a separate string (not _id) so session IDs survive across
        // collections without ObjectId coupling.
        sessionId: {
            type: String,
            required: true,
            unique: true,
            default: () => uuidv4(),
            index: true
        },

        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },

        startTime: {
            type: Date,
            required: true,
            default: Date.now,
            index: true
        },

        endTime: {
            type: Date,
            default: null   // null while session is still "open"
        },

        // Duration in milliseconds (endTime − startTime). Populated on close.
        durationMs: {
            type: Number,
            default: null
        },

        status: {
            type: String,
            enum: ["open", "closed"],
            default: "open",
            index: true
        },

        // --- Derived counters (updated incrementally as events arrive) ---
        // These are denormalised counts for quick dashboard reads. The actual
        // truth lives in the underlying Command / SystemExecutionLog records.
        commandsSubmitted: { type: Number, default: 0 },
        workflowsExecuted: { type: Number, default: 0 },
        workflowsSucceeded: { type: Number, default: 0 },
        workflowsFailed:    { type: Number, default: 0 },

        // Deduplicated list of agent types used during this session
        agentsUsed: [{
            type: String,
            enum: ["Orchestrator", "DocsAgent", "ActionAgent", "TimeAgent", "CommAgent"]
        }],

        // Deduplicated list of feature strings used during this session
        featuresUsed: [{ type: String }],

        // Extra context for debugging / drill-down
        metadata: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
        }
    },
    {
        timestamps: true  // adds createdAt / updatedAt
    }
);

// Most common query: "all sessions for a user, newest first"
SessionSchema.index({ userId: 1, startTime: -1 });

// DAU/WAU/MAU queries: sessions by date
SessionSchema.index({ startTime: -1, status: 1 });

module.exports = mongoose.model("Session", SessionSchema);
