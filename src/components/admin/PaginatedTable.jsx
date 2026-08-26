/**
 * PaginatedTable
 *
 * Generic, reusable table component used across every admin section
 * (Users, Sessions, Commands, Workflows, Agents, Feedback, etc.)
 *
 * Props:
 *   rows        {Array}    — array of row objects
 *   columns     {Array}    — [{ key, label, render?, width?, sortable? }]
 *   pageSize    {number}   — rows per page (default 20)
 *   compact     {boolean}  — smaller row height (used inside drill-down modals)
 *   loading     {boolean}  — show skeleton rows
 *   emptyMsg    {string}   — message when rows is empty
 *   onRowClick  {function} — (row) => void, optional
 *   stickyHeader {boolean} — make thead sticky (default true)
 *   className   {string}   — extra CSS class on the container
 *
 * Column spec:
 *   key         {string}   — field name in row object (also used as sort key)
 *   label       {string}   — column header text
 *   render      {function} — optional (value, row) => ReactNode
 *   width       {string}   — optional CSS width, e.g. "120px"
 *   sortable    {boolean}  — enable client-side sort on this column (default false)
 *   align       {string}   — "left" | "center" | "right"  (default "left")
 */

import React, { useState, useMemo } from "react";

const SORT_NONE = null;
const SORT_ASC  = "asc";
const SORT_DESC = "desc";

const SKELETON_ROWS = 5;

export default function PaginatedTable({
    rows = [],
    data = [],
    columns = [],
    pageSize = 20,
    compact = false,
    loading = false,
    emptyMsg = "No records found.",
    onRowClick = null,
    stickyHeader = true,
    className = ""
}) {
    const tableRows = (rows && rows.length > 0) ? rows : (data || []);
    const [page, setPage] = useState(1);
    const [sortKey, setSortKey] = useState(SORT_NONE);
    const [sortDir, setSortDir] = useState(SORT_ASC);

    // ── Sorting ───────────────────────────────────────────────────────────
    const sorted = useMemo(() => {
        if (!sortKey) return tableRows;
        return [...tableRows].sort((a, b) => {
            const av = a[sortKey];
            const bv = b[sortKey];
            if (av == null && bv == null) return 0;
            if (av == null) return 1;
            if (bv == null) return -1;

            let cmp;
            if (typeof av === "number" && typeof bv === "number") {
                cmp = av - bv;
            } else {
                cmp = String(av).localeCompare(String(bv));
            }
            return sortDir === SORT_ASC ? cmp : -cmp;
        });
    }, [tableRows, sortKey, sortDir]);

    // ── Pagination ────────────────────────────────────────────────────────
    const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    const safePage   = Math.min(page, totalPages);
    const pageRows   = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

    const handleSort = (col) => {
        if (!col.sortable) return;
        const key = col.key || col.accessor;
        if (sortKey === key) {
            setSortDir(d => d === SORT_ASC ? SORT_DESC : SORT_ASC);
        } else {
            setSortKey(key);
            setSortDir(SORT_ASC);
        }
        setPage(1);
    };

    const goPrev = () => setPage(p => Math.max(1, p - 1));
    const goNext = () => setPage(p => Math.min(totalPages, p + 1));

    // Skeleton loader columns match actual columns
    const skeletonRows = Array.from({ length: SKELETON_ROWS }, (_, i) => ({ __skeleton: true, __id: i }));

    const displayRows = loading ? skeletonRows : pageRows;

    const renderCell = (col, row) => {
        if (row.__skeleton) return <span className="pt-skeleton-cell" />;
        if (typeof col.accessor === "function") return col.accessor(row);
        if (col.render) {
            const propName = col.key || (typeof col.accessor === "string" ? col.accessor : null);
            return col.render(propName ? row[propName] : row, row);
        }
        if (typeof col.accessor === "string") return row[col.accessor] ?? "—";
        if (col.key) return row[col.key] ?? "—";
        return "—";
    };

    return (
        <div className={`pt-container ${compact ? "pt-container--compact" : ""} ${className}`}>
            <div className={`pt-wrapper ${stickyHeader ? "pt-wrapper--sticky-head" : ""}`}>
                <table className="pt-table">
                    <thead className="pt-thead">
                        <tr>
                            {columns.map((col, cIdx) => {
                                const colKey = col.key || (typeof col.accessor === "string" ? col.accessor : null) || col.header || col.label || cIdx;
                                const label = col.label || col.header || "";
                                return (
                                    <th
                                        key={colKey}
                                        className={`pt-th ${col.sortable ? "pt-th--sortable" : ""} pt-th--${col.align || "left"}`}
                                        style={col.width ? { width: col.width } : undefined}
                                        onClick={() => handleSort(col)}
                                        aria-sort={
                                            sortKey === colKey
                                                ? sortDir === SORT_ASC ? "ascending" : "descending"
                                                : undefined
                                        }
                                    >
                                        {label}
                                        {col.sortable && (
                                            <span className="pt-sort-icon" aria-hidden="true">
                                                {sortKey === colKey
                                                    ? sortDir === SORT_ASC ? " ↑" : " ↓"
                                                    : " ↕"}
                                            </span>
                                        )}
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>

                    <tbody>
                        {!loading && displayRows.length === 0 ? (
                            <tr>
                                <td
                                    className="pt-empty"
                                    colSpan={columns.length}
                                >
                                    {emptyMsg}
                                </td>
                            </tr>
                        ) : (
                            displayRows.map((row, rowIdx) => (
                                <tr
                                    key={row._id ?? row.id ?? row.__id ?? rowIdx}
                                    className={`pt-tr ${onRowClick ? "pt-tr--clickable" : ""} ${row.__skeleton ? "pt-tr--skeleton" : ""}`}
                                    onClick={(!row.__skeleton && onRowClick) ? () => onRowClick(row) : undefined}
                                >
                                    {columns.map((col, cIdx) => {
                                        const colKey = col.key || (typeof col.accessor === "string" ? col.accessor : null) || col.header || col.label || cIdx;
                                        return (
                                            <td
                                                key={colKey}
                                                className={`pt-td pt-td--${col.align || "left"}`}
                                            >
                                                {renderCell(col, row)}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* ── Pagination controls ───────────────────────────────────── */}
            {!loading && sorted.length > pageSize && (
                <div className="pt-pagination">
                    <span className="pt-pagination__info">
                        {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sorted.length)}
                        {" of "}
                        {sorted.length.toLocaleString()}
                    </span>

                    <div className="pt-pagination__controls">
                        <button
                            className="pt-pagination__btn"
                            onClick={() => setPage(1)}
                            disabled={safePage === 1}
                            aria-label="First page"
                        >«</button>
                        <button
                            className="pt-pagination__btn"
                            onClick={goPrev}
                            disabled={safePage === 1}
                            aria-label="Previous page"
                        >‹</button>

                        <span className="pt-pagination__pages">
                            Page {safePage} / {totalPages}
                        </span>

                        <button
                            className="pt-pagination__btn"
                            onClick={goNext}
                            disabled={safePage === totalPages}
                            aria-label="Next page"
                        >›</button>
                        <button
                            className="pt-pagination__btn"
                            onClick={() => setPage(totalPages)}
                            disabled={safePage === totalPages}
                            aria-label="Last page"
                        >»</button>
                    </div>
                </div>
            )}
        </div>
    );
}
