/**
 * adminController.js — Extended for Nurotra analytics (admin dashboard v2)
 *
 * STRUCTURE:
 *   SECTION A: Legacy handlers (preserved, untouched)
 *     - getDashboardStats  — old marketplace funnel (legacy, keep for now)
 *     - getAdminUsers      — user list with legacy filters
 *     - updateUser         — generic user update
 *     - addAdminNote
 *     - getUserTimeline    — now extended to support new event types & date range
 *     - triggerBulkAction  — legacy bulk action
 *
 *   SECTION B: New Nurotra analytics handlers
 *     Evidence / Snapshot
 *       - getEvidenceSnapshot
 *     Users & Activation
 *       - getNurotraUsers
 *       - getUserDetail
 *       - getLifecycleFunnel
 *       - getRetentionMatrix
 *       - getDauSeries
 *     Sessions
 *       - getSessions
 *       - getSessionDetail
 *       - getSessionStats
 *     Commands
 *       - getCommands
 *       - getCommandDetail
 *       - getCommandStats
 *     Workflows / Execution
 *       - getWorkflows
 *       - getWorkflowStats
 *     Agents
 *       - getAgentStats
 *     Time Saved
 *       - getTimeSavedRollup
 *     Feedback
 *       - getFeedbackList
 *       - getFeedbackStats
 *     Errors
 *       - getErrorStats
 *     Activity Timeline (per-user)
 *       - getUserActivityTimeline
 */

const User               = require("../models/User");
const ActivityLog        = require("../models/ActivityLog");
const Session            = require("../models/Session");
const Command            = require("../models/Command");
const Feedback           = require("../models/Feedback");
const SystemExecutionLog = require("../models/SystemExecutionLog");
const { logEvent }       = require("../utils/eventLogger");
const au                 = require("../utils/analyticsUtils");

// ════════════════════════════════════════════════════════════════════════════
// SECTION A — Legacy Handlers (preserved unchanged)
// ════════════════════════════════════════════════════════════════════════════

