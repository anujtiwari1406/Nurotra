const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const UserSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String }, // Not required for Google Auth users
    googleId: { type: String },
    role: { type: String, enum: ["user", "influencer", "brand", "admin"], default: "user" },
    uniqueId: { type: String, unique: true },
    profileImg: { type: String, default: "" },
    createdAt: { type: Date, default: Date.now },
    isVerified: { type: Boolean, default: false },
    totalCollabs: { type: Number, default: 0 },
    successfulCollabs: { type: Number, default: 0 },
    gmailAccessToken: { type: String },
    gmailRefreshToken: { type: String },
    gmailEmail: { type: String },
    gmailTokenExpiry: { type: Number },
    googleAccessToken: { type: String },
    googleRefreshToken: { type: String },
    zoomAccessToken: { type: String },
    zoomRefreshToken: { type: String },
    microsoftAccessToken: { type: String },
    microsoftRefreshToken: { type: String },
    seenMatches: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],

    // Onboarding Fields
    onboarding_completed: { type: Boolean, default: false },
    fullName: { type: String },
    age: { type: Number, min: 13, max: 120 },
    nationality: { type: String },
    profession: { type: String },

    // ── Nurotra Product Lifecycle (AI-agent product) ────────────────────────
    // Replaces the legacy influencer/brand lifecycleStatus values for all NEW
    // analytics work. The old lifecycleStatus field is preserved below but
    // should NOT be used for Nurotra dashboards — use nurotraLifecycle instead.
    nurotraLifecycle: {
        type: String,
        enum: [
            "registered",
            "profile_completed",
            "orchestrator_used",
            "first_command",
            "first_execution",
            "first_successful_workflow",
            "returning_user",
            "repeat_user",
            "power_user"
        ],
        default: "registered",
        index: true
    },

    // Timestamped history of every lifecycle-stage transition.
    // Each entry: { stage, at: Date }
    // Enables drop-off funnel: "how many users reached each stage and when?"
    nurotraLifecycleHistory: [{
        stage: { type: String },
        at:    { type: Date, default: Date.now }
    }],

    // ── Segmentation ────────────────────────────────────────────────────────
    // Used for per-segment dashboards (Professors / Research Scholars / Early
    // Professionals).
    userType: {
        type: String,
        enum: ["professor", "research_scholar", "early_professional", "other"],
        default: "other",
        index: true
    },

    // ── Organization ────────────────────────────────────────────────────────
    organization: {
        name: { type: String, trim: true },
        type: { type: String, enum: ["university", "company", "research_lab", "other"] }
    },

    // ── ⚠️ LEGACY: Influencer/Brand Marketplace Fields ─────────────────────
    // These values were built for a prior product direction (brand/influencer
    // marketplace). They are preserved to avoid breaking existing code but
    // MUST NOT be used or extended for Nurotra AI-agent analytics work.
    // TODO: Remove in a future cleanup sprint once all consumers are migrated.
    //
    // NOTE: lifecycleStatus = LEGACY marketplace field (influencer/brand collab stages).
    //       nurotraLifecycle = CURRENT field driving all new admin dashboard analytics.
    lifecycleStatus: {
        type: String,
        enum: [
            "applied",
            "onboarded",
            "activated",
            "brand_viewed",
            "outreach_sent",
            "brand_responded",
            "collab_in_progress",
            "collab_completed",
            "retention_loop",
            "dormant"
        ],
        default: "applied"
    },
    atRiskTags: [{ type: String }],
    lastActivityAt: { type: Date, default: Date.now, index: true },

    // ── ⚠️ LEGACY onboardingProgress (brand/influencer milestones) ──────────
    // Kept for backward compatibility. For Nurotra, use nurotraLifecycleHistory.
    onboardingProgress: {
        registered: { type: Boolean, default: true },
        profileCompleted: { type: Boolean, default: false },
        firstBrandViewed: { type: Boolean, default: false },    // LEGACY
        firstMessageDrafted: { type: Boolean, default: false }, // LEGACY
        firstMessageSent: { type: Boolean, default: false }     // LEGACY
    },
    internalScores: {
        reliability: { type: Number, default: 0 },
        responsiveness: { type: Number, default: 0 }
    },
    adminNotes: [{
        text: String,
        createdAt: { type: Date, default: Date.now },
        adminName: String
    }],
    
    // Agent Memory & Personalization
    personaMemory: {
        type: Map,
        of: String,
        default: {}
    },
    extensionToken: { type: String },

    // Slack Multi-Tenant OAuth Fields
    slackBotAccessToken: { type: String },  // User-specific bot token from their Slack workspace
    slackUserAccessToken: { type: String }, // User token for searching
    slackUserId: { type: String }           // The Slack member ID (e.g. U12345) of this user
});

// Encrypt password before save
UserSchema.pre("save", async function () {
    if (!this.isModified("password") || !this.password) {
        return;
    }
    // Skip if already hashed (starts with $2a$ or $2b$)
    if (this.password.startsWith('$2a$') || this.password.startsWith('$2b$')) {
        return;
    }
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
});

// Sign-in Method
UserSchema.methods.matchPassword = async function (enteredPassword) {
    return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model("User", UserSchema);

// ── Compound indexes (explicit — supplement the inline index:true declarations)
// These support the most common admin aggregation queries.
UserSchema.index({ nurotraLifecycle: 1, createdAt: -1 });  // lifecycle funnel
UserSchema.index({ userType: 1, nurotraLifecycle: 1 });    // per-segment funnel
UserSchema.index({ "organization.name": 1 });              // org-level grouping
UserSchema.index({ createdAt: -1 });                       // cohort queries (registration week)
UserSchema.index({ lastActivityAt: -1 });                  // DAU/WAU/MAU activity windows
