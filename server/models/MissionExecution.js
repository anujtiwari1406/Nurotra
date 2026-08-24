const mongoose = require("mongoose");

const ExecutionStepSchema = new mongoose.Schema({
    stepIndex: { type: Number, required: true },
    agent: { type: String, required: true },
    action: { type: String, required: true },
    
    status: { 
        type: String, 
        enum: ['PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'SKIPPED', 'WAITING_FOR_USER'],
        default: 'PENDING'
    },
    
    idempotencyKey: { type: String },
    lastAttemptId: { type: String },
    
    retryCount: { type: Number, default: 0 },
    maxRetries: { type: Number, default: 3 },
    
    failureCategory: { 
        type: String, 
        enum: ['TRANSIENT', 'RATE_LIMIT', 'AUTH', 'VALIDATION', 'PERMANENT', 'AMBIGUOUS', null],
        default: null
    },
    error: { type: String },
    
    recovery: {
        type: { type: String },
        question: { type: String },
        options: [{ type: String }]
    },
    
    inputContext: { type: mongoose.Schema.Types.Mixed },
    outputResult: { type: mongoose.Schema.Types.Mixed },
    
    startedAt: { type: Date },
    completedAt: { type: Date }
});

const MissionExecutionSchema = new mongoose.Schema(
    {
        chatId: { type: mongoose.Schema.Types.ObjectId, ref: "Chat", index: true, required: true },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true, required: true },
        originalPrompt: { type: String, required: true },
        
        planVersion: { type: String, default: "1.0" },
        tasks: { type: mongoose.Schema.Types.Mixed, required: true }, // Persisted immutable plan
        
        status: { 
            type: String, 
            enum: ['PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'RETRYING', 'WAITING_FOR_USER', 'WAITING_FOR_AUTH', 'PAUSED', 'CANCELLED'],
            default: 'PENDING'
        },
        
        attemptId: { type: String },
        workerId: { type: String },
        heartbeatAt: { type: Date },
        leaseUntil: { type: Date },
        
        currentStepIndex: { type: Number, default: 0 },
        
        steps: [ExecutionStepSchema],
        
        failureSummary: { type: String },
        isResumable: { type: Boolean, default: false },
        
        startedAt: { type: Date },
        completedAt: { type: Date },
        failedAt: { type: Date }
    },
    { timestamps: true }
);

// Indexes for active runs and ownership
MissionExecutionSchema.index({ status: 1, leaseUntil: 1 });
MissionExecutionSchema.index({ userId: 1, isResumable: 1 });
MissionExecutionSchema.index({ _id: 1, attemptId: 1, leaseUntil: 1 });

module.exports = mongoose.model("MissionExecution", MissionExecutionSchema);
