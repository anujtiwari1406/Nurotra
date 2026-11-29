const mongoose = require('mongoose');

/**
 * WorkflowExecution — Telemetry record for every mission run.
 * Captures prompt classification, tools invoked, resource usage,
 * outcome feedback loop, and friction points.
 * 
 * Part of the Nurotra Adaptive Learning Engine.
 */
const WorkflowExecutionSchema = new mongoose.Schema({
    userId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true, 
        index: true 
    },
    missionExecutionId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'MissionExecution',
        index: true
    },
    chatId: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Chat', 
        index: true 
    },

    // Workflow Classification
    workflowSignature: { 
        type: String, 
        required: true, 
        index: true 
    },
    profession: { 
        type: String, 
        index: true,
        default: 'general'
    },

    // Input Telemetry
    rawPrompt: { 
        type: String, 
        required: true 
    },
    detectedIntents: [{ 
        type: String 
    }],
    toolsInvoked: [{ 
        type: String 
    }],
    dataSourcesUsed: [{ 
        type: String 
    }],

    // Output Telemetry
    artifactType: { 
        type: String, 
        enum: ['DOCX', 'PPTX', 'XLSX', 'EMAIL', 'TEXT', 'WEBSITE', 'NONE'],
        default: 'NONE'
    },
    tokenUsage: {
        promptTokens: { type: Number, default: 0 },
        completionTokens: { type: Number, default: 0 },
        totalCostEstimate: { type: Number, default: 0 }
    },
    executionTimeMs: { 
        type: Number, 
        default: 0 
    },

    // === THE CLOSED LOOP ===
    outcome: {
        type: String,
        enum: ['accepted', 'downloaded', 'shared', 'regenerated', 'edited', 'rejected', 'abandoned'],
        default: 'accepted',
        index: true
    },
    frictionPoints: [{
        issueType: { 
            type: String, 
            enum: ['formatting', 'hallucination', 'missing_context', 'tone', 'length', 'structure', 'runtime_error'] 
        },
        userFollowUpPrompt: { type: String },
        detectedAt: { type: Date, default: Date.now }
    }],
    errorDetails: {
        toolName: { type: String },
        errorCode: { type: String },
        message: { type: String }
    },
    userRating: { 
        type: Number, 
        min: 1, 
        max: 5 
    },
    timeToFirstReaction: { 
        type: Number // ms between delivery and user's next action
    },

    // Follow-on & Next-Best-Action (NBA)
    nextActionTaken: { type: String },
    nbaOffered: { type: String },
    nbaAccepted: { type: Boolean, default: false }
}, {
    timestamps: true
});

// Compound indices for fast telemetry querying & aggregations
WorkflowExecutionSchema.index({ createdAt: -1, workflowSignature: 1 });
WorkflowExecutionSchema.index({ userId: 1, createdAt: -1 });
WorkflowExecutionSchema.index({ outcome: 1, createdAt: -1 });

module.exports = mongoose.model('WorkflowExecution', WorkflowExecutionSchema);
