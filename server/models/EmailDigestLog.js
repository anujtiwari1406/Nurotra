const mongoose = require("mongoose");

/**
 * EmailDigestLog — Records each of the 3 daily digest events per user.
 * Used to prevent duplicate digests in the same window and to show missed digests on login.
 */
const EmailDigestLogSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    // Which digest slot: 1 = morning (08:00), 2 = afternoon (14:00), 3 = evening (20:00)
    digestSlot: {
        type: Number,
        enum: [1, 2, 3],
        required: true
    },
    // Date string "YYYY-MM-DD" used to ensure uniqueness per day per slot
    digestDate: {
        type: String,   // e.g. "2026-06-09"
        required: true,
        index: true
    },
    deliveredAt: {
        type: Date,
        default: Date.now
    },
    // Time window this digest covers
    window: {
        from: { type: Date },
        to: { type: Date }
    },
    // Stats
    totalScraped: { type: Number, default: 0 },
    realEmailCount: { type: Number, default: 0 },
    filteredCount: { type: Number, default: 0 },
    // AI-generated summary paragraph
    summaryText: {
        type: String,
        default: ""
    },
    // InboxEmail records that were included in this digest
    emailIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "InboxEmail"
    }],
    // Top real emails for quick display (denormalized snapshot)
    topEmails: [{
        sender: String,
        subject: String,
        summary: String,
        urgency: String,
        priority: Number
    }],
    // Delivery status
    wasDeliveredLive: {
        type: Boolean,
        default: false  // was user online when it was pushed via socket?
    },
    socketDelivered: {
        type: Boolean,
        default: false
    },
    // Has the user acknowledged/seen this digest in app?
    isSeenByUser: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true
});

// One digest per user per slot per day
EmailDigestLogSchema.index({ userId: 1, digestDate: 1, digestSlot: 1 }, { unique: true });

// For fetching missed/recent digests
EmailDigestLogSchema.index({ userId: 1, deliveredAt: -1 });

module.exports = mongoose.model("EmailDigestLog", EmailDigestLogSchema);
