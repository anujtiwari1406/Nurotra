/**
 * metricsConfig.js
 *
 * Central configuration for all computed metric thresholds.
 *
 * WHY THIS FILE EXISTS:
 *   The numbers below are starting estimates, chosen conservatively.
 *   Once real production usage data exists, recalibrate against the actual
 *   distribution (e.g. target the top 10–20% of active users by workflow
 *   count). To change any threshold, edit here only — no schema migration
 *   or aggregation query changes required.
 *
 * USAGE:
 *   const { LIFECYCLE, RETENTION, SESSION } = require("../config/metricsConfig");
 */

module.exports = {

    // ── User Lifecycle Thresholds ─────────────────────────────────────────────

    LIFECYCLE: {
        // --- Repeat User ---
        // A user is a Repeat User when ALL of:
        //   - completed ≥ REPEAT_MIN_WORKFLOWS successful workflows
        //   - across ≥ REPEAT_MIN_DAYS distinct calendar days
        // This is a LIFETIME flag (not rolling). Evaluated at write time.
        REPEAT_MIN_WORKFLOWS: 2,
        REPEAT_MIN_DAYS:      2,

        // --- Power User ---
        // A user is a Power User when ALL THREE of:
        //   1. RECURRING CADENCE:  ≥ POWER_WEEKS_ACTIVE of the trailing
        //      POWER_WEEKS_WINDOW calendar weeks contain ≥1 completed workflow.
        //   2. VOLUME:             ≥ POWER_MIN_WORKFLOWS completed workflows (lifetime).
        //   3. BREADTH:            has used ≥ POWER_MIN_AGENTS distinct agent types.
        //
        // This is a ROLLING flag (re-evaluated on each workflow completion).
        // It can be downgraded if cadence falls off.
        POWER_WEEKS_WINDOW:    4,   // trailing N weeks examined for cadence
        POWER_WEEKS_ACTIVE:    3,   // must have activity in at least N of those weeks
        POWER_MIN_WORKFLOWS:   15,  // lifetime completed workflow floor
        POWER_MIN_AGENTS:      2,   // distinct agent types used (breadth signal)
    },

    // ── Session Derivation ────────────────────────────────────────────────────

    SESSION: {
        // Any gap between consecutive ActivityLog events > this value (ms)
        // ends the current session and starts a new one.
        INACTIVITY_GAP_MS: 30 * 60 * 1000,  // 30 minutes
    },

    // ── Retention Windows ─────────────────────────────────────────────────────

    RETENTION: {
        // Days after registration at which login/activity retention is measured.
        WINDOWS_DAYS: [1, 7, 14, 30, 60, 90],

        // Tolerance window around each retention day (±N hours).
        // A user who returns at D6.5 still counts for D7 retention.
        TOLERANCE_HOURS: 12,
    },

    // ── "Active User" Definition ──────────────────────────────────────────────

    ACTIVE_USER: {
        // Event types in ActivityLog that count as "meaningful activity"
        // for DAU/WAU/MAU. Login alone is NOT sufficient.
        MEANINGFUL_EVENTS: [
            "command_submitted",
            "workflow_started",
            "workflow_completed",
            "agent_execution_started",
            "feature_used"
        ],
    },

    // ── Dashboard Date Range Defaults ─────────────────────────────────────────

    DATE_RANGE: {
        // Default lookback for most aggregation endpoints (days).
        DEFAULT_DAYS: 30,
        // Maximum allowed lookback via query param (days).
        MAX_DAYS: 365,
    },
};
