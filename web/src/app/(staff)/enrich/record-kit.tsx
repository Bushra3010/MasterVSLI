import type { ReactNode } from "react";
import { TabLink } from "@/components/record-tabs";

/** Small building blocks shared by the ERP 360 record pages of Enrich Silicon and Placements. */

export const dash = <span className="text-slate-300">—</span>;
export const v = (x: ReactNode) => (x === null || x === undefined || x === "" ? dash : x);

/** "Field | Details | Field | Details" table, as on the ERP 360 overview. */
export function FieldTable({ rows }: { rows: [string, ReactNode][] }) {
  const pairs: [string, ReactNode][][] = [];
  for (let i = 0; i < rows.length; i += 2) pairs.push(rows.slice(i, i + 2));
  return (
    <div className="overflow-x-auto">
      <table className="grid-edit min-w-[40rem] text-[13px]">
        <thead><tr><th className="w-[18%]">Field</th><th>Details</th><th className="w-[18%]">Field</th><th>Details</th></tr></thead>
        <tbody>
          {pairs.map((p, i) => (
            <tr key={i}>
              {p.map(([k, val]) => [<td key={`${k}-k`} className="px-2 py-1.5 text-[#475569]">{k}</td>, <td key={`${k}-v`} className="px-2 py-1.5 text-[#17243b]">{v(val)}</td>])}
              {p.length === 1 && <><td className="px-2 py-1.5">{dash}</td><td className="px-2 py-1.5">{dash}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One overview block with its "Open / edit" jump to the tab. */
export function Block({ title, to, children }: { title: string; to?: string; children: ReactNode }) {
  return (
    <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
      <header className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold text-[#23354b]">{title}</h3>
        {to && <TabLink to={to}>Open / edit</TabLink>}
      </header>
      {children}
    </section>
  );
}

/** A plain register table (Excel-style), with an empty-state row. */
export function Register({ head, rows, empty, min = "36rem" }: { head: string[]; rows: ReactNode[][]; empty: string; min?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="grid-edit text-[13px]" style={{ minWidth: min }}>
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="px-2 py-1.5">{v(c)}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={head.length} className="px-2 py-2 text-muted">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** A record tab's main panel. */
export function Panel({ title, children, actions }: { title: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="rounded-[9px] border border-[#dce4ed] bg-white p-4 shadow-sm">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold text-[#23354b]">{title}</h2>
        {actions}
      </header>
      {children}
    </section>
  );
}

/** Compact summary cards at the top of an Overview tab. */
export function Tiles({ items }: { items: [string, ReactNode, ("green" | "amber" | "red" | "blue")?][] }) {
  const tone = { green: "text-emerald-700", amber: "text-amber-700", red: "text-red-600", blue: "text-sky-700" };
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {items.map(([label, value, t]) => (
        <div key={label} className="rounded-[9px] border border-[#dce4ed] bg-white px-3 py-2 shadow-sm">
          <div className="text-[11px] text-muted">{label}</div>
          <div className={`text-lg font-semibold tabular-nums ${t ? tone[t] : "text-[#23354b]"}`}>{value}</div>
        </div>
      ))}
    </div>
  );
}

/** A form that adds a row below a register. */
export const AddForm = ({ children }: { children: ReactNode }) => <div className="mt-3 border-t border-[#dce4ed] pt-3">{children}</div>;

/** A dated history list (newest first). */
export function Timeline({ items, empty = "No history yet." }: { items: { at: string; when: string; text: ReactNode }[]; empty?: string }) {
  const sorted = [...items].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <ol className="space-y-1.5 text-[13px]">
      {sorted.map((x, i) => (
        <li key={i} className="flex gap-3 border-b border-[#eef2f6] pb-1.5 last:border-0">
          <span className="w-36 shrink-0 text-[12px] text-muted tabular-nums">{x.when}</span>
          <span className="min-w-0 flex-1">{x.text}</span>
        </li>
      ))}
      {!sorted.length && <li className="text-muted">{empty}</li>}
    </ol>
  );
}
