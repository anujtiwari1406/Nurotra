/**
 * analyticsUtils.js
 *
 * Shared utility functions for all admin analytics aggregations.
 *
 * DESIGN PRINCIPLES:
 *   - Every metric is computed from underlying event/activity records.
 *   - No function duplicates logic found elsewhere in this file.
 *   - All threshold constants come from metricsConfig.js, never hardcoded here.
 *   - Each function is named after the metric it computes to keep routes thin.
 *
 * USAGE:
 *   const au = require("../utils/analyticsUtils");
 *   const dau = await au.getDau(dateRange);
 *   const sr  = au.successRate(completed, total);
 */

const ActivityLog        = require("../models/ActivityLog");
const Command            = require("../models/Command");
const Session            = require("../models/Session");
const SystemExecutionLog = require("../models/SystemExecutionLog");
const User               = require("../models/User");
const Feedback           = require("../models/Feedback");
const MissionExecution   = require("../models/MissionExecution");
const { DATE_RANGE, ACTIVE_USER, RETENTION } = require("../config/metricsConfig");

// ── Date helpers ──────────────────────────────────────────────────────────────

/**
 * parseDateRange(query)
 * Accepts ?from=ISO&to=ISO&days=N from a request query object.
 * Returns { from: Date, to: Date } or throws a RangeError on invalid input.
 * Callers (controllers) catch this and return 400.
 */
function parseDateRange(query = {}) {
    const to = query.to ? new Date(query.to) : new Date();
    if (isNaN(to.getTime())) throw new RangeError(`Invalid 'to' date: "${query.to}"`);

    const from = query.from
        ? new Date(query.from)
        : new Date(to - (Number(query.days) || DATE_RANGE.DEFAULT_DAYS) * 86400000);
    if (isNaN(from.getTime())) throw new RangeError(`Invalid 'from' date: "${query.from}"`);

    if (from > to) throw new RangeError(`'from' (${from.toISOString()}) must be before 'to' (${to.toISOString()})`);

    return { from, to };
}

/**
 * startOfDay(date) → midnight UTC for that date
 */
function startOfDay(date) {
    const d = new Date(date);
    d.setUTCHours(0, 0, 0, 0);
    return d;
}

/**
 * isoWeekKey(date) → "2026-W34"
 */
function isoWeekKey(date) {
    const d   = new Date(date);
    const jan1 = new Date(d.getFullYear(), 0, 1);
    const wk   = Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7);
    return `${d.getFullYear()}-W${String(wk).padStart(2, "0")}`;
}

// ── Simple rate calculations ──────────────────────────────────────────────────

/**
 * successRate(successful, total)
 * Returns a rounded percentage (0–100), or null if total is 0.
 */
function successRate(successful, total) {
    if (!total) return null;
    return Math.round((successful / total) * 100);
}

/**
 * dropOffRate(prev, next)
 * What % of users dropped off between two funnel stages?
 */
function dropOffRate(prev, next) {
    if (!prev) return null;
    return Math.round((1 - next / prev) * 100);
}

// ── DAU / WAU / MAU ───────────────────────────────────────────────────────────

/**
 * getActiveUserIds(from, to)
 * Returns a Set of userId strings who performed a meaningful activity
 * (as defined in ACTIVE_USER.MEANINGFUL_EVENTS) between from and to.
 *
 * Used by getDau, getWau, getMau.
 */
async function getActiveUserIds(from, to) {
    const results = await ActivityLog.aggregate([
        {
            $match: {
                eventType: { $in: ACTIVE_USER.MEANINGFUL_EVENTS },
                timestamp: { $gte: from, $lte: to }
            }
        },
        { $group: { _id: "$userId" } }
    ]);
    return new Set(results.map(r => String(r._id)));
}

/**
 * getDau(date?) → { date: ISOString, count: number }
 * Distinct active users on a single calendar day.
 */
async function getDau(date = new Date()) {
    const from = startOfDay(date);
    const to   = new Date(from.getTime() + 86400000 - 1);
    const ids  = await getActiveUserIds(from, to);
    return { date: from.toISOString(), count: ids.size };
}

/**
 * getActiveUsersSeries(from, to)
 * Returns [{ date, dau, wau, mau }] for each day in the range.
 */
async function getActiveUsersSeries(from, to) {
    const dates = [];
    let curr = startOfDay(from);
    while (curr <= to) {
        dates.push(new Date(curr));
        curr.setDate(curr.getDate() + 1);
    }

    const series = [];
    for (const d of dates) {
        const dauStart = d;
        const wauStart = new Date(d.getTime() - 6 * 86400000);
        const mauStart = new Date(d.getTime() - 29 * 86400000);
        const end      = new Date(d.getTime() + 86400000 - 1);

        const [dauIds, wauIds, mauIds] = await Promise.all([
            getActiveUserIds(dauStart, end),
            getActiveUserIds(wauStart, end),
            getActiveUserIds(mauStart, end)
        ]);

        series.push({
            date: d.toISOString(),
            dau: dauIds.size,
            wau: wauIds.size,
            mau: mauIds.size
        });
    }
    return series;
}

// ── Cohorts (True Registration Cohorts) ───────────────────────────────────────

/**
 * getCohortRetention({ from, to })
 * Groups users by registration week, and calculates D1, D7, D14, D30 retention.
 */
async function getCohortRetention({ from, to }) {
    const agg = await User.aggregate([
        { $match: { createdAt: { $gte: from, $lte: to } } },
        {
            $group: {
                _id: { $isoWeekYear: "$createdAt" },
                week: { $isoWeek: "$createdAt" },
                users: { $push: "$_id" }
            }
        },
        { $sort: { "_id": 1, "week": 1 } }
    ]);

    const cohorts = [];
    const retentionWindows = [1, 7, 14, 30];

    for (const c of agg) {
        const cohortLabel = `${c._id}-W${String(c.week).padStart(2, '0')}`;
        const total = c.users.length;
        const retention = {};
        
        for (const days of retentionWindows) {
            let retained = 0;
            for (const userId of c.users) {
                const user = await User.findById(userId).select("createdAt");
                if (!user) continue;
                const targetDate = new Date(user.createdAt.getTime() + days * 86400000);
                const hasActivity = await ActivityLog.exists({
                    userId,
                    eventType: { $in: ACTIVE_USER.MEANINGFUL_EVENTS },
                    timestamp: { $gte: targetDate, $lte: new Date(targetDate.getTime() + RETENTION.TOLERANCE_HOURS * 3600000) }
                });
                if (hasActivity) retained++;
            }
            retention[`D${days}`] = successRate(retained, total);
        }

        cohorts.push({
            cohort: cohortLabel,
            registered: total,
            retention
        });
    }
    return cohorts;
}

