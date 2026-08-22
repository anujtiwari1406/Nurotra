/**
 * MetricDrilldownCard
 *
 * A clickable headline-metric tile. When clicked it opens a modal that shows:
 *   - The metric's human-readable definition
 *   - The date range applied
 *   - The calculation method
 *   - A paginated table of the underlying records that produced the number
 *
 * Props:
 *   label        {string}   — "Successful Workflows"
 *   value        {string|number} — "12,842" or 12842
 *   unit         {string}   — optional suffix, e.g. "mins", "%"
 *   definition   {string}   — plain-English explanation of what is counted
 *   calcMethod   {string}   — e.g. "successful_count / total_count × 100"
 *   dateRange    {string}   — e.g. "Aug 1 – Aug 22, 2026"
 *   trend        {number}   — optional ±% change (positive = up, negative = down)
 *   onFetchRows  {function} — async () => [{ id, ...cols }] — fetches drill-down rows
 *   columns      {Array}    — [{ key, label, render? }] for the drill-down table
 *   icon         {string}   — emoji or icon string shown in the tile
 *   accentColor  {string}   — CSS color for the left border accent
 */

import React, { useState, useCallback } from "react";
import PaginatedTable from "./PaginatedTable";

const PAGE_SIZE = 15;

export default function MetricDrilldownCard({
    label,
    value,
    unit = "",
    definition = "",
    calcMethod = "",
    dateRange = "",
    trend = null,
    onFetchRows = null,
    columns = [],
    icon = "📊",
    accentColor = "var(--accent-primary, #6366f1)"
}) {
    const [open, setOpen] = useState(false);
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    const handleOpen = useCallback(async () => {
        if (!onFetchRows) return;
        setOpen(true);
        if (rows.length > 0) return; // already loaded

        setLoading(true);
        setError(null);
        try {
            const data = await onFetchRows();
            setRows(data || []);
        } catch (err) {
            setError("Failed to load underlying records.");
            console.error("[MetricDrilldownCard] fetch error:", err);
        } finally {
            setLoading(false);
        }
    }, [onFetchRows, rows.length]);

    const handleClose = () => {
        setOpen(false);
        // Keep rows cached — don't clear so re-opens are instant
    };

    const formattedValue = typeof value === "number"
        ? value.toLocaleString()
        : value ?? "—";

    const trendSign   = trend > 0 ? "+" : "";
    const trendColor  = trend > 0 ? "var(--success, #22c55e)" :
                        trend < 0 ? "var(--danger,  #ef4444)"  : "var(--text-muted)";

    return (
        <>
            {/* ── Tile ──────────────────────────────────────────────────── */}
            <div
                className={`mdc-tile ${onFetchRows ? "mdc-tile--clickable" : ""}`}
                style={{ "--mdc-accent": accentColor }}
                onClick={onFetchRows ? handleOpen : undefined}
                role={onFetchRows ? "button" : undefined}
                tabIndex={onFetchRows ? 0 : undefined}
                onKeyDown={onFetchRows ? (e) => e.key === "Enter" && handleOpen() : undefined}
                title={onFetchRows ? `Click to drill into "${label}"` : undefined}
            >
                <div className="mdc-tile__icon">{icon}</div>

                <div className="mdc-tile__body">
                    <span className="mdc-tile__label">{label}</span>
                    <div className="mdc-tile__value-row">
                        <span className="mdc-tile__value">{formattedValue}</span>
                        {unit && <span className="mdc-tile__unit">{unit}</span>}
                        {trend !== null && (
                            <span className="mdc-tile__trend" style={{ color: trendColor }}>
                                {trendSign}{trend}%
                            </span>
                        )}
                    </div>
                </div>

                {onFetchRows && (
                    <span className="mdc-tile__drill-hint" aria-hidden="true">↗</span>
                )}
            </div>

            {/* ── Drill-Down Modal ──────────────────────────────────────── */}
            {open && (
                <div
                    className="mdc-overlay"
                    onClick={(e) => e.target === e.currentTarget && handleClose()}
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Drill-down: ${label}`}
                >
                    <div className="mdc-modal">
                        {/* Header */}
                        <div className="mdc-modal__header">
                            <div className="mdc-modal__title-group">
                                <span className="mdc-modal__icon">{icon}</span>
                                <h2 className="mdc-modal__title">{label}</h2>
                            </div>
                            <button
                                className="mdc-modal__close"
                                onClick={handleClose}
                                aria-label="Close"
                            >×</button>
                        </div>

                        {/* Meta row */}
                        <div className="mdc-modal__meta">
                            <div className="mdc-modal__meta-item">
                                <span className="mdc-modal__meta-label">Value</span>
                                <span className="mdc-modal__meta-value mdc-modal__meta-value--big">
                                    {formattedValue}{unit ? ` ${unit}` : ""}
                                </span>
                            </div>
                            {dateRange && (
                                <div className="mdc-modal__meta-item">
                                    <span className="mdc-modal__meta-label">Date Range</span>
                                    <span className="mdc-modal__meta-value">{dateRange}</span>
                                </div>
                            )}
                        </div>

                        {/* Definition & calculation */}
                        {definition && (
                            <div className="mdc-modal__section">
                                <h4 className="mdc-modal__section-title">Definition</h4>
                                <p className="mdc-modal__section-body">{definition}</p>
                            </div>
                        )}
                        {calcMethod && (
                            <div className="mdc-modal__section">
                                <h4 className="mdc-modal__section-title">Calculation</h4>
                                <code className="mdc-modal__code">{calcMethod}</code>
                            </div>
                        )}

                        {/* Underlying records */}
                        <div className="mdc-modal__section mdc-modal__section--table">
                            <h4 className="mdc-modal__section-title">Underlying Records</h4>

                            {loading ? (
                                <div className="mdc-modal__loader">Loading records…</div>
                            ) : error ? (
                                <div className="mdc-modal__error">{error}</div>
                            ) : rows.length === 0 ? (
                                <div className="mdc-modal__empty">No records found for this metric.</div>
                            ) : (
                                <PaginatedTable
                                    rows={rows}
                                    columns={columns}
                                    pageSize={PAGE_SIZE}
                                    compact
                                />
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
