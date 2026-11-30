import type { ReactNode } from "react";
import { TabLink } from "@/components/record-tabs";
import { Badge } from "@/components/ui";
import type { AuditRow } from "@/lib/types";

/**
 * Small building blocks shared by the course, lab system and vendor record pages
 * (same look as the college / HR contact records: Field|Details tables, overview blocks, registers).
 */

const dash = <span className="text-slate-300">—</span>;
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
export function Register({ head, rows, empty, min = "40rem" }: { head: string[]; rows: ReactNode[][]; empty: string; min?: string }) {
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

export const Panel = ({ title, children, actions }: { title: ReactNode; children: ReactNode; actions?: ReactNode }) => (
  <section className="rounded-[9px] border border-[#dce4ed] bg-white p-4 shadow-sm">
    <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-[15px] font-bold text-[#23354b]">{title}</h2>
      {actions}
    </header>
    {children}
  </section>
);

/** A form that adds a row for this record, below a register. */
export const AddForm = ({ children }: { children: ReactNode }) => <div className="mt-3 border-t border-[#dce4ed] pt-3">{children}</div>;

/** A small summary card on the overview (title + list of lines). */
export const SummaryCard = ({ title, children }: { title: ReactNode; children: ReactNode }) => (
  <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
    <h3 className="text-[15px] font-bold text-[#23354b]">{title}</h3>
    <ul className="mt-1 space-y-1 text-[13px]">{children}</ul>
  </section>
);

const fmtVal = (x: unknown) => (x === null || x === undefined || x === "" ? "—" : typeof x === "object" ? JSON.stringify(x) : String(x));

/** The audit-log history of a record (who changed what, and when). */
export function AuditRegister({ rows, label }: { rows: (AuditRow & { what?: string })[]; label?: (r: AuditRow) => ReactNode }) {
  return (
    <Register
      head={["When", "Who", "Record", "Action", "Change"]}
      min="48rem"
      empty="No changes recorded yet."
      rows={rows.map((r) => [
        <span key="w" className="whitespace-nowrap text-xs">{new Date(r.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</span>,
        r.user_email ?? "system",
        label ? label(r) : r.table_name.replace(/_/g, " "),
        <Badge key="a" tone={r.action === "delete" ? "red" : r.action === "insert" ? "green" : "blue"}>{r.action}</Badge>,
        <span key="c" className="text-[11px]">
          {r.action === "update" && r.changes
            ? Object.entries(r.changes).slice(0, 6).map(([k, x]) => <span key={k} className="block"><b className="font-medium">{k}</b>: {fmtVal((x as unknown[])?.[0])} → {fmtVal((x as unknown[])?.[1])}</span>)
            : <span className="text-muted">{r.action === "insert" ? "created" : "deleted"}</span>}
        </span>,
      ])}
    />
  );
}