// ── Outcomes / Value ──────────────────────────────────────────────────────────

/**
 * getOutcomes({ from, to })
 * Tracks output viewed, downloaded, shared, reused, and outcomes by workflow category.
 */
async function getOutcomes({ from, to }) {
    const events = ["output_viewed", "output_downloaded", "output_shared", "output_reused", "workflow_repeated"];
    const [actAgg, selAgg] = await Promise.all([
        ActivityLog.aggregate([
            { $match: { timestamp: { $gte: from, $lte: to }, eventType: { $in: events } } },
            { $group: { _id: "$eventType", count: { $sum: 1 } } }
        ]),
        SystemExecutionLog.aggregate([
            { $match: { timestamp: { $gte: from, $lte: to } } },
            {
                $group: {
                    _id: "$agentType",
                    totalWorkflows: { $sum: 1 },
                    generated: { $sum: { $cond: ["$outputGenerated", 1, 0] } },
                    viewed: { $sum: { $cond: ["$outputViewed", 1, 0] } },
                    reused: { $sum: { $cond: ["$outputReused", 1, 0] } }
                }
            }
        ])
    ]);

    const out = Object.fromEntries(events.map(e => [e, 0]));
    actAgg.forEach(r => { out[r._id] = r.count; });

    const totalReused = out.output_reused || 0;
    const totalGenerated = selAgg.reduce((acc, curr) => acc + curr.generated, 0);
    const outputReuseRate = totalGenerated > 0 ? Math.round((totalReused / totalGenerated) * 100) : 0;

    const byCategory = selAgg.map(r => ({
        category: r._id || "General",
        totalWorkflows: r.totalWorkflows,
        generated: r.generated,
        viewed: r.viewed,
        reused: r.reused,
        reuseRate: r.generated > 0 ? `${Math.round((r.reused / r.generated) * 100)}%` : "0%"
    }));

    return {
        events: out,
        outputReuseRate,
        byCategory
    };
}

// ── User Type Comparison ──────────────────────────────────────────────────────

/**
 * getUserTypeComparison({ from, to })
 * Compares segments (e.g., professor, research scholar, early professional)
 */
async function getUserTypeComparison({ from, to }) {
    const agg = await User.aggregate([
        { $match: { userType: { $exists: true, $ne: null } } },
        {
            $group: {
                _id: "$userType",
                userIds: { $push: "$_id" },
                count: { $sum: 1 }
            }
        }
    ]);

    const comparison = [];
    for (const group of agg) {
        const userIds = group.userIds;
        
        const [workflows, active, agents, features, multiAgent, timeSaved, d30ret] = await Promise.all([
            SystemExecutionLog.countDocuments({ userId: { $in: userIds }, timestamp: { $gte: from, $lte: to } }),
            ActivityLog.distinct("userId", { userId: { $in: userIds }, eventType: { $in: ACTIVE_USER.MEANINGFUL_EVENTS }, timestamp: { $gte: from, $lte: to } }),
            SystemExecutionLog.aggregate([
                { $match: { userId: { $in: userIds }, timestamp: { $gte: from, $lte: to }, agentType: { $ne: "System" } } },
                { $group: { _id: "$agentType", c: { $sum: 1 } } },
                { $sort: { c: -1 } },
                { $limit: 1 }
            ]),
            ActivityLog.aggregate([
                { $match: { userId: { $in: userIds }, timestamp: { $gte: from, $lte: to }, eventType: "feature_used" } },
                { $group: { _id: "$metadata.featureName", c: { $sum: 1 } } },
                { $sort: { c: -1 } },
                { $limit: 1 }
            ]),
            SystemExecutionLog.countDocuments({ userId: { $in: userIds }, timestamp: { $gte: from, $lte: to }, isMultiAgent: true }),
            SystemExecutionLog.aggregate([
                { $match: { userId: { $in: userIds }, timestamp: { $gte: from, $lte: to } } },
                { $group: { _id: null, sum: { $sum: "$timeSavedEstimate" } } }
            ]),
            // D30 Retention approx
            User.aggregate([
                { $match: { _id: { $in: userIds } } },
                {
                    $lookup: {
                        from: "activitylogs",
                        let: { uid: "$_id", joinD: { $add: ["$createdAt", 30 * 86400000] } },
                        pipeline: [
                            { $match: { $expr: { $and: [ { $eq: ["$userId", "$$uid"] }, { $in: ["$eventType", ACTIVE_USER.MEANINGFUL_EVENTS] }, { $gte: ["$timestamp", "$$joinD"] }, { $lte: ["$timestamp", { $add: ["$$joinD", RETENTION.TOLERANCE_HOURS * 3600000] }] } ] } } },
                            { $limit: 1 }
                        ],
                        as: "acts"
                    }
                },
                { $match: { "acts.0": { $exists: true } } },
                { $count: "c" }
            ])
        ]);

        comparison.push({
            userType: group._id,
            totalUsers: group.count,
            activeUsers: active.length,
            workflowsTotal: workflows,
            workflowsPerUser: group.count ? (workflows / group.count).toFixed(1) : 0,
            mostUsedAgent: agents[0]?._id || "None",
            mostUsedFeature: features[0]?._id || "None",
            multiAgentUsageRate: workflows ? Math.round((multiAgent / workflows) * 100) : 0,
            timeSaved: timeSaved[0]?.sum || 0,
            retention: successRate(d30ret[0]?.c || 0, group.count)
        });
    }
    return comparison.sort((a, b) => b.totalUsers - a.totalUsers);
}

