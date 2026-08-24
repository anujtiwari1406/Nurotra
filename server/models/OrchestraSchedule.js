const mongoose = require("mongoose");

const OrchestraScheduleSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    chatId: {
        type: String,
        required: true
    },
    title: { type: String, required: true },
    scheduledAt: { type: Date, required: true, index: true },
    
    // The mission to execute when the time comes
    missionPayload: {
        prompt: String,
        history: Array,
        context: mongoose.Schema.Types.Mixed,
        nextAgent: String
    },
    
    status: { 
        type: String, 
        enum: ["scheduled", "executing", "completed", "failed", "cancelled"], 
        default: "scheduled" 
    },
    
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    
    showCountdown: { type: Boolean, default: true },
    idempotencyKey: {
        type: String,
        unique: true,
        sparse: true,
        index: true
    }
}, { timestamps: true });

// Index for the worker to find due tasks
OrchestraScheduleSchema.index({ status: 1, scheduledAt: 1 });

module.exports = mongoose.model("OrchestraSchedule", OrchestraScheduleSchema);
