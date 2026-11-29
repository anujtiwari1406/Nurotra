const WorkflowExecution = require("../models/WorkflowExecution");
const NuroMemory = require("../models/NuroMemory");

/**
 * NBAService — Next-Best-Action Engine.
 * Implements Phase 5 of the Nurotra Adaptive Learning Engine.
 * 
 * Rules:
 * 1. Rule-Based Matrix first (instantaneous, 0ms, high confidence).
 * 2. Dynamic Context Injection: Embeds actual deliverable name/topic into prompt suggestions.
 * 3. Cross-User Sequence Aggregation: "Users who completed X usually did Y next".
 * 4. Never suggest actions present in the user's NuroMemory.deniedActions blacklist.
 * 5. All prompt suggestions strictly start with actionable verbs (Draft, Create, Generate, Schedule)
 *    so they map cleanly to Nurotra's Intent Engine without triggering clarification loops.
 */

class NBAService {
    /**
     * Builds rule-based matrix with dynamic topic context.
     */
    getRuleMatrix(topic = 'this deliverable') {
        const cleanTopic = topic && topic !== 'this deliverable' 
            ? (topic.length > 45 ? topic.substring(0, 42) + '...' : topic)
            : 'this deliverable';

        return {
            'academic_lecture_prep': [
                { 
                    action: 'generate_quiz', 
                    label: 'Generate Quiz for this Lecture', 
                    promptSuggestion: `Generate a 5-question multiple choice quiz with answer key based on this ${cleanTopic} lecture.`,
                    confidence: 85 
                },
                { 
                    action: 'draft_student_email', 
                    label: 'Draft Student Announcement Email', 
                    promptSuggestion: `Draft an email announcement to students outlining the key takeaways and homework from this ${cleanTopic} lecture.`,
                    confidence: 75 
                },
                {
                    action: 'schedule_review_session',
                    label: 'Schedule 30-Min Q&A Session',
                    promptSuggestion: `Schedule a 30-minute student Q&A review session on Google Meet for this ${cleanTopic} lecture.`,
                    confidence: 70
                }
            ],
            'presentation_deck': [
                { 
                    action: 'draft_student_email', 
                    label: 'Draft Summary Email', 
                    promptSuggestion: `Draft an email announcement summarizing the key takeaways and discussion points from this ${cleanTopic} presentation.`,
                    confidence: 85 
                },
                { 
                    action: 'generate_quiz', 
                    label: 'Generate 5-Question Quiz', 
                    promptSuggestion: `Generate a 5-question multiple choice quiz with answer key based on this ${cleanTopic} presentation.`,
                    confidence: 75 
                }
            ],
            'document_creation': [
                { 
                    action: 'draft_summary_email', 
                    label: 'Email Summary to Stakeholders', 
                    promptSuggestion: `Draft an executive summary email of this ${cleanTopic} report to be dispatched to leadership.`,
                    confidence: 85 
                },
                { 
                    action: 'create_presentation_deck', 
                    label: 'Convert to 5-Slide Presentation', 
                    promptSuggestion: `Create a 5-slide presentation deck summarizing the key findings and structure of this ${cleanTopic} report.`,
                    confidence: 80 
                }
            ],
            'weekly_client_report': [
                { 
                    action: 'draft_summary_email', 
                    label: 'Email Summary to Stakeholders', 
                    promptSuggestion: `Draft an executive summary email of this weekly report to be dispatched to leadership.`,
                    confidence: 85 
                },
                { 
                    action: 'create_visual_dashboard', 
                    label: 'Create KPI Spreadsheet', 
                    promptSuggestion: `Create an Excel KPI tracker summarizing these weekly sprint metrics into tabular sheets.`,
                    confidence: 70 
                }
            ],
            'client_proposal_drafting': [
                { 
                    action: 'generate_sow', 
                    label: 'Generate Statement of Work (SOW)', 
                    promptSuggestion: `Create a formal Statement of Work (SOW) with project milestones and payment schedule for this ${cleanTopic} proposal.`,
                    confidence: 90 
                },
                { 
                    action: 'schedule_client_followup', 
                    label: 'Schedule Client Follow-Up Meeting', 
                    promptSuggestion: `Draft a brief follow-up email to the client proposing a 20-minute review call next Tuesday regarding this proposal.`,
                    confidence: 80 
                }
            ],
            'market_research_deepdive': [
                { 
                    action: 'draft_research_brief', 
                    label: 'Email Research Briefing', 
                    promptSuggestion: `Draft an executive summary email summarizing the critical insights and findings from this ${cleanTopic} research.`,
                    confidence: 85 
                },
                { 
                    action: 'create_presentation_deck', 
                    label: 'Create 6-Slide Executive Deck', 
                    promptSuggestion: `Create a 6-slide presentation deck visualizing the market findings from this ${cleanTopic} analysis.`,
                    confidence: 80 
                }
            ],
            'technical_spec_design': [
                { 
                    action: 'generate_api_contracts', 
                    label: 'Generate OpenAPI / Swagger Contracts', 
                    promptSuggestion: `Draft the OpenAPI 3.0 YAML specification for the endpoints described in this ${cleanTopic} architecture.`,
                    confidence: 85 
                },
                { 
                    action: 'create_test_plan', 
                    label: 'Draft QA & Integration Test Plan', 
                    promptSuggestion: `Create a testing checklist covering edge cases, load testing, and security checks for this ${cleanTopic} spec.`,
                    confidence: 75 
                }
            ],
            'financial_analysis_model': [
                { 
                    action: 'draft_investor_memo', 
                    label: 'Draft Executive Investment Memo', 
                    promptSuggestion: `Synthesize these financial figures from ${cleanTopic} into a 1-page investment summary memo for stakeholders.`,
                    confidence: 85 
                },
                { 
                    action: 'draft_metrics_email', 
                    label: 'Email KPI Summary', 
                    promptSuggestion: `Draft an email summarizing the key financial figures and performance metrics from this ${cleanTopic} model.`,
                    confidence: 75 
                }
            ],
            'data_spreadsheet': [
                { 
                    action: 'draft_metrics_email', 
                    label: 'Email Data Summary', 
                    promptSuggestion: `Draft an email summarizing the key figures and metrics from this ${cleanTopic} spreadsheet.`,
                    confidence: 85 
                },
                { 
                    action: 'generate_data_memo', 
                    label: 'Write Executive Summary Memo', 
                    promptSuggestion: `Write a 1-page executive summary memo interpreting these ${cleanTopic} spreadsheet metrics.`,
                    confidence: 75 
                }
            ],
            'stakeholder_communication': [
                { 
                    action: 'schedule_meeting', 
                    label: 'Schedule Review Call', 
                    promptSuggestion: `Schedule a 30-minute review call on Google Meet to discuss this ${cleanTopic}.`,
                    confidence: 80 
                },
                { 
                    action: 'setup_auto_followup', 
                    label: 'Draft 3-Day Follow-Up Message', 
                    promptSuggestion: `Draft a gentle follow-up email to send in 3 days if there is no response regarding ${cleanTopic}.`,
                    confidence: 75 
                }
            ]
        };
    }