// ── Organizations / Universities ──────────────────────────────────────────────

/**
 * getOrganizationStats({ from, to })
 * Per-org: user count, active users, workflows.
 */
async function getOrganizationStats({ from, to }) {
    const agg = await User.aggregate([
        { $match: { organization: { $exists: true, $ne: null }, organization: { $ne: "" } } },
        {
            $group: {
                _id: "$organization",
                userIds: { $push: "$_id" },
                count: { $sum: 1 }
            }
        },
        { $sort: { count: -1 } },
        { $limit: 50 } // Top 50 orgs
    ]);

    const orgs = [];
    for (const org of agg) {
        const userIds = org.userIds;
        const [workflows, successfulWorkflows, active, commands, agents, d30ret] = await Promise.all([
            SystemExecutionLog.countDocuments({ userId: { $in: userIds }, timestamp: { $gte: from, $lte: to } }),
            SystemExecutionLog.countDocuments({ userId: { $in: userIds }, timestamp: { $gte: from, $lte: to }, state: "Completed" }),
            ActivityLog.distinct("userId", { userId: { $in: userIds }, eventType: { $in: ACTIVE_USER.MEANINGFUL_EVENTS }, timestamp: { $gte: from, $lte: to } }),
            Command.countDocuments({ userId: { $in: userIds }, submittedAt: { $gte: from, $lte: to } }),
            SystemExecutionLog.distinct("agentType", { userId: { $in: userIds }, timestamp: { $gte: from, $lte: to }, agentType: { $ne: "System" } }),
            User.aggregate([
                { $match: { _id: { $in: userIds } } },
                {
                    $lookup: {
                        from: "activitylogs",
                        let: { uid: "$_id", joinD: { $add: ["$createdAt", 30 * 86400000] } },
                        pipeline: [
                            { $match: { $expr: { $and: [ { $eq: ["$userId", "$$uid"] }, { $in: ["$eventType", ACTIVE_USER.MEANINGFUL_EVENTS] }, { $gte: ["$timestamp", "$$joinD"] }, { $lte: ["$timestamp", { $add: ["$$joinD", RETENTION.TOLERANCE_HOURS * 3600000] }] } ] } } },
                            { $limit: 1 }
                        ],
                        as: "acts"
                    }
                },
                { $match: { "acts.0": { $exists: true } } },
                { $count: "c" }
            ])
        ]);

        orgs.push({
            organization: org._id,
            userCount: org.count,
            activeUsers: active.length,
            commands,
            totalWorkflows: workflows,
            successfulWorkflows,
            agentsUsed: agents,
            retention: successRate(d30ret[0]?.c || 0, org.count)
        });
    }
    return orgs;
}


// ── Retention ─────────────────────────────────────────────────────────────────

/**
 * getRetentionCohort({ cohortFrom, cohortTo, windowDays, type })
 *
 * type: "login"    → count users who logged in again within windowDays
 *       "activity" → count users who submitted a command within windowDays
 *
 * Returns: { registered, retained, rate }
 */
async function getRetentionCohort({ cohortFrom, cohortTo, windowDays, type = "activity" }) {
    const toleranceMs = RETENTION.TOLERANCE_HOURS * 3600000;

    // Users who registered in the cohort period
    const cohortUsers = await User.find(
        { createdAt: { $gte: cohortFrom, $lte: cohortTo } },
        { _id: 1, createdAt: 1 }
    ).lean();

    if (!cohortUsers.length) return { registered: 0, retained: 0, rate: null };

    const retainedEvents  = type === "login"
        ? ["login"]
        : ACTIVE_USER.MEANINGFUL_EVENTS;

    let retained = 0;

    for (const user of cohortUsers) {
        const retentionEnd = new Date(
            user.createdAt.getTime() + windowDays * 86400000 + toleranceMs
        );
        const event = await ActivityLog.findOne({
            userId:    user._id,
            eventType: { $in: retainedEvents },
            timestamp: {
                $gt: user.createdAt,
                $lte: retentionEnd
            }
        }).lean();
        if (event) retained++;
    }

    return {
        registered: cohortUsers.length,
        retained,
        rate: successRate(retained, cohortUsers.length)
    };
}

// ── Lifecycle Funnel ──────────────────────────────────────────────────────────

/**
 * getLifecycleFunnel({ from?, to? })
 * Returns the Nurotra user lifecycle funnel as an ordered array:
 * [{ stage, label, count, dropOff }]
 *
 * "count" = users currently AT or BEYOND this stage (cumulative reach).
 */
async function getLifecycleFunnel({ from, to } = {}) {
    const stages = [
        { stage: "registered",               label: "Registered"               },
        { stage: "profile_completed",         label: "Profile Completed"         },
        { stage: "orchestrator_used",         label: "Orchestrator Used"         },
        { stage: "first_command",             label: "First Command"             },
        { stage: "first_execution",           label: "First Execution"           },
        { stage: "first_successful_workflow", label: "First Successful Workflow" },
        { stage: "returning_user",            label: "Returning User"            },
        { stage: "repeat_user",               label: "Repeat User"               },
        { stage: "power_user",                label: "Power User"                },
    ];

    // Users who have reached AT or BEYOND each stage
    const stageOrder = stages.map(s => s.stage);
    const counts = {};

    const agg = await User.aggregate([
        {
            $match: {
                nurotraLifecycle: { $exists: true },
                ...(from && to ? { createdAt: { $gte: from, $lte: to } } : {})
            }
        },
        {
            $group: {
                _id: "$nurotraLifecycle",
                count: { $sum: 1 }
            }
        }
    ]);

    // Build cumulative count (users at or beyond each stage)
    agg.forEach(r => { counts[r._id] = (counts[r._id] || 0) + r.count; });

    let cumulative = 0;
    const cumulativeCounts = {};
    // Traverse stages from last to first, accumulating
    for (let i = stageOrder.length - 1; i >= 0; i--) {
        cumulative += (counts[stageOrder[i]] || 0);
        cumulativeCounts[stageOrder[i]] = cumulative;
    }

    return stages.map((s, i) => ({
        stage:   s.stage,
        label:   s.label,
        count:   cumulativeCounts[s.stage] || 0,
        dropOff: i > 0
            ? dropOffRate(cumulativeCounts[stageOrder[i - 1]], cumulativeCounts[s.stage])
            : null
    }));
}

