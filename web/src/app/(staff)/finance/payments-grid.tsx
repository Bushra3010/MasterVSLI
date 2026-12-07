import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { EntityBadge } from "@/components/finance-bits";
import { fmtDate, inr } from "@/lib/format";
import { ENTITY_SHORT } from "@/lib/types-finance";
import { signed, type LedgerRow } from "./ledger";

/**
 * The ERP 360 payments grid: Date · Party / Business · Category · Vendor · Sub-vendor · Mode · Account · Amount · Proof · Action,
 * with "N records · Net ₹…" in the footer. Action opens the record where the payment was entered (we don't reverse payments here).
 */
export function PaymentsGrid({ rows, fileName, empty = "No payments yet", limit = 800 }: { rows: LedgerRow[]; fileName: string; empty?: string; limit?: number }) {
  const shown = rows.slice(0, limit);
  const net = shown.reduce((t, r) => t + signed(r), 0);
  return (
    <DataGrid
      fileName={fileName}
      minWidth="min-w-[74rem]"
      empty={empty}
      footer={<>Net {net < 0 ? "−" : ""}{inr(Math.abs(net))}{rows.length > shown.length ? ` · showing latest ${shown.length} of ${rows.length}` : ""}</>}
      columns={[
        { key: "date", label: "Date" }, { key: "party", label: "Party / Business" }, { key: "cat", label: "Category" }, { key: "vendor", label: "Vendor" },
        { key: "sub", label: "Sub-vendor" }, { key: "mode", label: "Mode" }, { key: "account", label: "Account" }, { key: "amount", label: "Amount", align: "right" },
        { key: "proof", label: "Proof" }, { key: "act", label: "Action" },
      ]}
      rows={shown.map((r) => ({
        key: r.key,
        values: [r.date, `${r.party} ${ENTITY_SHORT[r.entity]} ${r.source}`, r.category, r.vendor, r.sub, r.mode, r.account, signed(r), r.proof ? "View" : "", r.reference],
        cells: [
          <span key="d" className="whitespace-nowrap">{fmtDate(r.date)}</span>,
          <span key="p" className="block min-w-40">
            <span className="font-medium">{r.party}</span>
            <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted"><EntityBadge entity={r.entity} /> {r.source}</span>
          </span>,
          <span key="c" className="text-xs">{r.category}</span>,
          r.vendor,
          r.sub,
          r.mode,
          <span key="a" className="text-xs">{r.account}</span>,
          <span key="m" className={`font-medium whitespace-nowrap ${r.type === "Receipt" ? "text-emerald-700" : "text-red-600"}`}>{r.type === "Receipt" ? "+" : "−"} {inr(r.amount)}</span>,
          r.proof ? <Link key="v" href={r.proof.href} className="text-xs text-navy underline hover:text-brand">{r.proof.label}</Link> : <span key="v" className="text-xs text-muted">—</span>,
          <span key="x" className="whitespace-nowrap">
            <Link href={r.href} className="text-xs font-medium text-navy underline hover:text-brand">Open</Link>
            {r.reference && <span className="ml-1 font-mono text-[10px] text-muted">{r.reference}</span>}
          </span>,
        ],
      }))}
    />
  );
}
