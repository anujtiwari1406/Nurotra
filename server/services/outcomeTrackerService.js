const WorkflowExecution = require("../models/WorkflowExecution");
const ActivityLog = require("../models/ActivityLog");
const preferenceEngine = require("./preferenceEngine");

/**
 * OutcomeTrackerService — Detects and classifies user reactions to AI deliverables.
 * Implements Layer 2 (Outcome Feedback Loop) of the Nurotra Adaptive Learning Engine.
 * 
 * Reactions Tracked:
 * 1. Downloaded / Exported within 5 minutes → Implicit +1: High satisfaction (Score 95)
 * 2. Re-prompted within 120 seconds → Friction detected: Captures delta (Score 40)
 * 3. Abandoned session (no action within 10 minutes) → Low satisfaction (Score 20)
 * 4. Accepted (default if no friction) → Baseline satisfaction (Score 80)
 */
class OutcomeTrackerService {
    /**
     * Passively checks for user friction when a new prompt arrives in the same chat.
     * If the prompt arrives within 120 seconds of the last mission completion,
     * it detects friction, classifies the issue type, and updates WorkflowExecution.
     * 
     * @param {string|ObjectId} userId 
     * @param {string|ObjectId} chatId 
     * @param {string} newPrompt 
     */
    async trackPotentialRePrompt(userId, chatId, newPrompt) {
        if (!userId || !chatId || !newPrompt) return;

        try {
            const twoMinutesAgo = new Date(Date.now() - 120 * 1000);

            // Find the most recent successful workflow execution in this chat
            const lastExecution = await WorkflowExecution.findOne({
                userId,
                chatId,
                createdAt: { $gte: twoMinutesAgo },
                outcome: { $in: ['accepted', 'downloaded'] }
            }).sort({ createdAt: -1 });

            if (!lastExecution) return;

            // Classify friction type from the re-prompt text
            const frictionType = this.classifyFriction(newPrompt);

            lastExecution.outcome = 'regenerated';
            lastExecution.frictionPoints.push({
                issueType: frictionType,
                userFollowUpPrompt: newPrompt.substring(0, 500),
                detectedAt: new Date()
            });

            if (!lastExecution.timeToFirstReaction) {
                lastExecution.timeToFirstReaction = Date.now() - new Date(lastExecution.createdAt).getTime();
            }

            await lastExecution.save();
            console.log(`[OutcomeTracker] Friction detected on ${lastExecution.workflowSignature}: Type '${frictionType}' (User re-prompted within 120s)`);

            // Non-blocking preference update with the refined score
            preferenceEngine.updatePreferences(userId, lastExecution).catch(e => {
                console.warn('[OutcomeTracker] Background preference update failed:', e.message);
            });
        } catch (error) {
            console.warn('[OutcomeTracker] Re-prompt tracking error (non-fatal):', error.message);
        }
    }

    /**
     * Passively checks if a user downloaded or exported the deliverable.
     * Can be invoked directly by workspace download routes or periodic worker.
     * 
     * @param {string|ObjectId} userId 
     * @param {string|ObjectId} docId 
     */
    async recordDownloadOutcome(userId, docId = null) {
        if (!userId) return;

        try {
            const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

            // Find recent execution for this user
            const recentExecution = await WorkflowExecution.findOne({
                userId,
                createdAt: { $gte: fiveMinutesAgo },
                outcome: 'accepted'
            }).sort({ createdAt: -1 });

            if (recentExecution) {
                recentExecution.outcome = 'downloaded';
                if (!recentExecution.timeToFirstReaction) {
                    recentExecution.timeToFirstReaction = Date.now() - new Date(recentExecution.createdAt).getTime();
                }
                await recentExecution.save();
                console.log(`[OutcomeTracker] Positive feedback detected on ${recentExecution.workflowSignature}: Outcome set to 'downloaded'`);

                preferenceEngine.updatePreferences(userId, recentExecution).catch(e => {
                    console.warn('[OutcomeTracker] Preference update failed:', e.message);
                });
            }
        } catch (error) {
            console.warn('[OutcomeTracker] Record download error (non-fatal):', error.message);
        }
    }

    /**
     * Deterministic rule-based classifier for user friction prompts.
     * Avoids costly LLM round-trips for common user complaints.
     * 
     * @param {string} prompt 
     * @returns {string} issueType ('length' | 'tone' | 'formatting' | 'missing_context' | 'structure')
     */
    classifyFriction(prompt = '') {
        const text = String(prompt).toLowerCase();

        // 1. Length issues (too long / too short)
        if (/\b(too long|shorter|concise|brief|cut down|reduce|pages?|shorten|expand|elaborate|too short|more detail|depth)\b/i.test(text)) {
            return 'length';
        }

        // 2. Tone issues
        if (/\b(tone|sound(s)?|formal|casual|robotic|unprofessional|friendly|harsh|executive|simpler|slang)\b/i.test(text)) {
            return 'tone';
        }

        // 3. Formatting issues
        if (/\b(bullet(s)?|format(ting)?|table(s)?|bold|headers?|pptx?|docx?|excel|slides?|pdf|layout)\b/i.test(text)) {
            return 'formatting';
        }

        // 4. Missing context
        if (/\b(you forgot|missing|didn't include|left out|add the|where is|you didn't)\b/i.test(text)) {
            return 'missing_context';
        }

        // 5. Structure & Flow
        if (/\b(reorder|reorganize|structure|flow|split|combine|section(s)?)\b/i.test(text)) {
            return 'structure';
        }

        return 'formatting'; // Safe default
    }
}

module.exports = new OutcomeTrackerService();
