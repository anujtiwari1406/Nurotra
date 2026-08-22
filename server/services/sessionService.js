/**
 * sessionService.js
 *
 * Manages dynamic session derivation using the 30-minute inactivity gap rule.
 *
 * HOW IT WORKS:
 *   Every time an activity event is logged, call `resolveSession(userId)`.
 *   This service:
 *     1. Finds the most recent open Session for the user.
 *     2. If the gap since the session's last activity > 30 min → closes it,
 *        opens a new one, returns the new sessionId.
 *     3. If no gap or no prior session → opens a new session (or extends
 *        the existing one), returns the current sessionId.
 *
 *   The returned sessionId must be stamped on the ActivityLog and Command
 *   records by the calling code.
 *
 * LIFECYCLE TRANSITIONS:
 *   This service also evaluates and advances the user's nurotraLifecycle
 *   field whenever a relevant event occurs, keeping it in sync automatically.
 *
 * ⚠️  This service is the single place session logic lives. Do not replicate
 *   session-gap logic elsewhere.
 */

const { v4: uuidv4 } = require("uuid");
const Session        = require("../models/Session");
const ActivityLog    = require("../models/ActivityLog");
const User           = require("../models/User");
const SystemExecutionLog = require("../models/SystemExecutionLog");
const { SESSION, LIFECYCLE } = require("../config/metricsConfig");

// ── Internal helpers ──────────────────────────────────────────────────────────

/**
 * Open a brand-new Session document for userId.
 * Returns the new Session.
 */
async function openSession(userId, startTime = new Date()) {
    const session = await Session.create({
        sessionId: uuidv4(),
        userId,
        startTime,
        status: "open"
    });
    return session;
}

/**
 * Close an open Session: set endTime, durationMs, status.
 * Returns the updated Session.
 */
