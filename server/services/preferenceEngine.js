const NuroMemory = require("../models/NuroMemory");

/**
 * PreferenceEngine — Synthesizes learned preferences from mission outcomes.
 * Part of Layer 3 of the Nurotra Adaptive Learning Engine.
 * 
 * Rules:
 * 1. Isolates preferences by workflowSignature (e.g. weekly_report vs technical_spec).
 * 2. Uses weighted moving averages for satisfaction scoring (0.3 weight to recent outcome).
 * 3. Applies statistical threshold (>= 3 consistent runs) before shifting global outputPreferences defaults.
 * 4. Learns cadence patterns (day of week + morning/afternoon/evening time slots).
 */
class PreferenceEngine {
    /**
     * Called after mission completion or outcome update.
     * @param {string|ObjectId} userId 
     * @param {object} workflowExecution - WorkflowExecution document
     */
    async updatePreferences(userId, workflowExecution) {
        if (!userId || !workflowExecution) return;

        try {
            let memory = await NuroMemory.findOne({ userId });
            if (!memory) {
                memory = new NuroMemory({ userId });
            }

            // Ensure schema default containers exist (guard against legacy records)
            if (!memory.workflowAffinities) memory.workflowAffinities = [];
            if (!memory.cadencePatterns) memory.cadencePatterns = [];
            if (!memory.outputPreferences) {
                memory.outputPreferences = {
                    preferredDocFormat: 'DOCX',
                    communicationTone: 'executive_concise',
                    formatting: { includeExecutiveSummary: true, tabularDataPreferred: false, bulletLevelDepth: 2 },
                    learnedFromInteractions: 0
                };
            }

            const signature = workflowExecution.workflowSignature || 'general_task';
            const outcome = workflowExecution.outcome || 'accepted';

            // 1. Calculate outcome score mapping (CTO plan Page 8)
            let score = 80;
            if (outcome === 'downloaded' || outcome === 'shared') score = 95;
            else if (outcome === 'accepted') score = 80;
            else if (outcome === 'regenerated' || outcome === 'edited') score = 40;
            else if (outcome === 'rejected' || outcome === 'abandoned') score = 20;

            // 2. Update Workflow Affinity (Scoped to signature)
            const existingAffinity = memory.workflowAffinities.find(w => w.signature === signature);
            if (existingAffinity) {
                existingAffinity.runCount += 1;
                existingAffinity.lastExecuted = new Date();
                if (workflowExecution.executionTimeMs) {
                    existingAffinity.avgExecutionTimeMs = Math.round(
                        (existingAffinity.avgExecutionTimeMs || 0) * 0.7 + (workflowExecution.executionTimeMs * 0.3)
                    );
                }
                const weight = 0.3;
                existingAffinity.avgSatisfactionScore = Math.round(
                    (existingAffinity.avgSatisfactionScore || 80) * (1 - weight) + (score * weight)
                );
                if (workflowExecution.artifactType && workflowExecution.artifactType !== 'NONE') {
                    existingAffinity.preferredOutputFormat = workflowExecution.artifactType;
                }
            } else {
                memory.workflowAffinities.push({
                    signature,
                    runCount: 1,
                    lastExecuted: new Date(),
                    avgSatisfactionScore: score,
                    avgExecutionTimeMs: workflowExecution.executionTimeMs || 0,
                    preferredOutputFormat: workflowExecution.artifactType && workflowExecution.artifactType !== 'NONE' ? workflowExecution.artifactType : 'DOCX'
                });
            }

            // 3. Update Format Preferences (Statistical Threshold >= 3)
            const formatCounts = {};
            memory.workflowAffinities.forEach(w => {
                if (w.preferredOutputFormat && w.preferredOutputFormat !== 'NONE') {
                    formatCounts[w.preferredOutputFormat] = (formatCounts[w.preferredOutputFormat] || 0) + (w.runCount || 1);
                }
            });

            const sortedFormats = Object.entries(formatCounts).sort((a, b) => b[1] - a[1]);
            if (sortedFormats.length > 0 && sortedFormats[0][1] >= 3) {
                const dominantFormat = sortedFormats[0][0];
                if (['DOCX', 'PPTX', 'XLSX', 'MD', 'EMAIL'].includes(dominantFormat)) {
                    memory.outputPreferences.preferredDocFormat = dominantFormat;
                }
            }

            // 4. Update Cadence Patterns
            const now = new Date();
            const dayOfWeek = now.getDay();
            const hour = now.getHours();
            const timeWindow = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';

            const existingCadence = memory.cadencePatterns.find(
                c => c.workflowSignature === signature && c.dayOfWeek === dayOfWeek && c.timeWindow === timeWindow
            );

            if (existingCadence) {
                existingCadence.confidence = Math.min(100, (existingCadence.confidence || 0) + 15);
            } else {
                memory.cadencePatterns.push({
                    workflowSignature: signature,
                    dayOfWeek,
                    timeWindow,
                    confidence: 15
                });
            }

            memory.outputPreferences.learnedFromInteractions = (memory.outputPreferences.learnedFromInteractions || 0) + 1;

            // 5. Heuristic Output Learning from frictionPoints (length, tone, formatting)
            if (Array.isArray(workflowExecution.frictionPoints) && workflowExecution.frictionPoints.length > 0) {
                this.applyFrictionToOutputPreferences(memory, workflowExecution.frictionPoints);
            }

            await memory.save();
            console.log(`[PreferenceEngine] Updated cognitive preferences for user ${userId} on ${signature} (Score: ${score})`);
        } catch (error) {
            console.error('[PreferenceEngine] Error updating preferences:', error.message);
        }
    }

