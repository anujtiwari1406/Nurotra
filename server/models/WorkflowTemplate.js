const mongoose = require('mongoose');

/**
 * WorkflowTemplate — Verified 1-Click Workflow Template.
 * Graduated from real, high-satisfaction user executions across 3+ unique users.
 * 
 * Part of Phase 6 (Cross-User Collective Intelligence) of the
 * Nurotra Adaptive Learning Engine.
 */
const WorkflowTemplateSchema = new mongoose.Schema({
    signature: { 
        type: String, 
        required: true, 
        unique: true, 
        index: true 
    },
    title: { 
        type: String, 
        required: true 
    },
    description: { 
        type: String 
    },
    profession: { 
        type: String, 
        index: true, 
        default: 'general' 
    },
    starterPrompt: { 
        type: String 
    },
    recommendedFormat: { 
        type: String, 
        enum: ['DOCX', 'PPTX', 'XLSX', 'MD', 'EMAIL', 'TEXT', 'NONE'],
        default: 'DOCX'
    },
    commonTools: [{ 
        type: String 
    }],
    totalRuns: { 
        type: Number, 
        default: 0 
    },
    uniqueUserCount: { 
        type: Number, 
        default: 0 
    },
    avgSatisfaction: { 
        type: Number, 
        default: 80 
    },
    avgExecutionTimeMs: { 
        type: Number, 
        default: 0 
    },
    isVerified: { 
        type: Boolean, 
        default: false, 
        index: true 
    },
    graduatedAt: { 
        type: Date, 
        default: Date.now 
    }
}, {
    timestamps: true
});

module.exports = mongoose.model('WorkflowTemplate', WorkflowTemplateSchema);
