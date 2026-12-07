import { ArchiveRestore } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { EntityBadge } from "@/components/finance-bits";
import { Badge, Card, PageHeader } from "@/components/ui";
import { fmtDate, inr } from "@/lib/format";
import { getRepo } from "@/lib/server";
import type { AuditRow } from "@/lib/types";
import { ENTITY_LABEL } from "@/lib/types-finance";
import { saveFinanceRow } from "../actions";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";
import { loadFinance } from "../ledger";

export const metadata = { title: "Recovery" };

/** Tables whose deletions the audit log records and that belong to finance. */
const AUDITED = ["finance_entries", "invoices", "payments", "payroll", "vendors", "fin_accounts", "expenses", "fund_payments", "fund_transfers", "recurring_payments", "tenant_payments", "budgets"];

/**
 * What has been switched off, rejected, closed or deleted. Inactive accounts and recurring payments can be restored;
 * the rest is shown read-only because we keep no removal / reversal workflow for it.
 */
export default async function RecoveryPage() {
  const [{ d }, deleted] = await Promise.all([
    loadFinance(),
    getRepo()
      .then((repo) => repo.list<AuditRow>("audit_log", { in: { table_name: AUDITED }, eq: { action: "delete" }, order: { column: "at", ascending: false }, limit: 500 }))
      .catch(() => [] as AuditRow[]),
  ]);
  const accounts = d.accounts.filter((a) => !a.active);
  const recurring = d.recurring.filter((r) => !r.active);
  const rejected = d.expenses.filter((e) => e.status === "rejected");
  const ended = d.tenancies.filter((t) => t.status === "ended");
  const restore = (table: "fin_accounts" | "recurring_payments", id: string) => (
    <form action={saveFinanceRow.bind(null, table)}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value="on" />
      <button className="btn py-1 text-xs border border-emerald-300 bg-emerald-50 text-emerald-800">Restore</button>
    </form>
  );

  return (
    <>
      <PageHeader
        title={FINANCE_TITLE}
        subtitle="Recovery — records switched off, rejected, closed or deleted. Restore inactive accounts and recurring payments; the rest is shown for reference. Vendors can't be deactivated, so none appear here."
        tabs={<FinanceTabs active="/finance/recovery" />}
      />
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title={`Inactive accounts (${accounts.length})`} icon={<ArchiveRestore size={15} />} bodyClass="p-3">
          <DataGrid
            fileName="inactive-accounts"
            empty="No inactive accounts"
            columns={[{ key: "name", label: "Account" }, { key: "entity", label: "Business" }, { key: "kind", label: "Type" }, { key: "act", label: "Action" }]}
            rows={accounts.map((a) => ({
              key: a.id,
              values: [a.name, ENTITY_LABEL[a.entity], a.kind, ""],
              cells: [<span key="n" className="font-medium">{a.name}</span>, <EntityBadge key="e" entity={a.entity} />, <span key="k" className="capitalize">{a.kind}</span>, <span key="r">{restore("fin_accounts", a.id)}</span>],
            }))}
          />
        </Card>
        <Card title={`Inactive recurring payments (${recurring.length})`} icon={<ArchiveRestore size={15} />} bodyClass="p-3">
          <DataGrid
            fileName="inactive-recurring"
            empty="No inactive recurring payments"
            columns={[{ key: "desc", label: "Description" }, { key: "entity", label: "Business" }, { key: "amount", label: "Amount", align: "right" }, { key: "act", label: "Action" }]}
            rows={recurring.map((r) => ({
              key: r.id,
              values: [`${r.description} ${r.category} ${r.frequency}`, ENTITY_LABEL[r.entity], Number(r.amount), ""],
              cells: [<span key="d"><span className="font-medium">{r.description}</span><span className="block text-[11px] text-muted">{r.category} · {r.frequency}</span></span>, <EntityBadge key="e" entity={r.entity} />, inr(Number(r.amount)), <span key="r">{restore("recurring_payments", r.id)}</span>],
            }))}
          />
        </Card>
        <Card title={`Rejected bills (${rejected.length})`} bodyClass="p-3">
          <DataGrid
            fileName="rejected-bills"
            empty="No rejected bills"
            footer={<>Rejected {inr(rejected.reduce((t, e) => t + Number(e.amount), 0))}</>}
            columns={[{ key: "date", label: "Date" }, { key: "desc", label: "Description" }, { key: "amount", label: "Amount", align: "right" }, { key: "by", label: "Rejected by" }]}
            rows={rejected.map((e) => ({
              key: e.id,
              values: [e.expense_date, `${e.description} ${e.payee ?? ""} ${e.category}`, Number(e.amount), e.approved_by],
              cells: [
                <span key="d" className="whitespace-nowrap">{fmtDate(e.expense_date)}</span>,
                <span key="x"><span className="font-medium">{e.description}</span><span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted"><EntityBadge entity={e.entity} /> {e.category}</span></span>,
                inr(Number(e.amount)),
                <span key="b" className="text-xs text-muted">{e.approved_by ?? ""}{e.approved_at ? ` · ${fmtDate(e.approved_at)}` : ""}</span>,
              ],
            }))}
          />
          <p className="mt-2 text-[11px] text-muted">A rejected bill can&apos;t be reopened; record it again on <Link href="/finance/expenses" className="underline">Expenditure</Link> if it is due after all.</p>
        </Card>
        <Card title={`Ended tenancies (${ended.length})`} bodyClass="p-3">
          <DataGrid
            fileName="ended-tenancies"
            empty="No ended tenancies"
            columns={[{ key: "tenant", label: "Tenant" }, { key: "exit", label: "Exit date" }, { key: "refund", label: "Deposit refunded", align: "right" }, { key: "act", label: "Action" }]}
            rows={ended.map((t) => {
              const tenant = d.tenants.find((x) => x.id === t.tenant_id)?.full_name ?? "Tenant";
              const unit = d.units.find((u) => u.id === t.unit_id)?.code ?? "";
              return {
                key: t.id,
                values: [`${tenant} ${unit}`, t.exit_date, Number(t.refund_amount ?? 0), ""],
                cells: [<span key="t"><span className="font-medium">{tenant}</span><span className="block text-[11px] text-muted">{unit}</span></span>, <span key="e" className="whitespace-nowrap">{fmtDate(t.exit_date)}</span>, inr(Number(t.refund_amount ?? 0)), <Link key="a" href={`/finance/tenants/${t.id}`} className="text-xs text-navy underline">Open</Link>],
              };
            })}
          />
        </Card>
        <Card title={`Deleted records (${deleted.length})`} className="xl:col-span-2" bodyClass="p-3">
          <DataGrid
            fileName="deleted-finance-records"
            empty="No deleted finance records in the audit log"
            columns={[{ key: "at", label: "When" }, { key: "who", label: "Who" }, { key: "table", label: "Record type" }, { key: "id", label: "Record" }, { key: "change", label: "What was removed" }]}
            rows={deleted.map((r) => {
              const what = r.changes ? Object.entries(r.changes).filter(([k, v]) => v !== null && v !== "" && !/(_at|^id)$/.test(k)).slice(0, 6).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" · ") : "";
              return {
                key: String(r.id),
                values: [r.at, r.user_email, r.table_name, r.record_id, what],
                cells: [<span key="a" className="whitespace-nowrap">{fmtDate(r.at)}</span>, <span key="w" className="text-xs">{r.user_email ?? ""}</span>, <Badge key="t" tone="slate">{r.table_name.replace(/_/g, " ")}</Badge>, <span key="i" className="font-mono text-[11px]">{r.record_id ?? ""}</span>, <span key="c" className="block max-w-xl text-xs text-muted">{what}</span>],
              };
            })}
          />
          <p className="mt-2 text-[11px] text-muted">Deleted records are read from the audit log and can&apos;t be restored from here. Reversed payments aren&apos;t a separate record type in our books.</p>
        </Card>
      </div>
    </>
  );
}
