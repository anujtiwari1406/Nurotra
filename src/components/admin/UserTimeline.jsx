/**
 * UserTimeline
 *
 * Renders a chronological activity timeline for a single user.
 * Built directly from ActivityLog records — no separately maintained log.
 *
 * This component is used in:
 *   - Admin Activity Timeline section (Section 17)
 *   - The per-user drill-down modal inside AdminDashboard
 *
 * Props:
 *   userId      {string}    — MongoDB ObjectId string of the target user
 *   fetchEvents {function}  — async (userId, params) => [ActivityLog]
 *                             Injected so the component is API-agnostic and
 *                             testable. Typically wraps adminService.getUserTimeline().
 *   maxItems    {number}    — initial load limit (default 100)
 *   compact     {boolean}   — tighter layout for use inside a modal
 *   dateRange   {object}    — { from: Date|null, to: Date|null }
 *
 * Each event object expected from the API:
 *   {
 *     _id, eventType, timestamp, sessionId,
 *     workflowId, commandId, agentType,
 *     metadata: { featureName?, errorCode?, durationMs?, ... }
 *   }
 */

import React, { useState, useEffect, useCallback } from "react";

// ── Event config: icon, label, and category color per eventType ───────────────
const EVENT_CONFIG = {
    // Auth
    login:                        { icon: "🔑", label: "Login",                    cat: "auth"     },
    logout:                       { icon: "🚪", label: "Logout",                   cat: "auth"     },
    session_started:              { icon: "▶️",  label: "Session Started",           cat: "auth"     },
    session_ended:                { icon: "⏹️",  label: "Session Ended",            cat: "auth"     },
    // Orchestrator
    orchestrator_opened:          { icon: "🧠", label: "Orchestrator Opened",      cat: "command"  },
    command_submitted:            { icon: "💬", label: "Command Submitted",         cat: "command"  },
    command_completed:            { icon: "✅", label: "Command Completed",         cat: "command"  },
    command_failed:               { icon: "❌", label: "Command Failed",            cat: "error"    },
    command_abandoned:            { icon: "⚠️", label: "Command Abandoned",         cat: "warn"     },
    // Workflows
    workflow_started:             { icon: "🚀", label: "Workflow Started",          cat: "workflow" },
    workflow_completed:           { icon: "🏁", label: "Workflow Completed",        cat: "success"  },
    workflow_failed:              { icon: "💥", label: "Workflow Failed",           cat: "error"    },
    workflow_retried:             { icon: "🔄", label: "Workflow Retried",          cat: "warn"     },
    workflow_intervention_required: { icon: "🛑", label: "Intervention Required",   cat: "warn"     },
    // Agents
    agent_execution_started:      { icon: "🤖", label: "Agent Started",            cat: "agent"    },
    agent_execution_completed:    { icon: "✨", label: "Agent Completed",           cat: "success"  },
    agent_execution_failed:       { icon: "🔴", label: "Agent Failed",             cat: "error"    },
    // Features
    feature_used:                 { icon: "⚡", label: "Feature Used",             cat: "feature"  },
    // Outputs
    output_viewed:                { icon: "👁️",  label: "Output Viewed",            cat: "output"   },
    output_downloaded:            { icon: "⬇️",  label: "Output Downloaded",        cat: "output"   },
    output_shared:                { icon: "📤", label: "Output Shared",             cat: "output"   },
    output_reused:                { icon: "♻️",  label: "Output Reused",            cat: "output"   },
    // Feedback
    feedback_submitted:           { icon: "⭐", label: "Feedback Submitted",        cat: "feedback" },
    // Profile
    profile_completed:            { icon: "👤", label: "Profile Completed",         cat: "profile"  },
};

const CAT_COLORS = {
    auth:     "var(--text-muted, #6b7280)",
    command:  "var(--accent-primary, #6366f1)",
    workflow: "var(--accent-blue, #3b82f6)",
    success:  "var(--success, #22c55e)",
    error:    "var(--danger, #ef4444)",
    warn:     "var(--warning, #f59e0b)",
    agent:    "var(--accent-purple, #8b5cf6)",
    feature:  "var(--accent-cyan, #06b6d4)",
    output:   "var(--accent-teal, #14b8a6)",
    feedback: "var(--accent-yellow, #eab308)",
    profile:  "var(--text-secondary, #9ca3af)",
};

function eventConfig(eventType) {
    return EVENT_CONFIG[eventType] ?? { icon: "•", label: eventType, cat: "auth" };
}

function formatTs(ts) {
    const d = new Date(ts);
    return d.toLocaleString(undefined, {
        month: "short", day: "numeric",
        hour: "2-digit", minute: "2-digit", second: "2-digit"
    });
}

