const mongoose = require("mongoose");

/**
 * Command — one record per user instruction submitted to the Orchestrator.
 *
 * Every time a user sends a natural-language request, a Command document is
 * written here BEFORE any workflow is created. This decouples the "intent"
 * layer from the "execution" layer and lets us track commands that were
 * submitted but never converted to a workflow (abandoned commands).
 *
 * ⚠️  Legacy note: this model is entirely new and has no dependency on the
 * existing brand/influencer fields in User.js.
 */

const INTENT_CATEGORIES = [
    "document_creation",
    "document_analysis",
    "research",
    "data_collection",
    "email",
    "scheduling",
    "web_scraping",
    "form_filling",
    "job_application",
    "other"
];

const COMMAND_STATUSES = [
    "submitted",       // received, not yet routed
    "processing",      // orchestrator is routing/planning
    "workflow_created",// a workflow was spawned for this command
    "completed",       // workflow finished successfully
    "failed",          // workflow finished with failure
    "abandoned"        // no workflow created; user moved on
];

const CommandSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },

        // sessionId is a derived string key, NOT a ref — sessions are computed
        // dynamically from ActivityLog gaps. Stored here so we can group
        // commands by session during aggregation.
        sessionId: {
            type: String,
            index: true
        },

        originalText: {
            type: String,
            required: true,
            trim: true
        },

        intentCategory: {
            type: String,
            enum: INTENT_CATEGORIES,
            default: "other"
        },

        // Populated by the orchestrator after it creates an execution chain.
        // Nullable — a command that never produced a workflow has workflowId: null.
        workflowId: {
            type: String,   // matches ActionWorkflow._id (stored as string for cross-model flexibility)
            index: true,
            default: null
        },

        // Which agents were spun up as part of this command (populated at completion).
        agentsInvolved: [{
            type: String,
            enum: ["Orchestrator", "DocsAgent", "ActionAgent", "TimeAgent", "CommAgent"]
        }],

        status: {
            type: String,
            enum: COMMAND_STATUSES,
            default: "submitted",
            index: true
        },

        // Set when status reaches "completed" or "failed"
        completedAt: {
            type: Date,
            default: null
        },

        // Duration in milliseconds from submission → completion/failure
        durationMs: {
            type: Number,
            default: null
        },

        // The final text/summary returned to the user (may be truncated for storage)
        finalResponse: {
            type: String,
            default: null
        },

        // Raw metadata from the orchestrator for debugging / drill-down
        metadata: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
        }
    },
    {
        timestamps: {
            createdAt: "submittedAt",
            updatedAt: "updatedAt"
        }
    }
);

// Compound index for the most common admin query: "all commands for a user in a time range"
CommandSchema.index({ userId: 1, submittedAt: -1 });

// Compound index for funnel queries: "commands by status in a date range"
CommandSchema.index({ status: 1, submittedAt: -1 });

// Index for category breakdowns
CommandSchema.index({ intentCategory: 1, submittedAt: -1 });

// Index for workflow-level drill-down
CommandSchema.index({ workflowId: 1, submittedAt: -1 });

// SessionId + submittedAt for per-session command lists
CommandSchema.index({ sessionId: 1, submittedAt: -1 });

module.exports = mongoose.model("Command", CommandSchema);
