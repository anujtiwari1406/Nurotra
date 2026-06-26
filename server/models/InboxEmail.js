const mongoose = require("mongoose");

/**
 * InboxEmail — Persistent store for every email Nurotra has ever scraped.
 * gmailMessageId is unique per user — prevents duplicate scrapes.
 */
const InboxEmailSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    // Gmail's own message ID — used to prevent duplicate scraping
    gmailMessageId: {
        type: String,
        required: true
    },
    sender: {
        type: String,
        default: ""
    },
    senderEmail: {
        type: String,
        lowercase: true,
        trim: true,
        default: ""
    },
    subject: {
        type: String,
        default: "(No Subject)"
    },
    snippet: {
        type: String,
        default: ""
    },
    receivedAt: {
        type: Date,
        default: Date.now,
        index: true
    },
    // AI-generated classification
    classification: {
        category: {
            type: String,
            enum: ["real", "newsletter", "notification", "promotional", "spam", "unclassified"],
            default: "unclassified"
        },
        priority: {
            type: Number, // 0–100
            default: 0
        },
        summary: {
            type: String,  // one-liner AI summary
            default: ""
        },
        requiredAction: {
            type: String,
            enum: ["reply", "review", "archive", "none"],
            default: "none"
        },
        urgency: {
            type: String,
            enum: ["high", "medium", "low", "none"],
            default: "none"
        }
    },
    // Linked contact if sender is already in the user's contacts
    contactId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Contact",
        default: null
    },
    // Digest tracking
    isNotifiedInDigest: {
        type: Boolean,
        default: false,
        index: true
    },
    digestId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "EmailDigestLog",
        default: null
    },
    // User interaction state
    isReadByUser: {
        type: Boolean,
        default: false
    },
    isArchivedByUser: {
        type: Boolean,
        default: false
    },
    // Classification method: "ai" | "heuristic" | "fallback"
    classificationMethod: {
        type: String,
        enum: ["ai", "heuristic", "fallback"],
        default: "fallback"
    },
    // Track if an automated holding reply was sent for high urgency emails
    autoHoldSent: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true
});

// Unique compound index: one record per user+message
InboxEmailSchema.index({ userId: 1, gmailMessageId: 1 }, { unique: true });

// Fast queries for digest builder
InboxEmailSchema.index({ userId: 1, isNotifiedInDigest: 1, receivedAt: -1 });

// Fast queries for inbox panel
InboxEmailSchema.index({ userId: 1, "classification.category": 1, receivedAt: -1 });

module.exports = mongoose.model("InboxEmail", InboxEmailSchema);