function metaSummary(meta = {}, eventType) {
    const parts = [];
    if (meta.featureName)    parts.push(`Feature: ${meta.featureName}`);
    if (meta.agentType)      parts.push(`Agent: ${meta.agentType}`);
    if (meta.durationMs != null) parts.push(`Duration: ${(meta.durationMs / 1000).toFixed(1)}s`);
    if (meta.errorCode)      parts.push(`Error: ${meta.errorCode}`);
    if (meta.intentCategory) parts.push(`Intent: ${meta.intentCategory}`);
    if (meta.timeSavedEstimate != null)
        parts.push(`Time saved: ${Math.round(meta.timeSavedEstimate / 60000)}m`);
    return parts.join("  ·  ");
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function UserTimeline({
    userId,
    fetchEvents,
    maxItems = 100,
    compact = false,
    dateRange = { from: null, to: null }
}) {
    const [events, setEvents]     = useState([]);
    const [loading, setLoading]   = useState(false);
    const [error, setError]       = useState(null);
    const [filter, setFilter]     = useState("all"); // "all" | eventType category
    const [expanded, setExpanded] = useState({});    // { [eventId]: bool }

    const load = useCallback(async () => {
        if (!userId || !fetchEvents) return;
        setLoading(true);
        setError(null);
        try {
            const data = await fetchEvents(userId, {
                limit: maxItems,
                from: dateRange.from,
                to:   dateRange.to
            });
            setEvents(data || []);
        } catch (e) {
            setError("Could not load activity timeline.");
            console.error("[UserTimeline] fetch error:", e);
        } finally {
            setLoading(false);
        }
    }, [userId, fetchEvents, maxItems, dateRange.from, dateRange.to]);

    useEffect(() => { load(); }, [load]);

    const categories = ["all", ...Object.keys(CAT_COLORS)];

    const visible = filter === "all"
        ? events
        : events.filter(e => eventConfig(e.eventType).cat === filter);

    const toggleExpand = (id) =>
        setExpanded(prev => ({ ...prev, [id]: !prev[id] }));

    // Group events by calendar date for visual separation
    let lastDate = null;

    return (
        <div className={`ut-container ${compact ? "ut-container--compact" : ""}`}>
            {/* ── Filter bar ──────────────────────────────────────────── */}
            <div className="ut-filters" role="group" aria-label="Filter events by category">
                {categories.map(cat => (
                    <button
                        key={cat}
                        className={`ut-filter-btn ${filter === cat ? "ut-filter-btn--active" : ""}`}
                        onClick={() => setFilter(cat)}
                        style={cat !== "all" && filter === cat
                            ? { borderColor: CAT_COLORS[cat], color: CAT_COLORS[cat] }
                            : undefined}
                    >
                        {cat === "all" ? "All" : cat.charAt(0).toUpperCase() + cat.slice(1)}
                    </button>
                ))}
                <span className="ut-filters__count">
                    {visible.length} event{visible.length !== 1 ? "s" : ""}
                </span>
            </div>

            {/* ── States ──────────────────────────────────────────────── */}
            {loading && (
                <div className="ut-loading">
                    <span className="ut-spinner" />
                    Loading timeline…
                </div>
            )}
            {!loading && error && (
                <div className="ut-error">
                    {error}
                    <button className="ut-retry-btn" onClick={load}>Retry</button>
                </div>
            )}
            {!loading && !error && visible.length === 0 && (
                <div className="ut-empty">No events match the current filter.</div>
            )}

            {/* ── Timeline list ────────────────────────────────────────── */}
            {!loading && !error && visible.length > 0 && (
                <ol className="ut-list" aria-label="Activity timeline">
                    {visible.map((evt) => {
                        const cfg  = eventConfig(evt.eventType);
                        const color = CAT_COLORS[cfg.cat] || "var(--text-muted)";

                        // Date separator
                        const evtDate = new Date(evt.timestamp).toDateString();
                        const showDate = evtDate !== lastDate;
                        lastDate = evtDate;

                        const isExpanded = expanded[evt._id];
                        const hasDetail  = evt.workflowId || evt.commandId || evt.sessionId
                                        || (evt.metadata && Object.keys(evt.metadata).length > 0);
                        const summary    = metaSummary(evt.metadata, evt.eventType);

                        return (
                            <React.Fragment key={evt._id}>
                                {showDate && (
                                    <li className="ut-date-separator" aria-hidden="true">
                                        <span>{new Date(evt.timestamp).toLocaleDateString(undefined, {
                                            weekday: "short", month: "short", day: "numeric"
                                        })}</span>
                                    </li>
                                )}
                                <li className="ut-item">
                                    {/* Timeline spine dot */}
                                    <span
                                        className="ut-item__dot"
                                        style={{ background: color }}
                                        aria-hidden="true"
                                    />

                                    <div className="ut-item__body">
                                        <div className="ut-item__header">
                                            <span className="ut-item__icon" aria-hidden="true">{cfg.icon}</span>
                                            <span
                                                className="ut-item__label"
                                                style={{ color }}
                                            >{cfg.label}</span>
                                            {evt.agentType && (
                                                <span className="ut-item__badge ut-item__badge--agent">
                                                    {evt.agentType}
                                                </span>
                                            )}
                                            <span className="ut-item__time">{formatTs(evt.timestamp)}</span>

                                            {hasDetail && (
                                                <button
                                                    className="ut-item__expand-btn"
                                                    onClick={() => toggleExpand(evt._id)}
                                                    aria-expanded={isExpanded}
                                                    aria-label={isExpanded ? "Collapse details" : "Expand details"}
                                                >
                                                    {isExpanded ? "▲" : "▼"}
                                                </button>
                                            )}
                                        </div>

                                        {summary && !isExpanded && (
                                            <p className="ut-item__summary">{summary}</p>
                                        )}

                                        {isExpanded && (
                                            <div className="ut-item__detail">
                                                {evt.sessionId  && <div><strong>Session:</strong> <code>{evt.sessionId}</code></div>}
                                                {evt.workflowId && <div><strong>Workflow:</strong> <code>{evt.workflowId}</code></div>}
                                                {evt.commandId  && <div><strong>Command:</strong> <code>{String(evt.commandId)}</code></div>}
                                                {evt.metadata && Object.keys(evt.metadata).length > 0 && (
                                                    <pre className="ut-item__meta-raw">
                                                        {JSON.stringify(evt.metadata, null, 2)}
                                                    </pre>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </li>
                            </React.Fragment>
                        );
                    })}
                </ol>
            )}
        </div>
    );
}
