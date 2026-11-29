const mongoose = require("mongoose");
const NuroMemory = require("../models/NuroMemory");
const WorkflowExecution = require("../models/WorkflowExecution");

/**
 * CadenceDetector — Phase 3 Component #7.
 * Detects recurring temporal patterns in user workflows (e.g., "every Friday at 4pm")
 * and generates proactive scheduled suggestions when confidence threshold is met.
 */
class CadenceDetector {
    /**
     * Checks if the user has an established cadence pattern matching the current time window.
     * @param {string|ObjectId} userId 
     * @param {number} minConfidence - Minimum confidence threshold (default 45%)
     * @returns {Promise<Array>} List of proactive suggestions
     */
    async detectCurrentCadence(userId, minConfidence = 45) {
        if (!userId) return [];

        try {
            const memory = await NuroMemory.findOne({ userId }).lean();
            if (!memory || !memory.cadencePatterns || memory.cadencePatterns.length === 0) {
                return [];
            }

            const now = new Date();
            const currentDayOfWeek = now.getDay(); // 0-6
            const currentHour = now.getHours();
            const currentTimeWindow = currentHour < 12 ? 'morning' : currentHour < 17 ? 'afternoon' : 'evening';

            const deniedSet = new Set(
                (memory.deniedActions || []).map(d => String(d.action || '').toLowerCase())
            );

            // Find matching patterns for current day + timeWindow
            const matchingPatterns = memory.cadencePatterns.filter(p => 
                p.dayOfWeek === currentDayOfWeek && 
                p.timeWindow === currentTimeWindow &&
                (p.confidence || 0) >= minConfidence &&
                !deniedSet.has(String(p.workflowSignature || '').toLowerCase()) &&
                !deniedSet.has(`cadence_${String(p.workflowSignature || '').toLowerCase()}`)
            );

            return matchingPatterns.map(p => ({
                workflowSignature: p.workflowSignature,
                confidence: p.confidence,
                dayOfWeek: p.dayOfWeek,
                timeWindow: p.timeWindow,
                proactivePrompt: `It is your typical ${currentTimeWindow} routine. Would you like to generate your ${this.humanize(p.workflowSignature)}?`
            }));
        } catch (error) {
            console.warn('[CadenceDetector] Failed to detect cadence:', error.message);
            return [];
        }
    }

    humanize(sig = '') {
        return sig
            .replace(/_/g, ' ')
            .replace(/\b\w/g, l => l.toUpperCase());
    }
}

module.exports = new CadenceDetector();
