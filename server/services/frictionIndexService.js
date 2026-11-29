const WorkflowExecution = require("../models/WorkflowExecution");

/**
 * FrictionIndexService — Developer Health & Failure Monitoring Service.
 * Implements automated friction aggregation, tool failure tracking,
 * and anomaly alerts for developers.
 * 
 * Part of Phase 2 of the Nurotra Adaptive Learning Engine.
 */
class FrictionIndexService {
    /**
     * Aggregates tool failure and friction rates over a specified lookback period (default 24h).
     * Returns ranked list of failing tools and high-friction workflow signatures.
     * 
     * @param {number} lookbackHours 
     * @returns {object} { toolReliability, workflowFriction, summary }
     */
    async getHealthReport(lookbackHours = 24) {
        try {
            const lookbackDate = new Date(Date.now() - (lookbackHours * 60 * 60 * 1000));

            // 1. Tool Reliability Matrix
            const toolStats = await WorkflowExecution.aggregate([
                { $match: { createdAt: { $gte: lookbackDate } } },
                { $unwind: "$toolsInvoked" },
                { $group: {
                    _id: "$toolsInvoked",
                    totalRuns: { $sum: 1 },
                    failedRuns: {
                        $sum: { $cond: [{ $in: ["$outcome", ["rejected", "abandoned"]] }, 1, 0] }
                    },
                    avgExecutionTimeMs: { $avg: "$executionTimeMs" }
                }},
                { $project: {
                    tool: "$_id",
                    totalRuns: 1,
                    failedRuns: 1,
                    failureRatePct: {
                        $round: [{ $multiply: [{ $divide: ["$failedRuns", { $max: ["$totalRuns", 1] }] }, 100] }, 1]
                    },
                    avgExecutionTimeMs: { $round: ["$avgExecutionTimeMs", 0] }
                }},
                { $sort: { failureRatePct: -1, totalRuns: -1 } }
            ]);

            // 2. High-Friction Workflow Signatures
            const workflowStats = await WorkflowExecution.aggregate([
                { $match: { createdAt: { $gte: lookbackDate } } },
                { $group: {
                    _id: "$workflowSignature",
                    totalMissions: { $sum: 1 },
                    rePromptCount: {
                        $sum: { $cond: [{ $eq: ["$outcome", "regenerated"] }, 1, 0] }
                    },
                    downloadCount: {
                        $sum: { $cond: [{ $eq: ["$outcome", "downloaded"] }, 1, 0] }
                    },
                    abandonedCount: {
                        $sum: { $cond: [{ $eq: ["$outcome", "abandoned"] }, 1, 0] }
                    }
                }},
                { $project: {
                    workflowSignature: "$_id",
                    totalMissions: 1,
                    rePromptRatePct: {
                        $round: [{ $multiply: [{ $divide: ["$rePromptCount", { $max: ["$totalMissions", 1] }] }, 100] }, 1]
                    },
                    downloadRatePct: {
                        $round: [{ $multiply: [{ $divide: ["$downloadCount", { $max: ["$totalMissions", 1] }] }, 100] }, 1]
                    }
                }},
                { $sort: { rePromptRatePct: -1 } }
            ]);

            // 3. Top Friction Root Causes (formatting, tone, length, etc.)
            const frictionBreakdown = await WorkflowExecution.aggregate([
                { $match: { createdAt: { $gte: lookbackDate } } },
                { $unwind: "$frictionPoints" },
                { $group: {
                    _id: "$frictionPoints.issueType",
                    count: { $sum: 1 }
                }},
                { $sort: { count: -1 } }
            ]);

            return {
                lookbackHours,
                timestamp: new Date(),
                toolReliability: toolStats,
                workflowFriction: workflowStats,
                frictionBreakdown: frictionBreakdown.map(f => ({ issueType: f._id, count: f.count }))
            };
        } catch (error) {
            console.error('[FrictionIndexService] Failed to generate health report:', error.message);
            return { error: error.message };
        }
    }
}

module.exports = new FrictionIndexService();
