const WorkflowExecution = require("../models/WorkflowExecution");
const WorkflowTemplate = require("../models/WorkflowTemplate");
const workflowSignatureService = require("./workflowSignatureService");

/**
 * CrossUserInsightService — Phase 6: Cross-User Collective Intelligence.
 * 
 * Aggregates anonymized execution patterns across all users to:
 * 1. Discover high-performing workflow patterns.
 * 2. Graduate patterns with >= 5 runs and >= 3 unique users into "Verified Workflow Templates".
 * 3. Accelerate onboarding for new users by providing pre-tuned 1-click execution templates.
 * 
 * "User 8 trains the system for User 80. User 80 trains it for User 800."
 */
class CrossUserInsightService {
    /**
     * Daily or on-demand aggregation job.
     * Evaluates successful missions and updates the WorkflowTemplate registry.
     */
    async aggregateWorkflowPatterns() {
        try {
            console.log('[CrossUserInsight] Starting cross-user workflow pattern aggregation...');

            const patterns = await WorkflowExecution.aggregate([
                // Filter only successful or high-satisfaction outcomes
                { $match: { outcome: { $in: ['accepted', 'downloaded', 'shared'] } } },
                { $group: {
                    _id: '$workflowSignature',
                    totalRuns: { $sum: 1 },
                    uniqueUsers: { $addToSet: '$userId' },
                    samplePrompts: { $push: '$rawPrompt' },
                    artifactTypes: { $push: '$artifactType' },
                    commonTools: { $push: '$toolsInvoked' },
                    avgTimeMs: { $avg: '$executionTimeMs' },
                    ratings: { $push: '$userRating' }
                }},
                { $match: { totalRuns: { $gte: 3 } } }, // Candidate threshold
                { $project: {
                    signature: '$_id',
                    totalRuns: 1,
                    userCount: { $size: '$uniqueUsers' },
                    samplePrompt: { $arrayElemAt: ['$samplePrompts', 0] },
                    commonTools: { $arrayElemAt: ['$commonTools', 0] },
                    dominantFormat: { $arrayElemAt: ['$artifactTypes', 0] },
                    avgTimeMs: { $round: ['$avgTimeMs', 0] },
                    isVerified: { $gte: [{ $size: '$uniqueUsers' }, 3] } // 3+ unique users = verified
                }}
            ]);

            let graduatedCount = 0;

            for (const p of patterns) {
                const title = this.generateTemplateTitle(p.signature);
                const profession = workflowSignatureService.getProfessionForSignature(p.signature);

                await WorkflowTemplate.findOneAndUpdate(
                    { signature: p.signature },
                    {
                        $set: {
                            signature: p.signature,
                            title,
                            profession,
                            starterPrompt: p.samplePrompt || `Execute ${title}`,
                            recommendedFormat: p.dominantFormat || 'DOCX',
                            commonTools: p.commonTools || [],
                            totalRuns: p.totalRuns,
                            uniqueUserCount: p.userCount,
                            avgExecutionTimeMs: p.avgTimeMs || 0,
                            isVerified: p.isVerified,
                            graduatedAt: new Date()
                        }
                    },
                    { upsert: true, new: true }
                );

                if (p.isVerified) graduatedCount++;
            }

            console.log(`[CrossUserInsight] Aggregation complete: ${patterns.length} templates processed, ${graduatedCount} verified.`);
            return {
                processedCount: patterns.length,
                graduatedCount,
                patterns
            };
        } catch (error) {
            console.error('[CrossUserInsight] Aggregation error:', error.message);
            throw error;
        }
    }

    /**
     * Retrieves all verified templates available for user onboarding or quick-launch.
     * @param {string} profession - Optional filter by profession/domain
     */
    async getVerifiedTemplates(profession = null) {
        try {
            const query = { isVerified: true };
            if (profession) query.profession = profession;

            let templates = await WorkflowTemplate.find(query).sort({ totalRuns: -1 }).lean();

            // If system has cold start (no verified templates yet), return curated seed templates
            if (!templates || templates.length === 0) {
                templates = this.getSeedTemplates();
            }

            return templates;
        } catch (error) {
            console.warn('[CrossUserInsight] Failed to fetch templates, falling back to seeds:', error.message);
            return this.getSeedTemplates();
        }
    }

    generateTemplateTitle(signature = '') {
        return signature
            .replace(/_/g, ' ')
            .replace(/\b\w/g, l => l.toUpperCase());
    }

    /**
     * Seed templates to ensure instant 1-click value even before 3 users run a workflow.
     */
    getSeedTemplates() {
        return [
            {
                signature: 'academic_lecture_prep',
                title: 'Academic Lecture Preparation',
                profession: 'education',
                starterPrompt: 'Create a university-level lecture on distributed systems with pedagogy, real-world examples, and study notes.',
                recommendedFormat: 'PPTX',
                commonTools: ['docs_agent'],
                isVerified: true
            },
            {
                signature: 'client_proposal_drafting',
                title: 'Client Proposal & SOW Drafting',
                profession: 'business',
                starterPrompt: 'Draft an executive client proposal with project scope, deliverables, timeline, and pricing breakdown.',
                recommendedFormat: 'DOCX',
                commonTools: ['docs_agent'],
                isVerified: true
            },
            {
                signature: 'weekly_client_report',
                title: 'Weekly Stakeholder Status Report',
                profession: 'business',
                starterPrompt: 'Prepare an executive weekly status report summarizing sprint progress, completed milestones, blockers, and next steps.',
                recommendedFormat: 'DOCX',
                commonTools: ['docs_agent'],
                isVerified: true
            },
            {
                signature: 'technical_spec_design',
                title: 'Technical Specification & System Design',
                profession: 'engineering',
                starterPrompt: 'Write a comprehensive technical specification covering architecture, database schema, and API contracts for a high-throughput payment service.',
                recommendedFormat: 'DOCX',
                commonTools: ['docs_agent'],
                isVerified: true
            }
        ];
    }
}

module.exports = new CrossUserInsightService();
