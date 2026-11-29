const mongoose = require('mongoose');

/**
 * NuroMemory — Cognitive Profile and Operational Memory for Nurotra Users.
 * 
 * Captures:
 * 1. Cognitive profile (behavioral traits, long-term mission/goals, personal entities)
 * 2. Adaptive Learning Engine preferences (outputPreferences, workflowAffinities, cadencePatterns, deniedActions)
 * 3. Execution routing preferences (outputBehavior)
 * 4. Browser domain intelligence and system intervention history
 */
const nuroMemorySchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        unique: true,
        index: true
    },

    // ==========================================
    // 1. ADAPTIVE LEARNING ENGINE (NuroMemory 2.0)
    // ==========================================

    // Output & Formatting Preferences (Learned from user interaction deltas)
    outputPreferences: {
        preferredDocFormat: { 
            type: String, 
            enum: ['DOCX', 'PPTX', 'XLSX', 'MD', 'EMAIL'], 
            default: 'DOCX' 
        },
        communicationTone: { 
            type: String, 
            enum: ['academic', 'executive_concise', 'detailed', 'casual', 'technical'], 
            default: 'executive_concise' 
        },
        formatting: {
            includeExecutiveSummary: { type: Boolean, default: true },
            tabularDataPreferred: { type: Boolean, default: false },
            bulletLevelDepth: { type: Number, default: 2 },
            preferredSectionCount: { type: Number, default: null }
        },
        learnedFromInteractions: { type: Number, default: 0 } // Counter of outcome signals that trained this
    },

    // Workflow Affinities (Scoped historical memory per workflow signature)
    workflowAffinities: [{
        signature: { type: String, required: true }, // e.g., "client_proposal_drafting", "weekly_client_report"
        runCount: { type: Number, default: 1 },
        lastExecuted: { type: Date, default: Date.now },
        avgSatisfactionScore: { type: Number, default: 80, min: 0, max: 100 },
        avgExecutionTimeMs: { type: Number, default: 0 },
        preferredOutputFormat: { type: String, default: 'DOCX' },
        isHighValue: { type: Boolean, default: false } // Flagged if user paid/exported
    }],

    // Cadence Patterns (Temporal habit detection, e.g., "every Friday 4pm")
    cadencePatterns: [{
        workflowSignature: { type: String, required: true },
        dayOfWeek: { type: Number, min: 0, max: 6 }, // 0-6 (Sun-Sat)
        timeWindow: { type: String, enum: ['morning', 'afternoon', 'evening'], default: 'morning' },
        confidence: { type: Number, default: 15, min: 0, max: 100 }, // Increases with repetition
        isAutoSuggested: { type: Boolean, default: false }
    }],

    // Denied Actions (Hard blacklist of actions user rejected — NEVER repeat)
    deniedActions: [{
        action: { type: String, required: true }, // Action or suggestion name
        context: { type: String },                 // Context where it was suggested
        deniedAt: { type: Date, default: Date.now },
        reason: { type: String }                   // Why user rejected (if captured)
    }],

    // Output Placement & Human-In-The-Loop Preferences
    outputBehavior: {
        preferredResultPosition: { 
            type: String, 
            enum: ['inline', 'document', 'email_draft', 'both'], 
            default: 'inline' 
        },
        preferredHITLSequence: { 
            type: String, 
            enum: ['approve_then_send', 'auto_send', 'draft_only'], 
            default: 'approve_then_send' 
        },
        hitlAutoConfirmCount: { type: Number, default: 0 },
        hitlDraftCount: { type: Number, default: 0 },
        priorityOrder: [{ 
            type: String 
        }] // e.g. ['accuracy', 'speed', 'formatting', 'depth']
    },

    // ==========================================
    // 2. COGNITIVE PROFILE & BEHAVIORAL TRAITS
    // ==========================================
    behavioralPatterns: [{
        trait: String, // e.g., "Deadline Stress", "Fast Responder"
        confidence: { type: Number, default: 50 }, // 0-100
        firstDetected: { type: Date, default: Date.now },
        lastDetected: { type: Date, default: Date.now }
    }],

    longTermPlan: {
        mission: { type: String, default: "" }, // e.g., "Scale my agency"
        activeGoals: [String],
        lastUpdated: { type: Date, default: Date.now }
    },

    personalEntities: [{
        name: String,
        role: String,
        notes: String
    }],

    // System Metrics & Trust Standing
    metrics: {
        communicationClarity: { type: Number, default: 50 },
        reliabilityScore: { type: Number, default: 50 },
        trustIndex: { type: Number, default: 50 },
        expectationAlignment: { type: Number, default: 50 },
        compatibilityScore: { type: Number, default: 50 },
        experienceIndex: { type: Number, default: 50 },
        safetyComplianceScore: { type: Number, default: 50 }
    },

    historicalPatterns: [String],
    aiLearnings: [String],

    // ==========================================
    // 3. OPERATIONAL LOGS & INTERVENTIONS
    // ==========================================
    browserIntelligence: {
        failedDomains: [String],
        successfulDomains: [String],
        lastUpdated: { type: Date, default: Date.now }
    },

    interventionHistory: [{
        timestamp: { type: Date, default: Date.now },
        context: String,
        trigger: String,
        adviceGiven: String,
        userAction: String
    }],

    seenGuides: [String]
}, { 
    timestamps: true 
});

module.exports = mongoose.model('NuroMemory', nuroMemorySchema);
