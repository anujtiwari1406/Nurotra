const mongoose = require("mongoose");

/**
 * Feedback — one record per structured rating/comment submitted by a user.
 *
 * Tied directly to the originating activity (workflow, command, agent, or
 * feature) so every feedback record is drillable back to its source.
 *
 * ⚠️  Legacy note: no dependency on brand/influencer fields in User.js.
 */

const AGENT_TYPES = ["Orchestrator", "DocsAgent", "ActionAgent", "TimeAgent", "CommAgent"];

// All known feature strings, grouped by agent. Adding new features does not
// require a schema migration — just add to this list.
const FEATURE_NAMES = [
    // DocsAgent
    "doc_create", "doc_edit", "doc_analyze", "doc_merge", "doc_summarize", "doc_data_extraction",
    // ActionAgent
    "action_web_scraping", "action_data_retrieval", "action_form_filling", "action_job_application",
    // TimeAgent
    "time_scheduling", "time_deadline_setting", "time_task_monitoring",
    // CommAgent
    "comm_email_analysis", "comm_email_extraction", "comm_email_sending", "comm_group_communication",
    // General
    "general"
];

const FeedbackSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },

        // --- Source linkage (all optional — feedback may be at any granularity) ---

        // References ActionWorkflow._id (stored as string for cross-model flexibility)
        workflowId: {
            type: String,
            index: true,
            default: null
        },

        // References Command._id
        commandId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Command",
            default: null,
            index: true
        },

        // References SystemExecutionLog._id (agent-level feedback)
        executionLogId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "SystemExecutionLog",
            default: null
        },

        // Which agent this feedback targets (null = general / overall)
        agentType: {
            type: String,
            enum: [...AGENT_TYPES, null],
            default: null
        },

        // Which specific feature this feedback targets (null = whole workflow/session)
        feature: {
            type: String,
            enum: [...FEATURE_NAMES, null],
            default: null
        },

        sessionId: {
            type: String,
            index: true,
            default: null
        },

        // --- Feedback payload ---

        // 1–5 integer rating (null if user skipped rating but left text)
        rating: {
            type: Number,
            min: 1,
            max: 5,
            default: null
        },

        feedbackText: {
            type: String,
            trim: true,
            maxlength: 2000,
            default: null
        },

        // Structured tags submitted via multi-select UI (e.g. "too_slow", "wrong_output")
        tags: [{ type: String }],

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

// Compound index for "average rating by agent over time"
FeedbackSchema.index({ agentType: 1, submittedAt: -1 });

// Compound index for "average rating by feature"
FeedbackSchema.index({ feature: 1, submittedAt: -1 });

// Compound index for low-rating complaints
FeedbackSchema.index({ rating: 1, submittedAt: -1 });

// Compound index for per-user feedback history
FeedbackSchema.index({ userId: 1, submittedAt: -1 });

const FeedbackModel = mongoose.model("Feedback", FeedbackSchema);
FeedbackModel.FEATURE_NAMES = FEATURE_NAMES;
FeedbackModel.AGENT_TYPES = AGENT_TYPES;

module.exports = FeedbackModel;