// Get high-level stats for the legacy lifecycle funnel
exports.getDashboardStats = async (req, res) => {
    try {
        const { role } = req.query;
        let matchStage = {};

        if (role === "influencer" || role === "brand" || role === "user") {
            matchStage.role = role;
        } else {
            matchStage.role = { $in: ["influencer", "brand", "user", "admin"] };
        }

        const stats = await User.aggregate([
            { $match: matchStage },
            {
                $group: {
                    _id: {
                        $cond: [
                            { $eq: ["$role", "user"] },
                            "undecided",
                            { $ifNull: ["$lifecycleStatus", "applied"] }
                        ]
                    },
                    count: { $sum: 1 }
                }
            }
        ]);

        const formattedStats = {
            applied: 0, onboarded: 0, activated: 0, brand_viewed: 0,
            outreach_sent: 0, brand_responded: 0, collab_in_progress: 0,
            collab_completed: 0, retention_loop: 0, dormant: 0, undecided: 0
        };

        stats.forEach(s => {
            if (formattedStats.hasOwnProperty(s._id)) formattedStats[s._id] = s.count;
        });

        const atRiskQuery = {
            ...matchStage,
            $or: [
                { lastActivityAt: { $lt: new Date(Date.now() - 48 * 60 * 60 * 1000) } },
                { "onboardingProgress.profileCompleted": true, "onboardingProgress.firstMessageSent": false, createdAt: { $lt: new Date(Date.now() - 72 * 60 * 60 * 1000) } }
            ]
        };
        const atRiskCount = await User.countDocuments(atRiskQuery);
        const totalUsers  = await User.countDocuments(matchStage);

        const profileCountResult = await User.aggregate([
            { $match: matchStage },
            {
                $lookup: { from: "influencers", localField: "_id", foreignField: "userId", as: "infProfile" }
            },
            {
                $lookup: { from: "brands", localField: "_id", foreignField: "userId", as: "brandProfile" }
            },
            {
                $project: {
                    hasProfile: {
                        $or: [
                            { $gt: [{ $size: "$infProfile" }, 0] },
                            { $gt: [{ $size: "$brandProfile" }, 0] },
                            { $eq: ["$onboardingProgress.profileCompleted", true] }
                        ]
                    }
                }
            },
            { $match: { hasProfile: true } },
            { $count: "count" }
        ]);

        const profileCount = profileCountResult[0]?.count || 0;

        const getUniqueUsersWithEvent = async (eventType) => {
            const result = await ActivityLog.aggregate([
                { $match: { eventType } },
                { $group: { _id: "$userId" } },
                { $count: "count" }
            ]);
            return result[0]?.count || 0;
        };

        const funnelSteps = [
            { label: "Registered",        count: totalUsers },
            { label: "Profile Completed",  count: profileCount },
            { label: "First Brand Viewed", count: await getUniqueUsersWithEvent("brand_viewed") },
            { label: "First Message Sent", count: await getUniqueUsersWithEvent("message_sent") }
        ];

        const influencerFunnel = [
            { label: "Registered",        count: await User.countDocuments({ role: "influencer" }) },
            { label: "Profile Completed",  count: await User.countDocuments({ role: "influencer", "onboardingProgress.profileCompleted": true }) },
            { label: "First Brand Viewed", count: await User.countDocuments({ role: "influencer", "onboardingProgress.firstBrandViewed": true }) },
            { label: "First Message Sent", count: await User.countDocuments({ role: "influencer", "onboardingProgress.firstMessageSent": true }) }
        ];

        const brandFunnel = [
            { label: "Registered",        count: await User.countDocuments({ role: "brand" }) },
            { label: "Profile Completed",  count: await User.countDocuments({ role: "brand", "onboardingProgress.profileCompleted": true }) },
            { label: "First Brand Viewed", count: await User.countDocuments({ role: "brand", "onboardingProgress.firstBrandViewed": true }) },
            { label: "First Message Sent", count: await User.countDocuments({ role: "brand", "onboardingProgress.firstMessageSent": true }) }
        ];

        res.json({ funnel: formattedStats, atRiskCount, combinedFunnel: funnelSteps, influencerFunnel, brandFunnel });
    } catch (error) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// Get detailed user list with legacy filters
exports.getAdminUsers = async (req, res) => {
    try {
        const { status, atRisk, search, role } = req.query;
        let query = {};

        if (role === "influencer" || role === "brand" || role === "user") {
            query.role = role;
        } else {
            query.role = { $in: ["influencer", "brand", "user"] };
        }

        if (status) query.lifecycleStatus = status;
        if (atRisk === "true") {
            query.lastActivityAt = { $lt: new Date(Date.now() - 48 * 60 * 60 * 1000) };
        }
        if (search) {
            query.$or = [
                { name: { $regex: search, $options: "i" } },
                { email: { $regex: search, $options: "i" } }
            ];
        }

        const SENSITIVE_FIELDS = "-password -gmailAccessToken -gmailRefreshToken -googleAccessToken -googleRefreshToken -zoomAccessToken -zoomRefreshToken -microsoftAccessToken -microsoftRefreshToken -extensionToken -slackBotAccessToken -slackUserAccessToken";

        const users = await User.find(query).select(SENSITIVE_FIELDS).sort({ lastActivityAt: -1 });
        res.json(users);
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

exports.updateUser = async (req, res) => {
    try {
        const { userId } = req.params;
        const updates    = req.body;
        const user       = await User.findByIdAndUpdate(userId, updates, { new: true })
            .select("-password -gmailAccessToken -gmailRefreshToken -googleAccessToken -googleRefreshToken -zoomAccessToken -zoomRefreshToken -microsoftAccessToken -microsoftRefreshToken -extensionToken -slackBotAccessToken -slackUserAccessToken");
        res.json(user);
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

exports.addAdminNote = async (req, res) => {
    try {
        const { userId } = req.params;
        const { text, adminName } = req.body;
        const user = await User.findById(userId);
        user.adminNotes.push({ text, adminName, createdAt: new Date() });
        await user.save();
        res.json(user.adminNotes);
    } catch (error) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

exports.triggerBulkAction = async (req, res) => {
    try {
        const { filter, action, metadata } = req.body;
        const users = await User.find(filter);
        for (const user of users) {
            if (action === "update_status") {
                user.lifecycleStatus = metadata.newStatus; // LEGACY field
                await user.save();
            }
            await logEvent(user._id, "feedback_submitted", { intervention: action, details: metadata });
        }
        res.json({ success: true, count: users.length });
    } catch (error) {
        res.status(e.status || 500).json({ message: e.message });
    }
};


// ════════════════════════════════════════════════════════════════════════════
// SECTION B — New Nurotra Analytics Handlers
// ════════════════════════════════════════════════════════════════════════════

// ── Helper: validate + parse query date range ─────────────────────────────────
function dateRange(req) {
    return au.parseDateRange(req.query);
}

// ── Helper: safe integer query param ─────────────────────────────────────────
function intParam(req, key, fallback = 50) {
    const v = parseInt(req.query[key], 10);
    return isNaN(v) ? fallback : Math.max(1, Math.min(v, 500));
}

// ── Helper: pagination params ─────────────────────────────────────────────────
// Helper to parse pagination params and enforce a strict upper limit
const paginationParams = (req) => {
    const page = parseInt(req.query.page, 10) || 1;
    const rawLimit = parseInt(req.query.limit, 10) || 50;
    const limit = Math.min(rawLimit, 100); // Enforce max page size of 100
    const skip = (page - 1) * limit;
    return { page, limit, skip };
};

// ─────────────────────────────────────────────────────────────────────────────
// Evidence Snapshot (all headline numbers in one call)
// GET /api/admin/analytics/evidence
// ─────────────────────────────────────────────────────────────────────────────
exports.getEvidenceSnapshot = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const snapshot = await au.getEvidenceSnapshot({ from, to });
        res.json({ from, to, ...snapshot });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};


// ─────────────────────────────────────────────────────────────────────────────
// Organizations / Universities
// GET /api/admin/analytics/organizations
// ─────────────────────────────────────────────────────────────────────────────
exports.getOrganizations = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const orgs = await au.getOrganizationStats({ from, to });
        res.json({ from, to, organizations: orgs });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Active Users Series (DAU/WAU/MAU)
// GET /api/admin/analytics/active-users
// ─────────────────────────────────────────────────────────────────────────────
exports.getActiveUsers = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const data = await au.getActiveUsersSeries({ from, to });
        res.json({ from, to, ...data });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Engagement (DAU, WAU, MAU, Stickiness)
// GET /api/admin/analytics/engagement
// ─────────────────────────────────────────────────────────────────────────────
exports.getEngagement = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const stats = await au.getEngagementStats({ from, to });
        res.json({ from, to, ...stats });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Registration Cohorts
// GET /api/admin/analytics/cohorts
// ─────────────────────────────────────────────────────────────────────────────
exports.getCohorts = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const cohorts = await au.getCohortRetention({ from, to });
        res.json({ from, to, cohorts });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Outcomes / Value
// GET /api/admin/analytics/outcomes
// ─────────────────────────────────────────────────────────────────────────────
exports.getOutcomes = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const outcomes = await au.getOutcomes({ from, to });
        res.json({ from, to, outcomes });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// User Types Comparison
// GET /api/admin/analytics/user-types
// ─────────────────────────────────────────────────────────────────────────────
exports.getUserTypes = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const comparison = await au.getUserTypeComparison({ from, to });
        res.json({ from, to, comparison });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Multi-Agent Coordination
// GET /api/admin/analytics/multi-agent
// ─────────────────────────────────────────────────────────────────────────────
exports.getMultiAgentCoordination = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const [combinations, sequences] = await Promise.all([
            au.getMultiAgentCombinations({ from, to }),
            au.getAgentSequences({ from, to })
        ]);
        res.json({ from, to, combinations, sequences });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Features Usage & Funnel
// GET /api/admin/analytics/features
// ─────────────────────────────────────────────────────────────────────────────
exports.getFeatureStats = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const featureName = req.query.feature || null;
        const [usage, funnel] = await Promise.all([
            au.getFeatureUsage({ from, to }),
            au.getFeatureFunnel({ from, to, featureName })
        ]);
        res.json({ from, to, feature: featureName, usage, funnel });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Users — Nurotra-facing list (lifecycle, segment, search)
// GET /api/admin/analytics/users
//   ?lifecycle=first_command&userType=professor&search=&page=1&limit=50
// ─────────────────────────────────────────────────────────────────────────────
exports.getNurotraUsers = async (req, res) => {
    try {
        const { lifecycle, userType, search, sortBy = "createdAt", sortDir = "desc" } = req.query;
        const { page, limit, skip } = paginationParams(req);

        const query = {};
        if (lifecycle) query.nurotraLifecycle = lifecycle;
        if (userType)  query.userType = userType;
        if (search) {
            query.$or = [
                { name:  { $regex: search, $options: "i" } },
                { email: { $regex: search, $options: "i" } }
            ];
        }

        const sort = { [sortBy]: sortDir === "asc" ? 1 : -1 };

        const [users, total] = await Promise.all([
            User.find(query)
                .select("name email createdAt nurotraLifecycle userType organization lastActivityAt onboarding_completed role")
                .sort(sort)
                .skip(skip)
                .limit(limit)
                .lean(),
            User.countDocuments(query)
        ]);

        res.json({ users, total, page, limit, pages: Math.ceil(total / limit) });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// User Detail (single user + their stats)
// GET /api/admin/analytics/users/:userId
// ─────────────────────────────────────────────────────────────────────────────
exports.getUserDetail = async (req, res) => {
    try {
        const { userId } = req.params;

        const [user, totalCommands, totalWorkflows, successfulWorkflows, sessions] = await Promise.all([
            User.findById(userId)
                .select("-password -gmailAccessToken -gmailRefreshToken -googleAccessToken -googleRefreshToken -zoomAccessToken -zoomRefreshToken -microsoftAccessToken -microsoftRefreshToken -extensionToken -slackBotAccessToken -slackUserAccessToken")
                .lean(),
            Command.countDocuments({ userId }),
            SystemExecutionLog.countDocuments({ userId }),
            SystemExecutionLog.countDocuments({ userId, state: "Completed" }),
            Session.countDocuments({ userId })
        ]);

        if (!user) return res.status(404).json({ message: "User not found" });

        res.json({
            user,
            stats: { totalCommands, totalWorkflows, successfulWorkflows, sessions }
        });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Lifecycle Funnel
// GET /api/admin/analytics/funnel
// ─────────────────────────────────────────────────────────────────────────────
exports.getLifecycleFunnel = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const funnel = await au.getLifecycleFunnel({ from, to });
        res.json({ from, to, funnel });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Retention Matrix
// GET /api/admin/analytics/retention
//   ?cohortFrom=&cohortTo=&window=7&type=activity|login
// ─────────────────────────────────────────────────────────────────────────────
exports.getRetentionMatrix = async (req, res) => {
    try {
        const cohortFrom  = req.query.cohortFrom ? new Date(req.query.cohortFrom) : new Date(Date.now() - 30 * 86400000);
        const cohortTo    = req.query.cohortTo   ? new Date(req.query.cohortTo)   : new Date();
        const windowDays  = parseInt(req.query.window, 10) || 7;
        const type        = req.query.type || "activity";

        const result = await au.getRetentionCohort({ cohortFrom, cohortTo, windowDays, type });
        res.json({ cohortFrom, cohortTo, windowDays, type, ...result });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// DAU Series (for chart)
// GET /api/admin/analytics/dau
// ─────────────────────────────────────────────────────────────────────────────
exports.getDauSeries = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const series = await au.getDauSeries(from, to);
        res.json({ from, to, series });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Sessions — list
// GET /api/admin/analytics/sessions
//   ?userId=&status=open|closed&page=1&limit=50
// ─────────────────────────────────────────────────────────────────────────────
exports.getSessions = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const { userId, status } = req.query;
        const { page, limit, skip } = paginationParams(req);

        const query = { startTime: { $gte: from, $lte: to } };
        if (userId) query.userId = userId;
        if (status) query.status = status;

        const [sessions, total] = await Promise.all([
            Session.find(query)
                .sort({ startTime: -1 })
                .skip(skip)
                .limit(limit)
                .populate("userId", "name email")
                .lean(),
            Session.countDocuments(query)
        ]);

        res.json({ sessions, total, page, limit, pages: Math.ceil(total / limit) });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Session Detail
// GET /api/admin/analytics/sessions/:sessionId
// ─────────────────────────────────────────────────────────────────────────────
exports.getSessionDetail = async (req, res) => {
    try {
        const { sessionId } = req.params;

        const [session, events] = await Promise.all([
            Session.findOne({ sessionId }).populate("userId", "name email nurotraLifecycle").lean(),
            ActivityLog.find({ sessionId }).sort({ timestamp: 1 }).lean()
        ]);

        if (!session) return res.status(404).json({ message: "Session not found" });
        res.json({ session, events });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Session Stats (aggregate)
// GET /api/admin/analytics/sessions/stats
// ─────────────────────────────────────────────────────────────────────────────
exports.getSessionStats = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const stats = await au.getSessionStats({ from, to });
        res.json({ from, to, ...stats });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Commands — list
// GET /api/admin/analytics/commands
//   ?userId=&status=&intentCategory=&page=1&limit=50
// ─────────────────────────────────────────────────────────────────────────────
exports.getCommands = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const { userId, status, intentCategory } = req.query;
        const { page, limit, skip } = paginationParams(req);

        const query = { submittedAt: { $gte: from, $lte: to } };
        if (userId)         query.userId = userId;
        if (status)         query.status = status;
        if (intentCategory) query.intentCategory = intentCategory;

        const [commands, total] = await Promise.all([
            Command.find(query)
                .sort({ submittedAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate("userId", "name email")
                .lean(),
            Command.countDocuments(query)
        ]);

        res.json({ commands, total, page, limit, pages: Math.ceil(total / limit) });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Command Detail
// GET /api/admin/analytics/commands/:commandId
// ─────────────────────────────────────────────────────────────────────────────
exports.getCommandDetail = async (req, res) => {
    try {
        const { commandId } = req.params;

        const [command, execLogs] = await Promise.all([
            Command.findById(commandId).populate("userId", "name email nurotraLifecycle").lean(),
            SystemExecutionLog.find({ commandId }).sort({ timestamp: 1 }).lean()
        ]);

        if (!command) return res.status(404).json({ message: "Command not found" });
        res.json({ command, execLogs });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Command Stats (aggregate)
// GET /api/admin/analytics/commands/stats
// ─────────────────────────────────────────────────────────────────────────────
exports.getCommandStats = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const stats = await au.getCommandStats({ from, to });
        res.json({ from, to, ...stats });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Workflows — list (SystemExecutionLog)
// GET /api/admin/analytics/workflows
//   ?userId=&agentType=&state=&isMultiAgent=&page=1&limit=50
// ─────────────────────────────────────────────────────────────────────────────
exports.getWorkflows = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const { userId, agentType, state, isMultiAgent } = req.query;
        const { page, limit, skip } = paginationParams(req);

        const query = { timestamp: { $gte: from, $lte: to } };
        if (userId)      query.userId = userId;
        if (agentType)   query.agentType = agentType;
        if (state)       query.state = state;
        if (isMultiAgent !== undefined) query.isMultiAgent = isMultiAgent === "true";

        const [workflows, total] = await Promise.all([
            SystemExecutionLog.find(query)
                .sort({ timestamp: -1 })
                .skip(skip)
                .limit(limit)
                .populate("userId", "name email")
                .lean(),
            SystemExecutionLog.countDocuments(query)
        ]);

        res.json({ workflows, total, page, limit, pages: Math.ceil(total / limit) });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Workflow Stats (aggregate)
// GET /api/admin/analytics/workflows/stats
// ─────────────────────────────────────────────────────────────────────────────
exports.getWorkflowStats = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const stats = await au.getWorkflowStats({ from, to });
        res.json({ from, to, ...stats });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Agent Stats (per-agent breakdown)
// GET /api/admin/analytics/agents/stats
// ─────────────────────────────────────────────────────────────────────────────
exports.getAgentStats = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const stats = await au.getAgentStats({ from, to });
        res.json({ from, to, agents: stats });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Time Saved Rollup
// GET /api/admin/analytics/time-saved
// ─────────────────────────────────────────────────────────────────────────────
exports.getTimeSavedRollup = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const rollup = await au.getTimeSavedRollup({ from, to });
        res.json({ from, to, ...rollup });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Feedback — list
// GET /api/admin/analytics/feedback
//   ?agentType=&rating=&page=1&limit=50
// ─────────────────────────────────────────────────────────────────────────────
exports.getFeedbackList = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const { agentType, rating } = req.query;
        const { page, limit, skip } = paginationParams(req);

        const query = { submittedAt: { $gte: from, $lte: to } };
        if (agentType) query.agentType = agentType;
        if (rating)    query.rating = parseInt(rating, 10);

        const [feedback, total] = await Promise.all([
            Feedback.find(query)
                .sort({ submittedAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate("userId", "name email")
                .lean(),
            Feedback.countDocuments(query)
        ]);

        res.json({ feedback, total, page, limit, pages: Math.ceil(total / limit) });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Feedback Stats (aggregate)
// GET /api/admin/analytics/feedback/stats
// ─────────────────────────────────────────────────────────────────────────────
exports.getFeedbackStats = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const stats = await au.getFeedbackStats({ from, to });
        res.json({ from, to, ...stats });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Error Stats (aggregate)
// GET /api/admin/analytics/errors/stats
// ─────────────────────────────────────────────────────────────────────────────
exports.getErrorStats = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const stats = await au.getErrorStats({ from, to });
        res.json({ from, to, ...stats });
    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// User Activity Timeline — extended from legacy getUserTimeline
// GET /api/admin/analytics/users/:userId/timeline
//   ?limit=100&from=&to=&eventType=
// ─────────────────────────────────────────────────────────────────────────────
exports.getUserActivityTimeline = async (req, res) => {
    try {
        const { userId } = req.params;
        const { from, to } = dateRange(req);
        const limit     = intParam(req, "limit", 100);
        const { eventType } = req.query;

        // Query builders
        const baseQuery = { userId, timestamp: { $gte: from, $lte: to } };
        const cmdQuery  = { userId, submittedAt: { $gte: from, $lte: to } };

        // We fetch up to `limit` from each collection to ensure we have enough,
        // then merge and slice to the global `limit`.

        // 1. ActivityLog
        let alQuery = { ...baseQuery };
        if (eventType) alQuery.eventType = eventType;
        
        const activityLogsPromise = ActivityLog.find(alQuery)
            .sort({ timestamp: -1 })
            .limit(limit)
            .lean();

        // 2. Command
        // We only fetch commands if no eventType is specified or if they map to command_submitted/completed
        let commandsPromise = Promise.resolve([]);
        if (!eventType || eventType === 'command_submitted' || eventType === 'command_completed') {
            commandsPromise = Command.find(cmdQuery)
                .sort({ submittedAt: -1 })
                .limit(limit)
                .lean();
        }

        // 3. SystemExecutionLog
        // We only fetch executions if no eventType is specified or if they map to workflow_* / agent_*
        let execsPromise = Promise.resolve([]);
        if (!eventType || eventType.startsWith('workflow_') || eventType.startsWith('agent_')) {
            execsPromise = SystemExecutionLog.find(baseQuery)
                .sort({ timestamp: -1 })
                .limit(limit)
                .lean();
        }

        const [activityLogs, commands, execs] = await Promise.all([
            activityLogsPromise, commandsPromise, execsPromise
        ]);

        // Merge Strategy: Normalize Command and SystemExecutionLog into the ActivityLog shape
        
        const merged = [...activityLogs]; // already in correct shape

        commands.forEach(cmd => {
            merged.push({
                _id: cmd._id,
                userId: cmd.userId,
                sessionId: cmd.sessionId,
                workflowId: cmd.workflowId,
                commandId: cmd._id,
                eventType: "command_" + (cmd.status === "completed" ? "completed" : cmd.status === "failed" ? "failed" : "submitted"),
                timestamp: cmd.submittedAt,
                metadata: {
                    intentCategory: cmd.intentCategory,
                    originalText: cmd.originalText,
                    durationMs: cmd.durationMs
                }
            });
        });

        execs.forEach(exec => {
            merged.push({
                _id: exec._id,
                userId: exec.userId,
                sessionId: exec.sessionId,
                workflowId: exec.workflowId,
                commandId: exec.commandId,
                agentType: exec.agentType,
                eventType: "agent_execution_" + (exec.state === "Completed" ? "completed" : exec.state === "Failed" ? "failed" : "started"),
                timestamp: exec.timestamp,
                metadata: {
                    isMultiAgent: exec.isMultiAgent,
                    durationMs: exec.durationMs,
                    timeSavedEstimate: exec.timeSavedEstimate
                }
            });
        });

        // Sort unified stream newest-first
        merged.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

        // Slice to requested limit
        res.json(merged.slice(0, limit));

    } catch (e) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// Keep legacy getUserTimeline handler for backward compatibility
// (old endpoint: GET /api/admin/users/:userId/timeline)
exports.getUserTimeline = async (req, res) => {
    try {
        const { userId } = req.params;
        const logs = await ActivityLog.find({ userId }).sort({ timestamp: -1 }).limit(100);
        res.json(logs);
    } catch (error) {
        res.status(e.status || 500).json({ message: e.message });
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// User Types Comparison
// GET /api/admin/analytics/user-types
// ─────────────────────────────────────────────────────────────────────────────
exports.getUserTypes = async (req, res) => {
    try {
        const { from, to } = dateRange(req);
        const comparison = await au.getUserTypeComparison({ from, to });
        res.json({ from, to, comparison });
    } catch (e) {
        res.status(500).json({ message: e.message });
    }
};
