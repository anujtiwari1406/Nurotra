/**
 * WorkflowSignatureService
 * 
 * Classifies raw prompts, intents, and task requests into canonical workflow signatures
 * (e.g., 'weekly_client_report', 'academic_lecture_prep', 'client_proposal_drafting').
 * 
 * Performance & Architecture Strategy:
 * 1. Tier 1: Zero-latency deterministic heuristics (<2ms) using high-precision regex/keyword patterns.
 * 2. Tier 2: Intent mapping (from intentAnalyzer payload if already parsed).
 * 3. Tier 3: Resilient fallback (safe default without blocking execution).
 */

const SIGNATURE_PATTERNS = [
    // Weekly / Progress Reports
    {
        signature: 'weekly_client_report',
        regex: /\b(weekly|status|sprint|standup|monthly|progress)\s+(report|update|summary|review)\b/i,
        profession: 'business'
    },
    // Proposals & Pitches
    {
        signature: 'client_proposal_drafting',
        regex: /\b(proposal|pitch|pitch\s*deck|sow|statement\s+of\s+work|bid|rfp|quotation)\b/i,
        profession: 'business'
    },
    // Academic & Education
    {
        signature: 'academic_lecture_prep',
        regex: /\b(lecture|syllabus|course|curriculum|exam|quiz|lesson\s*plan|pedagogy|classroom|student|assignment)\b/i,
        profession: 'education'
    },
    // Technical Architecture & Code
    {
        signature: 'technical_spec_design',
        regex: /\b(architecture|api\s*spec|system\s*design|database\s*schema|technical\s*doc|tech\s*spec|backend|microservice)\b/i,
        profession: 'engineering'
    },
    // Financial & Analytics
    {
        signature: 'financial_analysis_model',
        regex: /\b(financial|revenue|arr|mrr|p&l|balance\s*sheet|cash\s*flow|budget|forecast|projections|valuation)\b/i,
        profession: 'finance'
    },
    // Email & Communications
    {
        signature: 'stakeholder_communication',
        regex: /\b(email\s*blast|draft\s*email|send\s*email|newsletter|announcement|follow[\s-]*up\s*email|memo)\b/i,
        profession: 'business'
    },
    // Web Research & Market Intelligence
    {
        signature: 'market_research_deepdive',
        regex: /\b(competitor|market\s*research|industry\s*trends|landscape|benchmark|deep\s*dive)\b/i,
        profession: 'research'
    }
];

class WorkflowSignatureService {
    /**
     * Classifies a prompt into a canonical workflow signature.
     * Guaranteed non-blocking and synchronous/instantaneous.
     * 
     * @param {string} prompt - Raw prompt string from the user
     * @param {object} intentData - Optional parsed intent data from intentAnalyzer
     * @returns {string} canonical workflow signature
     */
    classify(prompt = '', intentData = null) {
        const text = String(prompt || '').trim();
        if (!text) return 'general_task';

        // Check deterministic regex patterns first
        for (const rule of SIGNATURE_PATTERNS) {
            if (rule.regex.test(text)) {
                return rule.signature;
            }
        }

        // Check intentData metadata if available
        if (intentData) {
            const topic = String(intentData.topic || '').toLowerCase();
            const intentStr = String(intentData.intent || intentData.action || '').toLowerCase();
            const combo = `${topic} ${intentStr}`;

            for (const rule of SIGNATURE_PATTERNS) {
                if (rule.regex.test(combo)) {
                    return rule.signature;
                }
            }

            if (intentData.is_conversational) return 'conversational_query';
            if (intentData.output_format === 'ppt' || intentData.output_format === 'presentation') return 'presentation_deck';
            if (intentData.output_format === 'excel' || intentData.output_format === 'xlsx') return 'data_spreadsheet';
            if (intentData.output_format === 'document' || intentData.output_format === 'docx') return 'document_creation';
        }

        return 'general_task';
    }

    /**
     * Resolves the primary profession/domain associated with a signature.
     * @param {string} signature 
     * @returns {string} profession
     */
    getProfessionForSignature(signature) {
        const found = SIGNATURE_PATTERNS.find(s => s.signature === signature);
        return found ? found.profession : 'general';
    }
}

module.exports = new WorkflowSignatureService();