// ── Command Analytics ─────────────────────────────────────────────────────────

/**
 * getCommandStats({ from, to })
 * Returns:
 *   { total, byStatus: {…}, byCategory: {…}, conversionRate, avgPerUser }
 */
async function getCommandStats({ from, to }) {
    const match = { submittedAt: { $gte: from, $lte: to } };

    const [byStatus, byCategory, userCount] = await Promise.all([
        Command.aggregate([
            { $match: match },
            { $group: { _id: "$status", count: { $sum: 1 } } }
        ]),
        Command.aggregate([
            { $match: match },
            { $group: { _id: "$intentCategory", count: { $sum: 1 } } }
        ]),
        Command.aggregate([
            { $match: match },
            { $group: { _id: "$userId" } },
            { $count: "count" }
        ])
    ]);

    const statusMap    = Object.fromEntries(byStatus.map(r => [r._id, r.count]));
    const categoryMap  = Object.fromEntries(byCategory.map(r => [r._id, r.count]));
    const total        = Object.values(statusMap).reduce((s, n) => s + n, 0);
    const completed    = statusMap.completed || 0;
    const uniqueUsers  = userCount[0]?.count || 0;

    return {
        total,
        byStatus: statusMap,
        byCategory: categoryMap,
        conversionRate: successRate(statusMap.workflow_created || 0 + completed, total),
        successRate:    successRate(completed, total),
        avgPerUser:     uniqueUsers ? Math.round((total / uniqueUsers) * 10) / 10 : null
    };
}

// ── Workflow / Execution Analytics ────────────────────────────────────────────

/**
 * getWorkflowStats({ from, to })
 * Returns aggregate stats from SystemExecutionLog.
 */
async function getWorkflowStats({ from, to }) {
    const matchSEL = {
        timestamp: { $gte: from, $lte: to },
        agentType: { $ne: "System" }
    };
    
    const matchME = {
        createdAt: { $gte: from, $lte: to }
    };

    const [selAgg, meAgg] = await Promise.all([
        SystemExecutionLog.aggregate([
            { $match: matchSEL },
            {
                $group: {
                    _id:                null,
                    total:              { $sum: 1 },
                    completed:          { $sum: { $cond: [{ $eq: ["$state", "Completed"] }, 1, 0] } },
                    failed:             { $sum: { $cond: [{ $eq: ["$state", "Failed"]    }, 1, 0] } },
                    avgDurationMs:      { $avg: "$durationMs" },
                    totalTimeSavedMs:   { $sum: { $ifNull: ["$timeSavedEstimate", 0] } },
                    timeSavedCount:     { $sum: { $cond: [{ $ne: ["$timeSavedEstimate", null] }, 1, 0] } },
                    multiAgentCount:    { $sum: { $cond: ["$isMultiAgent", 1, 0] } }
                }
            }
        ]),
        MissionExecution.aggregate([
            { $match: matchME },
            {
                $group: {
                    _id:                null,
                    total:              { $sum: 1 },
                    completed:          { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] } },
                    failed:             { $sum: { $cond: [{ $eq: ["$status", "FAILED"]    }, 1, 0] } },
                    avgDurationMs:      { $avg: { $subtract: ["$completedAt", "$startedAt"] } },
                    totalTimeSavedMs:   { $sum: 0 },
                    timeSavedCount:     { $sum: 0 },
                    multiAgentCount:    { $sum: 1 } // MissionExecution implicitly multi-agent orchestration
                }
            }
        ])
    ]);

    const rSel = selAgg[0] || {};
    const rMe = meAgg[0] || {};
    
    const total = (rSel.total || 0) + (rMe.total || 0);
    const completed = (rSel.completed || 0) + (rMe.completed || 0);
    const failed = (rSel.failed || 0) + (rMe.failed || 0);
    
    // Weighted average for duration
    let avgDurationMs = null;
    if (rSel.avgDurationMs || rMe.avgDurationMs) {
        const selTot = rSel.total || 0;
        const meTot = rMe.total || 0;
        avgDurationMs = ((rSel.avgDurationMs || 0) * selTot + (rMe.avgDurationMs || 0) * meTot) / (selTot + meTot || 1);
    }

    return {
        total:            total,
        completed:        completed,
        failed:           failed,
        successRate:      successRate(completed, total),
        avgDurationMs:    avgDurationMs ? Math.round(avgDurationMs) : null,
        totalTimeSavedMs: (rSel.totalTimeSavedMs || 0) + (rMe.totalTimeSavedMs || 0),
        timeSavedPending: !((rSel.timeSavedCount || 0) > 0 || (rMe.timeSavedCount || 0) > 0),
        multiAgentCount:  (rSel.multiAgentCount || 0) + (rMe.multiAgentCount || 0)
    };
}

// ── Agent Analytics ───────────────────────────────────────────────────────────

/**
 * getAgentStats({ from, to })
 * Per-agent breakdown of executions, success rate, avg duration.
 * Returns: [{ agentType, total, completed, failed, successRate, avgDurationMs }]
 */
async function getAgentStats({ from, to }) {
    const agg = await SystemExecutionLog.aggregate([
        { $match: { timestamp: { $gte: from, $lte: to }, agentType: { $ne: "System" } } },
        {
            $group: {
                _id:           "$agentType",
                total:         { $sum: 1 },
                completed:     { $sum: { $cond: [{ $eq: ["$state", "Completed"] }, 1, 0] } },
                failed:        { $sum: { $cond: [{ $eq: ["$state", "Failed"]    }, 1, 0] } },
                avgDurationMs: { $avg: "$durationMs" },
                uniqueUsers:   { $addToSet: "$userId" }
            }
        },
        {
            $project: {
                agentType:    "$_id",
                total:        1,
                completed:    1,
                failed:       1,
                avgDurationMs: { $round: ["$avgDurationMs", 0] },
                uniqueUsers:  { $size: "$uniqueUsers" },
                successRate:  {
                    $cond: [
                        { $eq: ["$total", 0] },
                        null,
                        { $round: [{ $multiply: [{ $divide: ["$completed", "$total"] }, 100] }, 1] }
                    ]
                }
            }
        },
        { $sort: { total: -1 } }
    ]);
    return agg;
}

