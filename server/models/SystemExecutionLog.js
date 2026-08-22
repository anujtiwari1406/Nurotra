const mongoose = require("mongoose");

const LogStepSchema = new mongoose.Schema({
    timestamp: { type: Date, default: Date.now },
    label: { type: String, required: true },
    status: { 
        type: String, 
        enum: ["pending", "in_progress", "completed", "failed", "retrying", "skipped"],
        default: "completed" 
    },
    message: { type: String },
    retryCount: { type: Number, default: 0 },
    methodSwitched: { type: Boolean, default: false },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} } // For links, file routes, traces
});

const SystemExecutionLogSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    workflowId: { 
        type: String, 
        index: true,
        description: "Links related actions together in an execution chain" 
    },
    chainId: { 
        type: String, 
        index: true,
        description: "Higher-level identifier grouping multi-agent workflows" 
    },
    state: {
        type: String,
        enum: ["Pending", "In Progress", "Completed", "Failed", "Retrying"],
        default: "Pending",
        index: true
    },
    priority: {
        type: String,
        enum: ["High", "Medium", "Low"],
        default: "Medium"
    },
    agentType: {
        type: String,
        enum: ["DocsAgent", "ActionAgent", "TimeAgent", "CommAgent", "Orchestrator", "System"],
        required: true
    },
    triggerSource: {
        type: String,
        description: "What initiated this step: User command, webhook, event rule, etc."
    },
    systemLog: {
        type: String,
        description: "Raw technical description"
    },
    userNarrative: {
        type: String,
        description: "Clean, abstracted summary for the user"
    },
    confidenceScore: {
        type: Number,
        min: 0,
        max: 100,
        default: 100
    },
    steps: [LogStepSchema],
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    timestamp: {
        type: Date,
        default: Date.now,
        index: true
    },
    lastUpdated: {
        type: Date,
        default: Date.now
    },
    searchTokens: [{ type: String, index: true }],
    archiveLevel: {
        type: String,
        enum: ["detailed", "summarized", "pattern_only"],
        default: "detailed"
    },

    // ── Analytics extensions (added for admin dashboard v2) ────────────────

    // Cross-references to the session and command that spawned this execution.
    sessionId: { type: String, index: true, default: null },
    commandId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Command",
        default: null,
        index: true
    },

    // Execution duration in milliseconds (endTime − startTime).
    // Computed and stored on completion to avoid repeated arithmetic in queries.
    durationMs: { type: Number, default: null },
    endTime:    { type: Date, default: null },

    // ── Cost ───────────────────────────────────────────────────────────────
    tokensUsed:  { type: Number, default: null },
    computeCost: { type: Number, default: null },   // USD, to 6 decimal places

    // ── Time Saved ──────────────────────────────────────────────────────────
    //
    // ⚠️  DEPENDENCY FLAG: These fields MUST be populated by the orchestrator or
    // the individual agent at task completion. They cannot be inferred
    // retrospectively by the admin dashboard.
    //
    // timeSavedEstimate     → milliseconds of human time Nurotra saved
    // timeSavedManualMs     → estimated time a human would have taken (ms)
    // timeSavedMethod       → how the estimate was produced (transparent audit)
    //
    // Example methods: "agent_heuristic", "category_average", "user_reported"
    //
    // Until agents emit this data, these fields will be null. The dashboard
    // should surface a "time saved data pending" placeholder rather than
    // showing zeros.
    timeSavedEstimate:    { type: Number, default: null },  // ms
    timeSavedManualMs:    { type: Number, default: null },  // ms (manual baseline)
    timeSavedMethod: {
        type: String,
        enum: ["agent_heuristic", "category_average", "user_reported", "formula", null],
        default: null
    },

    // ── Multi-Agent Coordination ─────────────────────────────────────────────
    // isMultiAgent: true when more than one agent type participated in this
    // execution chain (i.e., agentsInvolved.length > 1).
    isMultiAgent: { type: Boolean, default: false, index: true },

    // Ordered list of agent types that participated. Order = execution order.
    agentsInvolved: [{
        type: String,
        enum: ["Orchestrator", "DocsAgent", "ActionAgent", "TimeAgent", "CommAgent"]
    }],

    // Agent-to-agent handoffs within this execution.
    // Each entry: { from, to, at: Date }
    agentHandoffs: [{
        from: { type: String },
        to:   { type: String },
        at:   { type: Date }
    }],

    // ── Outcome Tracking ──────────────────────────────────────────────────
    // "Nurotra generated something" vs "the user actually used the result".
    // These flags are updated by downstream events (e.g. output_viewed in
    // ActivityLog), NOT set at execution time.
    outputGenerated:  { type: Boolean, default: false },
    outputViewed:     { type: Boolean, default: false },
    outputDownloaded: { type: Boolean, default: false },
    outputShared:     { type: Boolean, default: false },
    outputReused:     { type: Boolean, default: false },
    workflowRepeated: { type: Boolean, default: false }
});

// Auto-update lastUpdated timestamp on save
SystemExecutionLogSchema.pre('save', function(next) {
    this.lastUpdated = new Date();
    // Build search tokens automatically if they are empty
    if (this.isModified('userNarrative') || this.isModified('systemLog')) {
        const textToTokenize = `${this.userNarrative || ''} ${this.systemLog || ''} ${this.agentType}`;
        const words = textToTokenize.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter(w => w.length > 2);
        this.searchTokens = [...new Set(words)]; // Unique tokens
    }
    next();
});

module.exports = mongoose.model("SystemExecutionLog", SystemExecutionLogSchema);

// ── Compound indexes ──────────────────────────────────────────────────────────
// All added before first write (pre-data) to avoid costly background index builds.
SystemExecutionLogSchema.index({ userId: 1, timestamp: -1 });           // per-user history
SystemExecutionLogSchema.index({ sessionId: 1, timestamp: -1 });        // per-session logs
SystemExecutionLogSchema.index({ workflowId: 1, timestamp: -1 });       // per-workflow drill-down
SystemExecutionLogSchema.index({ commandId: 1 });                       // command → executions
SystemExecutionLogSchema.index({ isMultiAgent: 1, timestamp: -1 });     // multi-agent analytics
SystemExecutionLogSchema.index({ agentType: 1, state: 1, timestamp: -1 }); // agent success/failure rates
SystemExecutionLogSchema.index({ userId: 1, agentType: 1, timestamp: -1 }); // per-user agent breakdown
