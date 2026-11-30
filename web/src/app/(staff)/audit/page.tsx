import { ShieldCheck } from "lucide-react";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, Empty, ModuleTabs, PageHeader, Stat } from "@/components/ui";
import { getRepo } from "@/lib/server";
import { getSession, isAdmin } from "@/lib/session";
import type { AuditRow } from "@/lib/types";

export const metadata = { title: "Audit log" };

const ist = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const fmt = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

/** Every insert / update / delete on key records, with who made it (admins only). */
export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  const sp = await searchParams;
  const me = await getSession();
  if (!isAdmin(me)) return <><PageHeader title="Audit Log" /><Empty>Only admins can view the audit log.</Empty></>;
  const table = typeof sp.table === "string" ? sp.table : "";
  const rows = (await (await getRepo()).list<AuditRow>("audit_log", { ...(table ? { eq: { table_name: table } } : {}), order: { column: "at", ascending: false }, limit: 300 }));
  const tables = ["students", "payments", "installments", "fee_allocations", "student_access", "staff", "payroll", "finance_entries", "invoices", "issued_letters", "profiles", "terms", "leads", "colleges", "mous", "vendors", "courses", "batches"];
  return (
    <>
      <PageHeader
        title="Audit Log"
        subtitle="Who changed what, and when — recorded automatically by the database for key records."
        tabs={
          <ModuleTabs
            label="Audit log records"
            items={[
              { href: "/audit", label: "All", active: !table },
              ...tables.map((t) => ({ href: `/audit?table=${t}`, label: <span className="capitalize">{t.replace(/_/g, " ")}</span>, active: table === t })),
            ]}
          />
        }
      />
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Changes shown" value={rows.length} />
        <Stat label="Created" value={rows.filter((r) => r.action === "insert").length} tone="green" />
        <Stat label="Updated" value={rows.filter((r) => r.action === "update").length} tone="blue" />
        <Stat label="Deleted" value={rows.filter((r) => r.action === "delete").length} tone="red" />
        <Stat label="People" value={new Set(rows.map((r) => r.user_email ?? "system")).size} />
        <Stat label="Record types" value={new Set(rows.map((r) => r.table_name)).size} tone="amber" />
      </div>
      <Card title={`Latest ${rows.length} changes`} icon={<ShieldCheck size={15} />} bodyClass="p-3">
        <DataGrid
          fileName={`audit-log${table ? `-${table}` : ""}`}
          minWidth="min-w-[52rem]"
          empty="No changes recorded yet."
          columns={[{ key: "w", label: "When" }, { key: "u", label: "Who" }, { key: "r", label: "Record" }, { key: "a", label: "Action" }, { key: "c", label: "Change" }]}
          rows={rows.map((r) => {
            const changes = r.action === "update" && r.changes ? Object.entries(r.changes).slice(0, 6) : [];
            return {
              key: String(r.id),
              values: [r.at, r.user_email ?? "system", `${r.table_name.replace(/_/g, " ")} ${r.record_id ?? ""}`, r.action, r.action === "update" ? changes.map(([k, v]) => `${k}: ${fmt((v as unknown[])[0])} → ${fmt((v as unknown[])[1])}`).join("; ") : r.action === "insert" ? "created" : "deleted"],
              cells: [
                <span key="w" className="whitespace-nowrap text-xs">{ist(r.at)}</span>,
                <span key="u" className="text-xs">{r.user_email ?? "system"}</span>,
                <span key="r" className="text-xs">{r.table_name.replace(/_/g, " ")}<div className="font-mono text-[10px] text-muted">{r.record_id?.slice(0, 12)}</div></span>,
                <Badge key="a" tone={r.action === "delete" ? "red" : r.action === "insert" ? "green" : "blue"}>{r.action}</Badge>,
                <span key="c" className="block max-w-xl text-[11px]">
                  {r.action === "update" && r.changes
                    ? changes.map(([k, v]) => <div key={k}><b className="font-medium">{k}</b>: {fmt((v as unknown[])[0])} → {fmt((v as unknown[])[1])}</div>)
                    : <span className="text-muted">{r.action === "insert" ? "created" : "deleted"}</span>}
                </span>,
              ],
            };
          })}
        />
      </Card>
    </>
  );
}
