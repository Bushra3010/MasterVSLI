"use client";

import clsx from "clsx";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/**
 * The ERP 360 Excel-style grid: search all columns, a filter box under every heading, click a heading to sort,
 * choose columns, compact columns, export the visible rows as CSV, and a "n / total records" footer.
 * Every row is rendered on the server too, so the page works (and is searchable) before JavaScript loads.
 *
 * Each row gives `cells` (what is shown, may hold links, badges or small forms) and `values` (plain text used
 * for search, filters, sorting and CSV, one per column, in the same order).
 */
export type GridColumn = { key: string; label: string; align?: "left" | "right" | "center"; className?: string; hidden?: boolean };
export type GridRow = { key: string; cells: ReactNode[]; values: (string | number | null | undefined)[]; className?: string };

/** Enter in a search/filter box must never submit a form the grid sits inside (e.g. bulk allocation). */
const noSubmit = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "Enter") e.preventDefault();
};
const txt = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const num = (s: string) => {
  const n = Number(s.replace(/[₹,%\s]/g, ""));
  return s.trim() !== "" && Number.isFinite(n) ? n : null;
};

export function DataGrid({ columns, rows, empty = "No records.", fileName = "export", footer, toolbar, minWidth }: {
  columns: GridColumn[];
  rows: GridRow[];
  empty?: ReactNode;
  fileName?: string;
  /** Extra text after the record count, e.g. totals. */
  footer?: ReactNode;
  /** Buttons shown on the left of the toolbar (e.g. "+ Add record"). */
  toolbar?: ReactNode;
  minWidth?: string;
}) {
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Record<number, string>>({});
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [shown, setShown] = useState<boolean[]>(() => columns.map((c) => !c.hidden));
  const [compact, setCompact] = useState(false);
  // The Columns menu closes after a choice, on a click elsewhere, or on Escape.
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (menu.current?.open && !menu.current.contains(e.target as Node)) menu.current.removeAttribute("open"); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = rows.filter((r) => {
      const vals = r.values.map((x) => txt(x).toLowerCase());
      if (needle && !vals.some((x) => x.includes(needle))) return false;
      return Object.entries(filters).every(([i, f]) => !f.trim() || (vals[Number(i)] ?? "").includes(f.trim().toLowerCase()));
    });
    if (sort) {
      out = [...out].sort((a, b) => {
        const x = txt(a.values[sort.col]), y = txt(b.values[sort.col]);
        const nx = num(x), ny = num(y);
        const c = nx !== null && ny !== null ? nx - ny : x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" });
        return c * sort.dir;
      });
    }
    return out;
  }, [rows, q, filters, sort]);

  const cols = columns.map((c, i) => ({ ...c, i })).filter((c) => shown[c.i]);
  const filtered = q.trim() !== "" || Object.values(filters).some((f) => f.trim());

  const exportCsv = () => {
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const lines = [cols.map((c) => esc(c.label)).join(","), ...visible.map((r) => cols.map((c) => esc(txt(r.values[c.i]))).join(","))];
    const url = URL.createObjectURL(new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileName}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const pad = compact ? "px-1.5 py-0.5" : "px-2 py-1.5";
  const btn = "rounded-[5px] border border-[#c6d5e2] bg-white px-2 py-1 text-[12px] text-[#23354b] hover:bg-[#eef5fc]";

  return (
    <div className="overflow-hidden rounded-[6px] border border-[#c6d5e2]">
      <div className="flex flex-wrap items-center gap-1.5 bg-[#e8f3fa] p-1.5">
        {toolbar}
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={noSubmit} placeholder="Search all columns…" aria-label="Search all columns" className="input max-w-xs min-w-40 flex-1 py-1 text-[12px]" />
        <button type="button" onClick={() => { setQ(""); setFilters({}); setSort(null); }} className={btn}>Clear filters</button>
        <button type="button" onClick={exportCsv} className={btn}>Export visible CSV</button>
        <details ref={menu} className="relative" onKeyDown={(e) => { if (e.key === "Escape") menu.current?.removeAttribute("open"); }}>
          <summary className={clsx(btn, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>▸ Columns</summary>
          <div className="absolute right-0 z-20 mt-1 max-h-72 w-52 overflow-auto rounded-[6px] border border-[#c6d5e2] bg-white p-2 shadow-lg">
            {columns.map((c, i) => (
              <label key={c.key} className="flex items-center gap-2 py-0.5 text-[12px]">
                <input type="checkbox" checked={shown[i]} onChange={() => { setShown((s) => s.map((v, n) => (n === i ? !v : v))); menu.current?.removeAttribute("open"); }} /> {c.label || "(actions)"}
              </label>
            ))}
          </div>
        </details>
        <button type="button" onClick={() => setCompact((c) => !c)} aria-pressed={compact} className={btn}>{compact ? "Normal columns" : "Compact columns"}</button>
      </div>
      <div className="overflow-x-auto">
        <table className={clsx("w-full border-separate border-spacing-0 text-[12.5px]", minWidth)}>
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c.key} scope="col" className={clsx("sticky top-0 border-r border-b border-[#dce0ea] bg-[#d5ebfa] text-left font-semibold whitespace-nowrap text-[#243b53]", pad, c.align === "right" && "text-right", c.align === "center" && "text-center")}>
                  {c.label ? (
                    <button type="button" onClick={() => setSort((s) => (s?.col === c.i ? (s.dir === 1 ? { col: c.i, dir: -1 } : null) : { col: c.i, dir: 1 }))} className="inline-flex items-center gap-1" title="Sort">
                      {c.label}
                      <span aria-hidden className="text-[10px] text-[#6a7f95]">{sort?.col === c.i ? (sort.dir === 1 ? "↑" : "↓") : "↕"}</span>
                    </button>
                  ) : null}
                </th>
              ))}
            </tr>
            <tr>
              {cols.map((c) => (
                <th key={c.key} className="border-r border-b border-[#dce0ea] bg-[#eef6fb] p-0.5">
                  {c.label ? <input value={filters[c.i] ?? ""} onKeyDown={noSubmit} onChange={(e) => setFilters((f) => ({ ...f, [c.i]: e.target.value }))} placeholder="Filter" aria-label={`Filter ${c.label}`} className="w-full min-w-12 rounded-[4px] border border-[#cdd8e4] bg-white px-1.5 py-0.5 text-[11px] font-normal" /> : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.key} className={clsx("even:bg-[#f1eff9] hover:bg-[#e0effb]", r.className)}>
                {cols.map((c) => (
                  <td key={c.key} className={clsx("border-r border-b border-[#dce0ea] align-middle text-[#17243b]", pad, c.align === "right" && "text-right tabular-nums", c.align === "center" && "text-center", c.className)}>
                    {r.cells[c.i]}
                  </td>
                ))}
              </tr>
            ))}
            {!visible.length && (
              <tr><td colSpan={cols.length || 1} className="px-2 py-3 text-center text-[12px] text-muted">{rows.length ? "No records match the filters." : empty}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="bg-[#d5ebfa] px-2 py-1.5 text-right text-[12px] text-[#243b53]">
        {visible.length} / {rows.length} records{filtered ? " (filtered)" : ""}{footer ? <> · {footer}</> : null}
      </div>
    </div>
  );
}
