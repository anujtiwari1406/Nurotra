/**
 * eventLogger.js — Extended for Nurotra analytics (admin dashboard v2)
 *
 * WHAT CHANGED FROM v1:
 *   - logEvent() now calls sessionService.resolveSession() to stamp a
 *     sessionId on every ActivityLog entry.
 *   - logEvent() calls sessionService.advanceLifecycle() for the subset
 *     of events that can trigger a lifecycle transition.
 *   - sessionService.incrementSessionCounter() is called for workflow
 *     and command events to keep Session counters current.
 *   - Legacy brand/influencer lifecycle side-effects (lifecycleStatus,
 *     onboardingProgress) are PRESERVED unchanged so existing code is
 *     unaffected, but clearly commented as LEGACY.
 *
 * ⚠️  LEGACY note: the block that updates lifecycleStatus / onboardingProgress
 *   is kept intact. It writes to the old marketplace fields and should be
 *   removed in a future cleanup sprint once those consumers are removed.
 */

const ActivityLog    = require("../models/ActivityLog");
const User           = require("../models/User");
const sessionService = require("../services/sessionService");

/**
 * logEvent(userId, eventType, metadata?, options?)
 *
 * Creates an ActivityLog entry and handles session + lifecycle side-effects.
 *
 * options:
 *   sessionId   {string}  — pre-resolved sessionId (skips auto-resolution if provided)
 *   workflowId  {string}
 *   commandId   {ObjectId|string}
 *   executionLogId {ObjectId|string}
 *   agentType   {string}
 */
const logEvent = async (userId, eventType, metadata = {}, options = {}) => {
    try {
        const eventTime = new Date();

        // ── 1. Resolve or accept a sessionId ─────────────────────────────────
        let sessionId = options.sessionId || null;

        if (!sessionId) {
            const resolved = await sessionService.resolveSession(userId, eventTime);
            sessionId = resolved.sessionId;
        }

        // ── 2. Write the ActivityLog entry ────────────────────────────────────
        await ActivityLog.create({
            userId,
            eventType,
            sessionId,
            workflowId:    options.workflowId    || metadata.workflowId    || null,
            commandId:     options.commandId     || metadata.commandId     || null,
            executionLogId: options.executionLogId || metadata.executionLogId || null,
            agentType:     options.agentType     || metadata.agentType     || null,
            metadata,
            timestamp: eventTime
        });

        // ── 3. Update lastActivityAt on the User ──────────────────────────────
        const updateFields = { lastActivityAt: eventTime };

        // ── 4. LEGACY: brand/influencer marketplace lifecycle side-effects ────
        // ⚠️  These writes target the OLD lifecycleStatus field and are kept
        // only for backward compatibility. DO NOT extend or build on this block.
        if (eventType === "profile_completed") {
            updateFields["onboardingProgress.profileCompleted"] = true;
            updateFields.lifecycleStatus = "onboarded"; // LEGACY
        } else if (eventType === "brand_viewed") {
            updateFields["onboardingProgress.firstBrandViewed"] = true; // LEGACY
            updateFields.lifecycleStatus = "brand_viewed";              // LEGACY
        } else if (eventType === "message_drafted") {
            updateFields["onboardingProgress.firstMessageDrafted"] = true; // LEGACY
        } else if (eventType === "message_sent") {
            updateFields["onboardingProgress.firstMessageSent"] = true;  // LEGACY
            updateFields.lifecycleStatus = "outreach_sent";              // LEGACY
        } else if (eventType === "message_received") {
            updateFields.lifecycleStatus = "brand_responded";  // LEGACY
        } else if (eventType === "collab_started") {
            updateFields.lifecycleStatus = "collab_in_progress"; // LEGACY
        } else if (eventType === "collab_completed") {
            updateFields.lifecycleStatus = "collab_completed"; // LEGACY
        }

        await User.findByIdAndUpdate(userId, { $set: updateFields });

        // ── 5. Nurotra lifecycle advancement ─────────────────────────────────
        // Map ActivityLog eventTypes to lifecycle trigger names.
        const lifecycleTriggerMap = {
            "profile_completed":         "profile_completed",
            "orchestrator_opened":       "orchestrator_opened",
            "command_submitted":         "command_submitted",
            "workflow_started":          "workflow_started",
            "workflow_completed":        "workflow_completed"
        };

        const trigger = lifecycleTriggerMap[eventType];
        if (trigger) {
            // Non-blocking: lifecycle advancement should not delay the response
            sessionService.advanceLifecycle(userId, trigger).catch(err => {
                console.error("[EventLogger] advanceLifecycle error:", err.message);
            });
        }

        // ── 6. Session counter increments ─────────────────────────────────────
        if (eventType === "command_submitted") {
            sessionService.incrementSessionCounter(sessionId, "commandsSubmitted", {
                agentType:   options.agentType,
                featureName: metadata.featureName
            }).catch(() => {});
        } else if (eventType === "workflow_started") {
            sessionService.incrementSessionCounter(sessionId, "workflowsExecuted", {
                agentType: options.agentType
            }).catch(() => {});
        } else if (eventType === "workflow_completed") {
            sessionService.incrementSessionCounter(sessionId, "workflowsSucceeded", {
                agentType: options.agentType
            }).catch(() => {});
        } else if (eventType === "workflow_failed") {
            sessionService.incrementSessionCounter(sessionId, "workflowsFailed", {
                agentType: options.agentType
            }).catch(() => {});
        }

        return sessionId; // Return resolved sessionId so caller can stamp it on Command etc.

    } catch (error) {
        console.error(`[EventLogger] Failed to log event "${eventType}" for user ${userId}:`, error.message);
        return null;
    }
};

module.exports = { logEvent };
