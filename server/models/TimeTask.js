const mongoose = require('mongoose');

const timeTaskSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    title: {
        type: String,
        required: true
    },
    description: {
        type: String,
        default: ""
    },
    status: {
        type: String,
        enum: ['pending', 'in-progress', 'completed', 'shifted', 'autonomous_failsafe_triggered', 'awaiting_consent', 'consent_rejected'],
        default: 'pending'
    },
    deadline: {
        type: Date,
        required: true
    },
    estimatedDurationMinutes: {
        type: Number,
        default: 0
    },
    isDelegatable: {
        type: Boolean,
        default: false,
        description: "True if Nurotra can execute this task (e.g. Email, Doc). False if physical/personal."
    },
    warningIssued: {
        type: Boolean,
        default: false
    },
    linkedActionId: {
        type: String,
        default: null
    },
    history: [{
        timestamp: {
            type: Date,
            default: Date.now
        },
        event: {
            type: String
        },
        note: {
            type: String
        }
    }],
    stateHistory: [{
        status: String,
        deadline: Date,
        note: String,
        modifiedAt: {
            type: Date,
            default: Date.now
        }
    }],
    idempotencyKey: {
        type: String,
        unique: true,
        sparse: true,
        index: true
    }
}, {
    timestamps: true
});

// Middleware to automatically track state changes
timeTaskSchema.pre('save', async function() {
    if (this.isModified('status') || this.isModified('deadline')) {
        this.stateHistory.push({
            status: this.status,
            deadline: this.deadline,
            note: 'State change detected and recorded.'
        });
    }
});

module.exports = mongoose.model('TimeTask', timeTaskSchema);