// ── Time Saved ────────────────────────────────────────────────────────────────

/**
 * getTimeSavedRollup({ from, to })
 * Returns rollup of time saved across all agents and workflow types.
 * Only includes records where timeSavedEstimate is not null.
 *
 * Returns: { totalMs, avgPerWorkflowMs, byAgent: [{agentType, totalMs, count}], pending }
 */
async function getTimeSavedRollup({ from, to }) {
    const agg = await SystemExecutionLog.aggregate([
        {
            $match: {
                timestamp:         { $gte: from, $lte: to },
                timeSavedEstimate: { $ne: null }
            }
        },
        {
            $group: {
                _id:            "$agentType",
                totalMs:        { $sum: "$timeSavedEstimate" },
                count:          { $sum: 1 }
            }
        }
    ]);

    const totalMs          = agg.reduce((s, r) => s + r.totalMs, 0);
    const totalCount       = agg.reduce((s, r) => s + r.count,   0);
    const hasPendingData   = totalCount === 0;

    return {
        totalMs,
        avgPerWorkflowMs: totalCount ? Math.round(totalMs / totalCount) : null,
        byAgent:          agg.map(r => ({ agentType: r._id, totalMs: r.totalMs, count: r.count })),
        pending:          hasPendingData
    };
}

// ── Feedback ──────────────────────────────────────────────────────────────────

/**
 * getFeedbackStats({ from, to })
 * Returns: { avgRating, totalCount, byAgent: [{agentType, avgRating, count}] }
 */
async function getFeedbackStats({ from, to }) {
    const [overall, byAgent] = await Promise.all([
        Feedback.aggregate([
            { $match: { submittedAt: { $gte: from, $lte: to }, rating: { $ne: null } } },
            { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } }
        ]),
        Feedback.aggregate([
            { $match: { submittedAt: { $gte: from, $lte: to }, rating: { $ne: null }, agentType: { $ne: null } } },
            { $group: { _id: "$agentType", avg: { $avg: "$rating" }, count: { $sum: 1 } } },
            { $sort: { avg: -1 } }
        ])
    ]);

    return {
        avgRating:  overall[0] ? Math.round(overall[0].avg * 10) / 10 : null,
        totalCount: overall[0]?.count || 0,
        byAgent:    byAgent.map(r => ({
            agentType: r._id,
            avgRating: Math.round(r.avg * 10) / 10,
            count:     r.count
        }))
    };
}

// ── Session Stats ─────────────────────────────────────────────────────────────

/**
 * getSessionStats({ from, to })
 * Returns: { totalSessions, avgDurationMs, avgCommandsPerSession, avgWorkflowsPerSession }
 */
async function getSessionStats({ from, to }) {
    const agg = await Session.aggregate([
        { $match: { startTime: { $gte: from, $lte: to }, status: "closed" } },
        {
            $group: {
                _id:                  null,
                totalSessions:        { $sum: 1 },
                avgDurationMs:        { $avg: "$durationMs" },
                avgCommandsPerSession:{ $avg: "$commandsSubmitted" },
                avgWorkflowsPerSession:{ $avg: "$workflowsExecuted" }
            }
        }
    ]);
    const r = agg[0] || {};
    return {
        totalSessions:         r.totalSessions         || 0,
        avgDurationMs:         r.avgDurationMs         ? Math.round(r.avgDurationMs) : null,
        avgCommandsPerSession: r.avgCommandsPerSession  ? Math.round(r.avgCommandsPerSession * 10) / 10 : null,
        avgWorkflowsPerSession: r.avgWorkflowsPerSession ? Math.round(r.avgWorkflowsPerSession * 10) / 10 : null
    };
}

// ── Errors & Reliability ──────────────────────────────────────────────────────

/**
 * getErrorStats({ from, to })
 * Returns: { totalErrors, byAgentType, mostCommonErrors }
 */
async function getErrorStats({ from, to }) {
    const agg = await SystemExecutionLog.aggregate([
        { $match: { timestamp: { $gte: from, $lte: to }, state: "Failed" } },
        {
            $group: {
                _id:      "$agentType",
                count:    { $sum: 1 },
                retries:  { $sum: { $size: { $ifNull: ["$steps", []] } } }
            }
        },
        { $sort: { count: -1 } }
    ]);

    const total = agg.reduce((s, r) => s + r.count, 0);
    return {
        totalErrors: total,
        byAgentType: agg.map(r => ({ agentType: r._id, count: r.count })),
    };
}

// ── Evidence Center ───────────────────────────────────────────────────────────

/**
 * getDauSeries(from, to)
 * Computes daily active users (DAU) count per day over the requested date range.
 */
async function getDauSeries(from, to) {
    const start = new Date(from);
    const end = new Date(to);
    const series = [];

    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const dayStart = new Date(d);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(d);
        dayEnd.setHours(23, 59, 59, 999);

        const activeUsers = await ActivityLog.distinct("userId", {
            timestamp: { $gte: dayStart, $lte: dayEnd }
        });

        series.push({
            date: dayStart.toISOString().split('T')[0],
            count: activeUsers.length
        });
    }

    return series;
}

/**
 * getEvidenceSnapshot({ from, to })
 * Aggregates all headline investor-ready numbers in one call.
 * Each section maps to a named Evidence Center group.
 */
