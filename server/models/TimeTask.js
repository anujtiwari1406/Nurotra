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
        enum: ['pending', 'in-progress', 'completed', 'shifted', 'autonomous_failsafe_triggered'],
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
    }]
}, {
    timestamps: true
});

module.exports = mongoose.model('TimeTask', timeTaskSchema);