async function closeSession(session, endTime = new Date()) {
    session.endTime   = endTime;
    session.durationMs = endTime - session.startTime;
    session.status    = "closed";
    await session.save();
    return session;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * resolveSession(userId, eventTime?)
 *
 * Call before creating an ActivityLog entry.
 * Returns { sessionId: string, isNew: boolean }
 *
 * Guarantees that:
 *   - An open Session exists for this user.
 *   - If the previous session was idle > 30 min, it is closed first.
 */
async function resolveSession(userId, eventTime = new Date()) {
    try {
        // Find the user's current open session, if any
        const openSession = await Session.findOne(
            { userId, status: "open" },
            null,
            { sort: { startTime: -1 } }
        );

        if (!openSession) {
            // No open session → start fresh
            const newSession = await openSession(userId, eventTime);
            return { sessionId: newSession.sessionId, isNew: true };
        }

        // Find the most recent ActivityLog event for this session
        const lastEvent = await ActivityLog.findOne(
            { userId, sessionId: openSession.sessionId },
            { timestamp: 1 },
            { sort: { timestamp: -1 } }
        );

        const lastEventTime = lastEvent?.timestamp ?? openSession.startTime;
        const gapMs = eventTime - lastEventTime;

        if (gapMs > SESSION.INACTIVITY_GAP_MS) {
            // Gap exceeds threshold → close old, open new
            await closeSession(openSession, lastEventTime);
            const newSession = await openSession(userId, eventTime);
            return { sessionId: newSession.sessionId, isNew: true };
        }

        // Within the same session → return existing sessionId
        return { sessionId: openSession.sessionId, isNew: false };

    } catch (err) {
        console.error("[SessionService] resolveSession error:", err.message);
        // Fall back to a one-off UUID so the caller isn't blocked
        return { sessionId: uuidv4(), isNew: true };
    }
}

/**
 * incrementSessionCounters(sessionId, field, agentType?, featureName?)
 *
 * Atomically increment one of the session's denormalised counters.
 * Called by the event logger after writing an ActivityLog entry.
 *
 * field: "commandsSubmitted" | "workflowsExecuted" |
 *        "workflowsSucceeded" | "workflowsFailed"
 */
async function incrementSessionCounter(sessionId, field, { agentType, featureName } = {}) {
    if (!sessionId || !field) return;

    try {
        const update = { $inc: { [field]: 1 } };

        if (agentType) {
            update.$addToSet = { agentsUsed: agentType };
        }
        if (featureName) {
            update.$addToSet = { ...(update.$addToSet || {}), featuresUsed: featureName };
        }

        await Session.updateOne({ sessionId }, update);
    } catch (err) {
        console.error("[SessionService] incrementSessionCounter error:", err.message);
    }
}

/**
 * advanceLifecycle(userId, trigger)
 *
 * Evaluates whether a lifecycle event should move the user to the next
 * nurotraLifecycle stage. Called after relevant activity events.
 *
 * trigger: one of the string keys defined in TRIGGERS below.
 *
 * Rules are evaluated in strict order. A stage is only set if the user
 * hasn't already reached or passed that stage.
 *
 * For Repeat User and Power User, this function queries the underlying
 * records rather than relying on stored counters, making it audit-proof.
 */

const STAGE_ORDER = [
    "registered",
    "profile_completed",
    "orchestrator_used",
    "first_command",
    "first_execution",
    "first_successful_workflow",
    "returning_user",
    "repeat_user",
    "power_user"
];

function stageRank(stage) {
    return STAGE_ORDER.indexOf(stage);
}

async function advanceLifecycle(userId, trigger) {
    try {
        const user = await User.findById(userId).select(
            "nurotraLifecycle nurotraLifecycleHistory"
        );
        if (!user) return;

        const current      = user.nurotraLifecycle || "registered";
        const currentRank  = stageRank(current);

        /**
         * tryAdvance(targetStage)
         * Advance iff targetStage is strictly ahead of current stage.
         */
        async function tryAdvance(targetStage) {
            if (stageRank(targetStage) <= currentRank) return false;
            user.nurotraLifecycle = targetStage;
            user.nurotraLifecycleHistory.push({ stage: targetStage, at: new Date() });
            await user.save();
            return true;
        }

        // ── Trigger → Stage mapping ───────────────────────────────────────────
        switch (trigger) {
            case "profile_completed":
                await tryAdvance("profile_completed");
                break;

            case "orchestrator_opened":
                await tryAdvance("orchestrator_used");
                break;

            case "command_submitted":
                await tryAdvance("first_command");
                break;

            case "workflow_started":
                await tryAdvance("first_execution");
                break;

            case "workflow_completed": {
                // first_successful_workflow (simple: just needs one)
                await tryAdvance("first_successful_workflow");

                // returning_user: has completed workflows on ≥2 distinct dates
                const allCompletedDates = await SystemExecutionLog.distinct(
                    "timestamp",
                    { userId, state: "Completed" }
                );
                const distinctDays = new Set(
                    allCompletedDates.map(d => new Date(d).toDateString())
                );
                if (distinctDays.size >= 2) {
                    await tryAdvance("returning_user");
                }

                // repeat_user: ≥ REPEAT_MIN_WORKFLOWS across ≥ REPEAT_MIN_DAYS distinct days
                if (
                    allCompletedDates.length >= LIFECYCLE.REPEAT_MIN_WORKFLOWS &&
                    distinctDays.size        >= LIFECYCLE.REPEAT_MIN_DAYS
                ) {
                    await tryAdvance("repeat_user");
                }

                // power_user: all three conditions from metricsConfig
                const now = new Date();
                const windowStart = new Date(
                    now - LIFECYCLE.POWER_WEEKS_WINDOW * 7 * 24 * 60 * 60 * 1000
                );

                // Condition 1: Recurring cadence — ≥ POWER_WEEKS_ACTIVE of last POWER_WEEKS_WINDOW weeks
                const recentLogs = await SystemExecutionLog.find(
                    { userId, state: "Completed", timestamp: { $gte: windowStart } },
                    { timestamp: 1 }
                ).lean();

                const activeWeeks = new Set(
                    recentLogs.map(l => {
                        const d = new Date(l.timestamp);
                        // ISO week string: YYYY-Www
                        const jan1 = new Date(d.getFullYear(), 0, 1);
                        const week = Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7);
                        return `${d.getFullYear()}-W${String(week).padStart(2, "0")}`;
                    })
                );
                const cadenceOk = activeWeeks.size >= LIFECYCLE.POWER_WEEKS_ACTIVE;

                // Condition 2: Volume — lifetime completed workflows ≥ POWER_MIN_WORKFLOWS
                const totalCompleted = await SystemExecutionLog.countDocuments(
                    { userId, state: "Completed" }
                );
                const volumeOk = totalCompleted >= LIFECYCLE.POWER_MIN_WORKFLOWS;

                // Condition 3: Breadth — ≥ POWER_MIN_AGENTS distinct agent types
                const distinctAgents = await SystemExecutionLog.distinct(
                    "agentType",
                    { userId }
                );
                const breadthOk = distinctAgents.length >= LIFECYCLE.POWER_MIN_AGENTS;

                if (cadenceOk && volumeOk && breadthOk) {
                    await tryAdvance("power_user");
                }
                break;
            }

            default:
                break;
        }

    } catch (err) {
        console.error("[SessionService] advanceLifecycle error:", err.message);
    }
}

/**
 * closeStaleOpenSessions()
 *
 * Background sweep: closes any Session that has been "open" for longer
 * than SESSION.INACTIVITY_GAP_MS since its last known activity.
 *
 * Call this on server startup and optionally on a periodic timer.
 * Safe to call multiple times — it is idempotent.
 */
async function closeStaleOpenSessions() {
    try {
        const cutoff = new Date(Date.now() - SESSION.INACTIVITY_GAP_MS);

        // Find all open sessions that started before the cutoff
        const staleSessions = await Session.find({
            status: "open",
            startTime: { $lt: cutoff }
        }).lean();

        let closed = 0;
        for (const s of staleSessions) {
            // Find the last ActivityLog event for this session
            const lastEvt = await ActivityLog.findOne(
                { sessionId: s.sessionId },
                { timestamp: 1 },
                { sort: { timestamp: -1 } }
            );
            const endTime = lastEvt?.timestamp ?? s.startTime;

            // Only close if the last event was also before the cutoff
            if (endTime < cutoff) {
                await Session.updateOne(
                    { _id: s._id },
                    {
                        $set: {
                            status:    "closed",
                            endTime,
                            durationMs: endTime - new Date(s.startTime)
                        }
                    }
                );
                closed++;
            }
        }

        if (closed > 0) {
            console.log(`[SessionService] Closed ${closed} stale open session(s).`);
        }
    } catch (err) {
        console.error("[SessionService] closeStaleOpenSessions error:", err.message);
    }
}

module.exports = {
    resolveSession,
    incrementSessionCounter,
    advanceLifecycle,
    closeStaleOpenSessions,
};
