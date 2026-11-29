const mongoose = require("mongoose");

const ScheduledTaskSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    rawPrompt: { type: String, required: true },
    targetAgent: { type: String, required: true },
    scheduledTime: { type: Date, required: true },
    
    // Status can be: 'pending', 'requires_input', 'running', 'completed', 'failed'
    status: { type: String, default: 'pending' },
    
    // For triage mode (if status is 'requires_input')
    missingMetadataKeys: [{ type: String }],
    clarificationPrompt: { type: String },
    
    // Store the intent analyzer output or partial states
    taskPayload: { type: mongoose.Schema.Types.Mixed },
    
    createdAt: { type: Date, default: Date.now },
    executedAt: { type: Date },
    lockedAt: { type: Date, default: null },
    lockToken: { type: String, default: null },
    idempotencyKey: {
        type: String,
        unique: true,
        sparse: true,
        index: true
    },
    
    // Approval Lifecycle Fields
    requiresApproval: { type: Boolean, default: false, index: true },
    approvalEmailSentAt: { type: Date, default: null },
    approvalDecisionAt: { type: Date, default: null },
    approvedContentHash: { type: String, default: null },
    emailDetails: {
        to: { type: String, default: "" },
        subject: { type: String, default: "" },
        body: { type: String, default: "" }
    }
});

module.exports = mongoose.model("ScheduledTask", ScheduledTaskSchema);
