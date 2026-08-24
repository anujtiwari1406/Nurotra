/**
 * FunnelVisualizer
 *
 * Generic funnel / drop-off chart used by:
 *   - User Lifecycle funnel  (Registered → Power User)
 *   - Feature Funnel         (viewed → used again)
 *   - Cohort funnel          (D1 / D7 / D30 retention)
 *
 * Uses Recharts (already installed — v3.5.1 confirmed in package.json).
 *
 * Props:
 *   steps       {Array}  — [{ label, count, sublabel? }]
 *                          First step is always 100%; each subsequent step is
 *                          relative to the first.
 *   title       {string} — section heading
 *   showDropOff {boolean}— show drop-off % between steps (default true)
 *   orientation {string} — "vertical" | "horizontal" (default "vertical")
 *   accentColor {string} — main bar color
 *   emptyMsg    {string} — shown when steps is empty
 *
 * Each step object:
 *   label    {string}  — e.g. "Registered", "D7 Retained"
 *   count    {number}  — absolute count
 *   sublabel {string}  — optional secondary text, e.g. a percentage
 */

import React from "react";
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip,
    Cell,
    ResponsiveContainer,
    LabelList
} from "recharts";

// ── Helpers ──────────────────────────────────────────────────────────────────

function dropOffPct(a, b) {
    if (!a || a === 0) return null;
    return Math.round((1 - b / a) * 100);
}

function relPct(base, count) {
    if (!base || base === 0) return 0;
    return Math.round((count / base) * 100);
}

// Custom tooltip for the bar chart
function FunnelTooltip({ active, payload }) {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    return (
        <div className="fv-tooltip" style={{ display: 'flex', flexDirection: 'column', gap: '4px', background: 'var(--surface-color, #1e293b)', padding: '12px', border: '1px solid var(--border-color, #334155)', borderRadius: '8px', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }}>
            <strong style={{ color: 'var(--text-primary, #f8fafc)', fontSize: '13px' }}>{d.label}</strong>
            {d.pending ? (
                <span className="fv-tooltip__count" style={{ color: "#f59e0b", fontSize: '12px' }}>Pending Instrumentation</span>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="fv-tooltip__count" style={{ color: 'var(--text-secondary, #cbd5e1)', fontSize: '12px' }}>
                        Count: {d.count?.toLocaleString()}
                    </span>
                    {d.pct != null && (
                        <span className="fv-tooltip__pct" style={{ color: 'var(--accent-color, #818cf8)', fontSize: '12px', fontWeight: '500' }}>
                            {d.pct}% of total
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function FunnelVisualizer({
    steps = [],
    title = "",
    showDropOff = true,
    orientation = "vertical",
    accentColor = "#6366f1",
    emptyMsg = "No funnel data yet."
}) {
    if (!steps || steps.length === 0) {
        return (
            <div className="fv-empty">
                {title && <h4 className="fv-title">{title}</h4>}
                <p className="fv-empty__msg">{emptyMsg}</p>
            </div>
        );
    }

    const baseStep = steps.find(s => !s.pending && s.count > 0);
    const base = baseStep?.count || 1;

    const chartData = steps.map((s) => ({
        ...s,
        label: s.label || s.step,
        pct: s.pending ? null : relPct(base, s.count)
    }));

    // Interpolate color opacity by position (darker = earlier = more users)
    const barColor = (index) => {
        const alpha = Math.max(0.25, 1 - (index / steps.length) * 0.65);
        return accentColor + Math.round(alpha * 255).toString(16).padStart(2, "0");
    };

    return (
        <div className="fv-container">
            {title && <h4 className="fv-title">{title}</h4>}

            {/* ── Recharts bar chart ──────────────────────────────────── */}
            <ResponsiveContainer width="100%" height={orientation === "horizontal" ? 220 : 260}>
                {orientation === "horizontal" ? (
                    // Horizontal layout: steps on Y axis, bars extend right
                    <BarChart
                        data={chartData}
                        layout="vertical"
                        margin={{ top: 8, right: 120, left: 8, bottom: 8 }}
                    >
                        <XAxis type="number" hide />
                        <YAxis
                            type="category"
                            dataKey="label"
                            width={160}
                            tick={{ fill: "var(--text-muted)", fontSize: 12 }}
                            axisLine={false}
                            tickLine={false}
                        />
                        <Tooltip content={<FunnelTooltip />} cursor={{ fill: "rgba(99,102,241,0.06)" }} />
                        <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={28}>
                            {chartData.map((d, i) => (
                                <Cell key={i} fill={d.pending ? "#334155" : barColor(i)} />
                            ))}
                            <LabelList
                                dataKey="count"
                                position="right"
                                formatter={(v, entry) => entry?.payload?.pending ? "Pending Instrumentation" : v?.toLocaleString()}
                                style={{ fill: "var(--text-secondary)", fontSize: 11 }}
                            />
                        </Bar>
                    </BarChart>
                ) : (
                    // Vertical layout: steps on X axis, bars extend upward
                    <BarChart
                        data={chartData}
                        margin={{ top: 24, right: 8, left: 8, bottom: 8 }}
                    >
                        <XAxis
                            dataKey="label"
                            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                            interval={0}
                            angle={steps.length > 5 ? -25 : 0}
                            textAnchor={steps.length > 5 ? "end" : "middle"}
                        />
                        <YAxis hide />
                        <Tooltip content={<FunnelTooltip />} cursor={{ fill: "rgba(99,102,241,0.06)" }} />
                        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={52}>
                            {chartData.map((d, i) => (
                                <Cell key={i} fill={d.pending ? "#334155" : barColor(i)} />
                            ))}
                            <LabelList
                                dataKey="count"
                                position="top"
                                formatter={(v, entry) => entry?.payload?.pending ? "Pending" : v?.toLocaleString()}
                                style={{ fill: "var(--text-secondary)", fontSize: 11 }}
                            />
                        </Bar>
                    </BarChart>
                )}
            </ResponsiveContainer>

            {/* ── Numeric step list + drop-off annotations ───────────── */}
            <div className="fv-steps">
                {steps.map((step, i) => {
                    const stepLabel = step.label || step.step;
                    const pct       = step.pending ? 0 : relPct(base, step.count);
                    const prevStep  = steps[i - 1];
                    const dropOff   = (i > 0 && !step.pending && prevStep && !prevStep.pending) ? dropOffPct(prevStep.count, step.count) : null;
                    return (
                        <div key={i} className="fv-step">
                            <div className="fv-step__bar-wrap">
                                <div
                                    className="fv-step__bar"
                                    style={{
                                        width: `${pct}%`,
                                        background: step.pending ? "#334155" : barColor(i),
                                        minWidth: step.count > 0 ? "4px" : "0"
                                    }}
                                />
                            </div>
                            <div className="fv-step__meta">
                                <span className="fv-step__label">{stepLabel}</span>
                                {step.pending ? (
                                    <span className="fv-step__count" style={{ color: "#f59e0b", fontSize: "11px", fontWeight: "600" }}>
                                        ⚠️ Pending Instrumentation
                                    </span>
                                ) : (
                                    <span className="fv-step__count">{step.count.toLocaleString()}</span>
                                )}
                                {step.sublabel && (
                                    <span className="fv-step__sublabel">{step.sublabel}</span>
                                )}
                            </div>
                            {showDropOff && dropOff !== null && (
                                <div className="fv-step__dropoff" title={`${dropOff}% of users dropped off before this step`}>
                                    <span className="fv-step__dropoff-arrow">↓</span>
                                    <span className="fv-step__dropoff-pct">{dropOff}% drop-off</span>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
