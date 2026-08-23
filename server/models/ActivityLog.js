const mongoose = require("mongoose");

/**
 * ActivityLog — one record per discrete user or system event.
 *
 * This is the canonical source for:
 *   - Admin Activity Timeline (per-user chronological view)
 *   - Session derivation (30-min inactivity gap between same-user events)
 *   - Feature usage tracking
 *   - Retention metrics (login vs activity-based)
 *
 * WRITE EVENTS FROM:
 *   - authController  → login / logout
 *   - orchestratorRoutes → orchestrator_opened, command_submitted
 *   - systemExecutionLog hooks → workflow_* / agent_* events
 *   - docsAgentRoutes, actionAgentRoutes, etc. → feature_used
 *   - workspaceRoutes → output_viewed / output_downloaded
 *
 * ⚠️  Legacy note: event types marked LEGACY were added for the brand/
 * influencer marketplace and should not be used for new Nurotra analytics.
 */
const ActivityLogSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },

    // Session this event belongs to. Populated by the session-management
    // layer at write time; used later to group events into sessions.
    sessionId: {
        type: String,
        index: true,
        default: null
    },

    // Cross-references to the execution records this event is about.
    // Kept as plain strings to avoid tight ObjectId coupling across
    // very different collection schemas.
    workflowId: { type: String, index: true, default: null },
    commandId:  {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Command",
        default: null,
        index: true
    },
    executionLogId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "SystemExecutionLog",
        default: null
    },

    // Which agent generated this event (null for non-agent events)
    agentType: {
        type: String,
        enum: ["Orchestrator", "DocsAgent", "ActionAgent", "TimeAgent", "CommAgent", null],
        default: null
    },

    eventType: {
        type: String,
        required: true,
        enum: [
            // ── Session / Auth ───────────────────────────────────────────
            "login",
            "logout",
            "session_started",
            "session_ended",

            // ── Orchestrator / Commands ──────────────────────────────────
            "orchestrator_opened",
            "command_submitted",
            "command_completed",
            "command_failed",
            "command_abandoned",

            // ── Workflows ────────────────────────────────────────────────
            "workflow_started",
            "workflow_completed",
            "workflow_failed",
            "workflow_retried",
            "workflow_intervention_required",

            // ── Agent Executions ─────────────────────────────────────────
            "agent_execution_started",
            "agent_execution_completed",
            "agent_execution_failed",

            // ── Features ─────────────────────────────────────────────────
            "feature_used",
            "feature_viewed",
            "feature_started",

            // ── Outputs ──────────────────────────────────────────────────
            "output_viewed",
            "output_downloaded",
            "output_shared",
            "output_reused",

            // ── Feedback ─────────────────────────────────────────────────
            "feedback_submitted",

            // ── Profile ──────────────────────────────────────────────────
            "profile_completed",

            // ── ⚠️ LEGACY (brand/influencer marketplace) ─────────────────
            // Kept for backward compatibility. Do not use in new code.
            "apk_installed",        // LEGACY
            "brand_viewed",         // LEGACY
            "message_drafted",      // LEGACY
            "message_sent",         // LEGACY
            "message_received",     // LEGACY
            "collab_started",       // LEGACY
            "collab_completed"      // LEGACY
        ]
    },

    // Arbitrary key-value context for the event. Examples:
    //   { featureName: "doc_create", durationMs: 3200 }
    //   { errorCode: "RATE_LIMIT", agentRetryCount: 2 }
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },

    timestamp: {
        type: Date,
        default: Date.now,
        index: true
    }
});

// Most common admin timeline query: all events for a user, newest first
ActivityLogSchema.index({ userId: 1, timestamp: -1 });

// DAU/WAU/MAU: distinct users active on a date
ActivityLogSchema.index({ timestamp: -1, eventType: 1 });

// Session derivation: find the latest event per user+session
ActivityLogSchema.index({ userId: 1, sessionId: 1, timestamp: -1 });

// Workflow drill-down: all events tied to a workflow
ActivityLogSchema.index({ workflowId: 1, timestamp: -1 });

// Command drill-down
ActivityLogSchema.index({ commandId: 1, timestamp: -1 });

// Feature usage analytics: by agent + event type over time
ActivityLogSchema.index({ agentType: 1, eventType: 1, timestamp: -1 });

// Retention queries: login events by date
ActivityLogSchema.index({ eventType: 1, userId: 1, timestamp: -1 });

module.exports = mongoose.model("ActivityLog", ActivityLogSchema);