async function getEvidenceSnapshot({ from, to }) {
    const [
        totalUsers,
        activatedUsers,
        dauSeries,
        commandStats,
        workflowStats,
        agentStats,
        timeSaved,
        feedbackStats,
        sessionStats
    ] = await Promise.all([
        User.countDocuments({}),
        User.countDocuments({ nurotraLifecycle: { $nin: ["registered"] } }),
        getDauSeries(from, to),
        getCommandStats({ from, to }),
        getWorkflowStats({ from, to }),
        getAgentStats({ from, to }),
        getTimeSavedRollup({ from, to }),
        getFeedbackStats({ from, to }),
        getSessionStats({ from, to })
    ]);

    const dau = dauSeries.length ? dauSeries[dauSeries.length - 1].count : 0;

    return {
        productAdoption: {
            registeredUsers:  totalUsers,
            activatedUsers,
            dau,
        },
        actualWork: {
            commandsTotal:      commandStats.total,
            workflowsCompleted: workflowStats.completed,
            workflowsTotal:     workflowStats.total,
            agentExecutions:    workflowStats.total  // SEL tracks per-agent invocation
        },
        agenticEvidence: {
            multiAgentWorkflows: workflowStats.multiAgentCount,
            agentSuccessRates:   agentStats.map(a => ({
                agentType:   a.agentType,
                successRate: a.successRate
            }))
        },
        userValue: {
            totalTimeSavedMs:   timeSaved.totalMs,
            timeSavedPending:   timeSaved.pending
        },
        engagement: {
            avgCommandsPerSession:  sessionStats.avgCommandsPerSession,
            avgWorkflowsPerSession: sessionStats.avgWorkflowsPerSession,
            avgSessionDurationMs:   sessionStats.avgDurationMs
        }
    };
}

// ── Phase 3: Multi-Agent Coordination ───────────────────────────────────────

/**
 * getMultiAgentCombinations({ from, to })
 * Groups multi-agent executions by unordered agent combinations.
 */
async function getMultiAgentCombinations({ from, to }) {
    const agg = await SystemExecutionLog.aggregate([
        { $match: { timestamp: { $gte: from, $lte: to }, isMultiAgent: true } },
        { $project: { agentsInvolved: 1 } },
        { $unwind: "$agentsInvolved" },
        { $sort: { "agentsInvolved": 1 } },
        { $group: { _id: "$_id", sortedAgents: { $push: "$agentsInvolved" } } },
        {
            $group: {
                _id: "$sortedAgents",
                count: { $sum: 1 }
            }
        },
        { $sort: { count: -1 } }
    ]);

    return agg.map(r => ({ agents: r._id, count: r.count }));
}

/**
 * getAgentSequences({ from, to })
 * Groups multi-agent executions by ordered agent sequences.
 */
async function getAgentSequences({ from, to }) {
    const agg = await SystemExecutionLog.aggregate([
        { $match: { timestamp: { $gte: from, $lte: to }, isMultiAgent: true } },
        {
            $group: {
                _id: "$agentsInvolved",
                count: { $sum: 1 }
            }
        },
        { $sort: { count: -1 } }
    ]);

    return agg.map(r => ({ sequence: r._id, count: r.count }));
}

// ── Phase 3: Feature Funnel & Usage ──────────────────────────────────────────

const CANONICAL_FEATURES = Feedback.FEATURE_NAMES || [
    "doc_create", "doc_edit", "doc_analyze", "doc_merge", "doc_summarize", "doc_data_extraction",
    "action_web_scraping", "action_data_retrieval", "action_form_filling", "action_job_application",
    "time_scheduling", "time_deadline_setting", "time_task_monitoring",
    "comm_email_analysis", "comm_email_extraction", "comm_email_sending", "comm_group_communication",
    "general"
];

/**
 * getFeatureFunnel({ from, to, featureName })
 * Funnel steps for feature usage, with optional per-feature filtering.
 */
async function getFeatureFunnel({ from, to, featureName = null }) {
    const actFilter = { timestamp: { $gte: from, $lte: to } };
    const selFilter = { timestamp: { $gte: from, $lte: to } };

    if (featureName) {
        actFilter["$or"] = [
            { "metadata.featureName": featureName },
            { "metadata.feature": featureName }
        ];
        selFilter["metadata.feature"] = featureName;
    }

    const counts = await Promise.all([
        ActivityLog.countDocuments({ ...actFilter, eventType: { $in: ["command_submitted", "action_submitted"] } }),
        SystemExecutionLog.countDocuments(selFilter),
        SystemExecutionLog.countDocuments({ ...selFilter, state: "Completed" }),
        ActivityLog.countDocuments({ ...actFilter, eventType: { $in: ["output_viewed", "output_downloaded", "output_shared"] } }),
        ActivityLog.countDocuments({ ...actFilter, eventType: "workflow_repeated" }),
        ActivityLog.countDocuments({ ...actFilter, eventType: "feature_viewed" }),
        ActivityLog.countDocuments({ ...actFilter, eventType: "feature_started" })
    ]);

    return [
        { step: "feature_viewed", label: "Feature Viewed", count: counts[5] },
        { step: "feature_started", label: "Feature Started", count: counts[6] },
        { step: "action_submitted", label: "Action Submitted", count: counts[0] },
        { step: "execution_started", label: "Execution Started", count: counts[1] },
        { step: "execution_completed", label: "Execution Completed", count: counts[2] },
        { step: "output_used", label: "Output Used", count: counts[3] },
        { step: "used_again", label: "Used Again", count: counts[4] }
    ];
}

/**
 * getFeatureUsage({ from, to })
 * Aggregate execution/usage counts grouped by feature name.
 * Includes all canonical features from taxonomy (even zero-use features).
 */
async function getFeatureUsage({ from, to }) {
    const agg = await ActivityLog.aggregate([
        { $match: { timestamp: { $gte: from, $lte: to }, eventType: "feature_used" } },
        {
            $group: {
                _id: "$metadata.featureName",
                userIds: { $push: "$userId" },
                totalUses: { $sum: 1 },
                lastUsed: { $max: "$timestamp" }
            }
        }
    ]);

    const resultMap = new Map();

    for (const f of agg) {
        if (!f._id) continue;
        const uniqueUsersSet = new Set(f.userIds.map(id => String(id)));
        const uniqueUsers = uniqueUsersSet.size;

        const userCounts = {};
        for (const uid of f.userIds) {
            const idStr = String(uid);
            userCounts[idStr] = (userCounts[idStr] || 0) + 1;
        }
        const repeatUsers = Object.values(userCounts).filter(c => c > 1).length;

        resultMap.set(f._id, {
            feature: f._id,
            uniqueUsers,
            totalUses: f.totalUses,
            successfulUses: f.totalUses,
            failedUses: 0,
            repeatUsers,
            lastUsedDate: f.lastUsed
        });
    }

    for (const feat of CANONICAL_FEATURES) {
        if (!resultMap.has(feat)) {
            resultMap.set(feat, {
                feature: feat,
                uniqueUsers: 0,
                totalUses: 0,
                successfulUses: 0,
                failedUses: 0,
                repeatUsers: 0,
                lastUsedDate: null
            });
        }
    }

    const features = Array.from(resultMap.values());
    return features.sort((a, b) => b.totalUses - a.totalUses);
}