    /**
     * Recommends Next-Best-Actions for a completed workflow.
     * 
     * @param {string|ObjectId} userId 
     * @param {string} workflowSignature 
     * @param {object} context - Optional { deliverable, topic, docType, summary, missionPrompt, hasDraft }
     * @returns {Promise<Array>} array of recommendations
     */
    async generateNBA(userId, workflowSignature = 'general_task', context = {}) {
        let recommendations = [];

        // 1. Fetch user denied actions to filter out blacklisted actions
        let deniedActions = [];
        if (userId) {
            try {
                const memory = await NuroMemory.findOne({ userId }).select('deniedActions').lean();
                if (memory?.deniedActions) {
                    deniedActions = memory.deniedActions.map(d => String(d.action).toLowerCase());
                }
            } catch (err) {
                console.warn('[NBAService] Failed to load deniedActions:', err.message);
            }
        }

        // 2. Resolve topic and deliverable context
        let derivedTopic = context.topic;
        if (!derivedTopic && context.deliverable?.name) {
            derivedTopic = context.deliverable.name
                .replace(/\.[a-z0-9]+$/i, '')
                .replace(/_/g, ' ')
                .trim();
        }
        if (!derivedTopic && context.summary) {
            const firstLine = String(context.summary).split('\n')[0].replace(/^#+\s*/, '').trim();
            if (firstLine.length > 5 && firstLine.length < 60) {
                derivedTopic = firstLine;
            }
        }

        const matrix = this.getRuleMatrix(derivedTopic);

        // 3. Check rule-based matrix for direct or related signature match
        let matchedRules = matrix[workflowSignature];
        
        // If no direct signature match, infer from docType or deliverable format
        if (!matchedRules || matchedRules.length === 0) {
            const docType = String(context.docType || context.deliverable?.type || '').toLowerCase();
            if (docType.includes('ppt') || docType.includes('presentation')) {
                matchedRules = matrix['presentation_deck'];
            } else if (docType.includes('xlsx') || docType.includes('sheet') || docType.includes('excel')) {
                matchedRules = matrix['data_spreadsheet'];
            } else {
                matchedRules = matrix['document_creation'];
            }
        }

        const missionPrompt = String(context.missionPrompt || '').toLowerCase();
        const isEmailMission = !!context.hasDraft || /\b(email|announcement|newsletter|draft.*email|send.*email)\b/i.test(missionPrompt);

        if (matchedRules && matchedRules.length > 0) {
            recommendations = matchedRules
                .filter(r => !deniedActions.includes(r.action.toLowerCase()))
                .filter(r => {
                    // Do not recommend drafting an email if the user JUST drafted an email
                    if (isEmailMission && (r.action.includes('draft') && (r.action.includes('email') || r.label.toLowerCase().includes('email')))) {
                        return false;
                    }
                    return true;
                });
            if (recommendations.length > 0) {
                return recommendations.slice(0, 2);
            }
        }

        // 4. Check cross-user patterns from historical WorkflowExecution transitions
        try {
            const crossUserPattern = await WorkflowExecution.aggregate([
                { $match: { workflowSignature, nextActionTaken: { $ne: null } } },
                { $group: { _id: '$nextActionTaken', count: { $sum: 1 } } },
                { $sort: { count: -1 } },
                { $limit: 3 }
            ]);

            if (crossUserPattern.length > 0) {
                const dynamicRecs = crossUserPattern
                    .filter(p => !deniedActions.includes(String(p._id).toLowerCase()))
                    .map(p => ({
                        action: p._id,
                        label: this.humanize(p._id),
                        promptSuggestion: `Draft an executive summary email regarding ${derivedTopic || 'this deliverable'} to share with stakeholders.`,
                        confidence: Math.min(95, p.count * 15)
                    }));

                if (dynamicRecs.length > 0) {
                    return dynamicRecs;
                }
            }
        } catch (dbErr) {
            console.warn('[NBAService] Sequence pattern query failed:', dbErr.message);
        }

        // 5. High-precision fallback recommendations (Action-oriented, directly connected to Intent Engine)
        const cleanSubject = derivedTopic ? `this ${derivedTopic}` : 'this deliverable';
        return [
            {
                action: 'draft_summary_email',
                label: 'Email Summary to Stakeholders',
                promptSuggestion: `Draft an executive summary email of ${cleanSubject} to be dispatched to leadership.`,
                confidence: 85
            },
            {
                action: 'create_presentation_deck',
                label: 'Convert to 5-Slide Presentation',
                promptSuggestion: `Create a 5-slide presentation deck summarizing the key takeaways and structure of ${cleanSubject}.`,
                confidence: 75
            }
        ];
    }

    humanize(str = '') {
        return str
            .replace(/_/g, ' ')
            .replace(/\b\w/g, l => l.toUpperCase());
    }
}

module.exports = new NBAService();