    /**
     * Deterministically adjusts outputPreferences based on detected friction signals
     * without requiring an expensive LLM call.
     */
    applyFrictionToOutputPreferences(memory, frictionPoints = []) {
        const latest = frictionPoints[frictionPoints.length - 1];
        if (!latest) return;

        const text = String(latest.userFollowUpPrompt || '').toLowerCase();
        const fmt = memory.outputPreferences.formatting || {};

        if (latest.issueType === 'length') {
            if (/\b(too long|shorter|concise|brief|cut down|reduce|shorten)\b/i.test(text)) {
                memory.outputPreferences.communicationTone = 'executive_concise';
                fmt.bulletLevelDepth = Math.max(1, Math.min(2, fmt.bulletLevelDepth || 2));
            } else if (/\b(expand|elaborate|too short|more detail|depth)\b/i.test(text)) {
                memory.outputPreferences.communicationTone = 'detailed';
            }
        } else if (latest.issueType === 'tone') {
            if (/\b(academic|professor|lecture)\b/i.test(text)) memory.outputPreferences.communicationTone = 'academic';
            else if (/\b(casual|friendly|informal)\b/i.test(text)) memory.outputPreferences.communicationTone = 'casual';
            else if (/\b(technical|engineering)\b/i.test(text)) memory.outputPreferences.communicationTone = 'technical';
            else if (/\b(detailed|comprehensive)\b/i.test(text)) memory.outputPreferences.communicationTone = 'detailed';
            else if (/\b(executive|formal|concise)\b/i.test(text)) memory.outputPreferences.communicationTone = 'executive_concise';
        } else if (latest.issueType === 'formatting') {
            if (/\b(table|tabular|columns?|spreadsheet)\b/i.test(text)) {
                fmt.tabularDataPreferred = true;
            }
            if (/\b(executive summary|summary)\b/i.test(text)) {
                fmt.includeExecutiveSummary = true;
            }
        }

        memory.outputPreferences.formatting = fmt;
    }

    /**
     * Coordination Learning: Updates preferredHITLSequence (when to ask vs. act autonomously).
     * Signals: 'explicit_auto_send' | 'explicit_draft_only' | 'explicit_approve_then_send'
     *          | 'confirmed_draft_without_edit' | 'edited_or_rejected_draft'
     */
    async updateCoordinationPreference(userId, signal) {
        if (!userId || !signal) return;
        try {
            let memory = await NuroMemory.findOne({ userId });
            if (!memory) memory = new NuroMemory({ userId });
            if (!memory.outputBehavior) {
                memory.outputBehavior = {
                    preferredResultPosition: 'inline',
                    preferredHITLSequence: 'approve_then_send',
                    hitlAutoConfirmCount: 0,
                    hitlDraftCount: 0
                };
            }

            const ob = memory.outputBehavior;
            if (signal === 'explicit_auto_send') {
                ob.preferredHITLSequence = 'auto_send';
            } else if (signal === 'explicit_draft_only') {
                ob.preferredHITLSequence = 'draft_only';
            } else if (signal === 'explicit_approve_then_send') {
                ob.preferredHITLSequence = 'approve_then_send';
            } else if (signal === 'confirmed_draft_without_edit') {
                ob.hitlAutoConfirmCount = (ob.hitlAutoConfirmCount || 0) + 1;
                if (ob.hitlAutoConfirmCount >= 3 && ob.preferredHITLSequence === 'approve_then_send') {
                    ob.preferredHITLSequence = 'auto_send';
                }
            } else if (signal === 'edited_or_rejected_draft') {
                ob.hitlDraftCount = (ob.hitlDraftCount || 0) + 1;
                if (ob.hitlDraftCount >= 2 && ob.preferredHITLSequence === 'auto_send') {
                    ob.preferredHITLSequence = 'approve_then_send';
                }
            }

            await memory.save();
            console.log(`[PreferenceEngine] Coordination preference (${signal}) → ${ob.preferredHITLSequence}`);
        } catch (err) {
            console.warn('[PreferenceEngine] Coordination update warning:', err.message);
        }
    }

    /**
     * Denial Learning: Persists an explicitly rejected/denied action to NuroMemory.deniedActions.
     */
    async recordDeniedAction(userId, action, context = 'user_feedback', reason = 'User dismissed or rejected action') {
        if (!userId || !action || !String(action).trim()) return null;
        try {
            const cleanAction = String(action).trim();
            let memory = await NuroMemory.findOne({ userId });
            if (!memory) memory = new NuroMemory({ userId });
            if (!memory.deniedActions) memory.deniedActions = [];

            const exists = memory.deniedActions.some(d => d.action.toLowerCase() === cleanAction.toLowerCase());
            if (!exists) {
                memory.deniedActions.push({
                    action: cleanAction,
                    context,
                    reason,
                    deniedAt: new Date()
                });
                await memory.save();
                console.log(`[PreferenceEngine] Recorded denied action "${cleanAction}" for user ${userId}`);
            }
            return memory.deniedActions;
        } catch (err) {
            console.warn('[PreferenceEngine] recordDeniedAction warning:', err.message);
            return null;
        }
    }
}

module.exports = new PreferenceEngine();