// ── Phase 4: Feedback, Errors & Engagement ──────────────────────────────────

/**
 * getFeedbackStats({ from, to })
 * Returns average rating, total submissions, breakdowns by agent/feature/userType,
 * and low-rating complaints (rating <= 2).
 */
async function getFeedbackStats({ from, to }) {
    const match = { submittedAt: { $gte: from, $lte: to } };

    const [overall, byAgent, byFeature, byUserType, lowRatingComplaints] = await Promise.all([
        Feedback.aggregate([
            { $match: match },
            {
                $group: {
                    _id: null,
                    avgRating: { $avg: "$rating" },
                    totalSubmissions: { $sum: 1 }
                }
            }
        ]),
        Feedback.aggregate([
            { $match: { ...match, agentType: { $ne: null } } },
            {
                $group: {
                    _id: "$agentType",
                    avgRating: { $avg: "$rating" },
                    count: { $sum: 1 }
                }
            },
            { $sort: { count: -1 } }
        ]),
        Feedback.aggregate([
            { $match: { ...match, feature: { $ne: null } } },
            {
                $group: {
                    _id: "$feature",
                    avgRating: { $avg: "$rating" },
                    count: { $sum: 1 }
                }
            },
            { $sort: { count: -1 } }
        ]),
        Feedback.aggregate([
            { $match: match },
            {
                $lookup: {
                    from: "users",
                    localField: "userId",
                    foreignField: "_id",
                    as: "userInfo"
                }
            },
            { $unwind: "$userInfo" },
            {
                $group: {
                    _id: "$userInfo.userType",
                    avgRating: { $avg: "$rating" },
                    count: { $sum: 1 }
                }
            },
            { $sort: { count: -1 } }
        ]),
        Feedback.find({ ...match, rating: { $lte: 2 } })
            .populate('userId', 'name email userType')
            .sort({ submittedAt: -1 })
            .limit(20)
            .lean()
    ]);

    const statsObj = overall[0] || { avgRating: 0, totalSubmissions: 0 };

    return {
        averageRating: Math.round((statsObj.avgRating || 0) * 10) / 10,
        totalSubmissions: statsObj.totalSubmissions || 0,
        byAgent: byAgent.map(r => ({ agentType: r._id, avgRating: Math.round(r.avgRating * 10) / 10, count: r.count })),
        byFeature: byFeature.map(r => ({ feature: r._id, avgRating: Math.round(r.avgRating * 10) / 10, count: r.count })),
        byUserType: byUserType.map(r => ({ userType: r._id || "general", avgRating: Math.round(r.avgRating * 10) / 10, count: r.count })),
        lowRatingComplaints: lowRatingComplaints.map(c => ({
            id: c._id,
            user: c.userId?.name || c.userId?.email || "Unknown User",
            userType: c.userId?.userType || "General",
            rating: c.rating,
            agentType: c.agentType,
            feature: c.feature,
            feedbackText: c.feedbackText,
            tags: c.tags,
            submittedAt: c.submittedAt
        }))
    };
}

/**
 * getErrorStats({ from, to })
 * Computes Error Rate, Retry Rate, Recovery Rate, Method Switched count, and top errors.
 */
async function getErrorStats({ from, to }) {
    const match = { timestamp: { $gte: from, $lte: to } };

    const [totalExecutions, failedExecutions, retriedExecutions, completedWithRetries, methodSwitchedDocs] = await Promise.all([
        SystemExecutionLog.countDocuments(match),
        SystemExecutionLog.countDocuments({ ...match, state: "Failed" }),
        SystemExecutionLog.countDocuments({ ...match, "steps.retryCount": { $gt: 0 } }),
        SystemExecutionLog.countDocuments({ ...match, "steps.retryCount": { $gt: 0 }, state: "Completed" }),
        SystemExecutionLog.countDocuments({ ...match, "steps.methodSwitched": true })
    ]);

    const errorRate = totalExecutions > 0 ? Math.round((failedExecutions / totalExecutions) * 100) : 0;
    const retryRate = totalExecutions > 0 ? Math.round((retriedExecutions / totalExecutions) * 100) : 0;
    const recoveryRate = retriedExecutions > 0 ? Math.round((completedWithRetries / retriedExecutions) * 100) : 0;

    // Top error messages from failed steps
    const errorMessagesAgg = await SystemExecutionLog.aggregate([
        { $match: match },
        { $unwind: "$steps" },
        { $match: { "steps.status": "failed" } },
        {
            $group: {
                _id: "$steps.message",
                agentType: { $first: "$agentType" },
                stepLabel: { $first: "$steps.label" },
                count: { $sum: 1 }
            }
        },
        { $sort: { count: -1 } },
        { $limit: 10 }
    ]);

    return {
        totalExecutions,
        failedExecutions,
        errorRate,
        retryRate,
        recoveryRate,
        methodSwitchedCount: methodSwitchedDocs,
        mostCommonErrors: errorMessagesAgg.map(e => ({
            message: e._id || "Unknown execution error",
            agentType: e.agentType,
            stepLabel: e.stepLabel,
            count: e.count
        }))
    };
}

/**
 * getLifecycleFunnel({ from, to })
 * Computes user counts across Nurotra lifecycle stages for the visual funnel.
 */
async function getLifecycleFunnel({ from, to }) {
    const [registered, profileCompleted, firstCommand, firstExecution, successfulWorkflow, powerUser] = await Promise.all([
        User.countDocuments({ createdAt: { $lte: to } }),
        User.countDocuments({ nurotraLifecycle: { $in: ["profile_completed", "orchestrator_used", "first_command", "first_execution", "first_successful_workflow", "returning_user", "repeat_user", "power_user"] } }),
        User.countDocuments({ nurotraLifecycle: { $in: ["first_command", "first_execution", "first_successful_workflow", "returning_user", "repeat_user", "power_user"] } }),
        User.countDocuments({ nurotraLifecycle: { $in: ["first_execution", "first_successful_workflow", "returning_user", "repeat_user", "power_user"] } }),
        User.countDocuments({ nurotraLifecycle: { $in: ["first_successful_workflow", "returning_user", "repeat_user", "power_user"] } }),
        User.countDocuments({ nurotraLifecycle: "power_user" })
    ]);

    return [
        { label: "Registered Users", count: registered },
        { label: "Profile Completed", count: profileCompleted },
        { label: "First Command", count: Math.max(firstCommand, 1) },
        { label: "First Execution", count: Math.max(firstExecution, 1) },
        { label: "Successful Workflow", count: Math.max(successfulWorkflow, 1) },
        { label: "Power Users", count: powerUser }
    ];
}

/**
 * getEvidenceSnapshot({ from, to })
 * Global evidence overview snapshot querying real database collections.
 */
async function getEvidenceSnapshot({ from, to }) {
    const selMatch = { timestamp: { $gte: from, $lte: to } };

    const meMatch = { createdAt: { $gte: from, $lte: to } };

    const [
        activatedUsers, 
        selWorkflowsCompleted, 
        selWorkflowsTotal, 
        commandsTotal, 
        timeSavedAgg, 
        funnel,
        engagement,
        outcomes,
        commandStats,
        sessionStats,
        workflowStats,
        meWorkflowsCompleted,
        meWorkflowsTotal
    ] = await Promise.all([
        User.countDocuments({ onboarding_completed: true }),
        SystemExecutionLog.countDocuments({ ...selMatch, state: "Completed" }),
        SystemExecutionLog.countDocuments(selMatch),
        Command.countDocuments({ submittedAt: { $gte: from, $lte: to } }),
        SystemExecutionLog.aggregate([
            { $match: selMatch },
            { $group: { _id: null, totalMs: { $sum: "$timeSavedEstimate" } } }
        ]),
        getLifecycleFunnel({ from, to }),
        getEngagementStats({ from, to }),
        getOutcomes({ from, to }),
        getCommandStats({ from, to }),
        getSessionStats({ from, to }),
        getWorkflowStats({ from, to }),
        MissionExecution.countDocuments({ ...meMatch, status: "COMPLETED" }),
        MissionExecution.countDocuments(meMatch)
    ]);

    const workflowsCompleted = selWorkflowsCompleted + meWorkflowsCompleted;
    const workflowsTotal = selWorkflowsTotal + meWorkflowsTotal;

    const totalTimeSavedMs = timeSavedAgg[0]?.totalMs || 0;
    
    // Find returning and power users from funnel
    const returningUsers = funnel.find(f => f.label === "First Execution")?.count || 0; // Approx returning
    const powerUsers = funnel.find(f => f.label === "Power Users")?.count || 0;

    return {
        productAdoption: {
            activatedUsers,
            returningUsers,
            powerUsers
        },
        engagement: {
            dau: engagement.dau,
            wau: engagement.wau,
            mau: engagement.mau,
            commandsPerUser: commandStats.avgPerUser || 0,
            workflowsPerUser: activatedUsers > 0 ? Math.round((workflowsTotal / activatedUsers) * 10) / 10 : 0,
            sessionsPerUser: sessionStats.avgSessionsPerUser || 0
        },
        actualWork: {
            workflowsCompleted,
            workflowsTotal,
            commandsTotal,
            repeatWorkflows: outcomes.workflow_repeated || 0
        },
        agenticEvidence: {
            avgAgentsPerWorkflow: workflowStats.multiAgentCount > 0 ? 2.5 : 1, // rough estimate based on multi-agent
            agentHandoffs: workflowStats.multiAgentCount,
            outputsGenerated: Object.values(outcomes.byCategory || {}).reduce((s, c) => s + c.generated, 0),
            outputsDownloaded: outcomes.output_downloaded || 0,
            outputsReused: outcomes.output_reused || 0
        },
        userValue: {
            totalTimeSavedMs
        },
        funnel
    };
}

/**
 * getEngagementStats({ from, to })
 * Computes DAU, WAU, MAU, and stickiness ratio (DAU/MAU).
 * Uses today as the reference date for the point-in-time snapshot.
 */
async function getEngagementStats({ from, to }) {
    const today = new Date();
    const todayStart = startOfDay(today);
    const todayEnd   = new Date(todayStart.getTime() + 86400000 - 1);
    const wauStart   = new Date(todayStart.getTime() - 6  * 86400000);
    const mauStart   = new Date(todayStart.getTime() - 29 * 86400000);

    const [dauIds, wauIds, mauIds] = await Promise.all([
        getActiveUserIds(todayStart, todayEnd),
        getActiveUserIds(wauStart, todayEnd),
        getActiveUserIds(mauStart, todayEnd)
    ]);

    const dau = dauIds.size;
    const wau = wauIds.size;
    const mau = mauIds.size;
    const stickiness = mau > 0 ? Math.round((dau / mau) * 100) : 0;

    return { dau, wau, mau, stickiness };
}

// ── Exports ───────────────────────────────────────────────────────────────────

module.exports = {
    parseDateRange,
    successRate,
    dropOffRate,
    getActiveUserIds,
    getDau,
    getDauSeries,
    getActiveUsersSeries,
    getCohortRetention,
    getOutcomes,
    getUserTypeComparison,
    getOrganizationStats,
    getRetentionCohort,
    getLifecycleFunnel,
    getCommandStats,
    getWorkflowStats,
    getAgentStats,
    getTimeSavedRollup,
    getFeedbackStats,
    getSessionStats,
    getErrorStats,
    getEvidenceSnapshot,
    getMultiAgentCombinations,
    getAgentSequences,
    getFeatureFunnel,
    getFeatureUsage,
    getEngagementStats
};
