import Link from "@/components/link";
import { Download } from "lucide-react";
import { DataGrid } from "@/components/data-grid";
import { EntityBadge, SubTabs } from "@/components/finance-bits";
import { Badge, Card, PageHeader } from "@/components/ui";
import { expenseLines, financialYear, incomeLines, lastMonths, monthOf, sumLines } from "@/lib/finance";
import { fmtDate, inr } from "@/lib/format";
import { getRepo } from "@/lib/server";
import type { AuditRow } from "@/lib/types";
import { APPROVAL_THRESHOLD, ENTITIES, ENTITY_LABEL, ENTITY_SHORT, EXPENSE_CATEGORIES, EXPENSE_VIEWS } from "@/lib/types-finance";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";
import { isIncome, loadFinance, unifiedLedger, type LedgerRow } from "../ledger";

export const metadata = { title: "Reports & Settings" };

const TABS = { summary: "Summary", daily: "Daily Statement", audit: "Audit History", settings: "Settings" } as const;
type Tab = keyof typeof TABS;
/** Finance-related tables the audit log records. */
const AUDITED = ["finance_entries", "invoices", "payments", "payroll", "vendors", "fin_accounts", "expenses", "fund_payments", "fund_transfers", "recurring_payments", "tenant_payments", "budgets"];
const INCOME_TYPES = { mastervlsi: ["Student fees", "Corporate training", "Workshop", "Consulting", "Placement fee", "Interest", "Other"], enrich: ["Projects & services", "Consulting", "Corporate training", "Interest", "Other"], property: ["Rent", "Maintenance recovered", "Utilities recovered", "Other", "Rental advance (security deposit)"] };

/** One side of the daily statement: party + amount with a total. */
function DayPanel({ title, rows, tone }: { title: string; rows: LedgerRow[]; tone: string }) {
  return (
    <Card title={title} bodyClass="p-0 overflow-x-auto">
      <table className="table">
        <thead><tr><th>Party</th><th>Category</th><th className="text-right">Amount</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td><Link href={r.href} className="font-medium hover:text-brand">{r.party}</Link><div className="mt-0.5 flex items-center gap-1 text-[11px] text-muted"><EntityBadge entity={r.entity} /> {r.source}</div></td>
              <td className="text-xs">{r.category}</td>
              <td className={`text-right font-medium whitespace-nowrap tabular-nums ${tone}`}>{inr(r.amount)}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={3} className="text-center text-muted">Nothing on this day</td></tr>}
          <tr className="font-semibold"><td colSpan={2}>Total</td><td className="text-right tabular-nums">{inr(rows.reduce((a, r) => a + r.amount, 0))}</td></tr>
        </tbody>
      </table>
    </Card>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const tab: Tab = typeof sp.tab === "string" && sp.tab in TABS ? (sp.tab as Tab) : "summary";
  const [{ d, allocations }, audit] = await Promise.all([
    loadFinance(),
    tab === "audit"
      ? getRepo().then((repo) => repo.list<AuditRow>("audit_log", { in: { table_name: AUDITED }, order: { column: "at", ascending: false }, limit: 500 })).catch(() => [] as AuditRow[])
      : Promise.resolve([] as AuditRow[]),
  ]);
  const day = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : d.today;
  const dayRows = tab === "daily" ? unifiedLedger(d, allocations).filter((r) => r.date === day) : [];
  const fy = financialYear(d.today);
  const inc = incomeLines(d);
  const exp = expenseLines(d);
  const months = lastMonths(d.today, 12).filter((m) => m >= fy.from.slice(0, 7));
  const inFy = (l: { date: string }) => l.date >= fy.from && l.date <= fy.to;
  const cats = new Map<string, Map<string, number>>();
  for (const l of exp.filter(inFy)) {
    const m = cats.get(l.category) ?? new Map();
    m.set(l.entity, (m.get(l.entity) ?? 0) + l.amount);
    cats.set(l.category, m);
  }

  return (
    <>
      <PageHeader
        title={FINANCE_TITLE}
        tabs={<FinanceTabs active="/finance/reports" />}
        subtitle={`Reports & Settings — ${TABS[tab]}. Financial year ${fy.label} (April–March). Income is counted when received; expenses on their bill date (pending approvals and rejected bills excluded); payroll is included.`}
        actions={
          <div className="flex flex-wrap gap-2">
            {[["pnl", "P&L by month"], ["income", "Income"], ["expenses", "Expenses"], ["receivables", "Receivables & payables"]].map(([k, l]) => (
              <a key={k} href={`/api/export/finance?type=${k}`} className="btn-ghost text-xs"><Download size={13} /> {l} (Excel)</a>
            ))}
          </div>
        }
      />
      <SubTabs label="Reports & Settings" className="mb-4" items={(Object.keys(TABS) as Tab[]).map((k) => ({ href: `/finance/reports?tab=${k}`, label: TABS[k], active: tab === k }))} />

      {tab === "summary" && (
        <>
      <Card title={`Summary by business — FY ${fy.label}`} bodyClass="p-0 overflow-x-auto">
        <table className="table">
          <thead><tr><th>Business</th><th className="text-right">Income</th><th className="text-right">Expense</th><th className="text-right">Net operating collections</th><th className="text-right">Margin</th></tr></thead>
          <tbody>
            {ENTITIES.map((e) => {
              const i = sumLines(inc, (l) => l.entity === e && inFy(l));
              const x = sumLines(exp, (l) => l.entity === e && inFy(l));
              return <tr key={e}><td><EntityBadge entity={e} /></td><td className="text-right tabular-nums">{inr(i)}</td><td className="text-right tabular-nums">{inr(x)}</td><td className={`text-right font-semibold tabular-nums ${i - x < 0 ? "text-red-600" : "text-emerald-700"}`}>{inr(i - x)}</td><td className="text-right tabular-nums">{i ? `${Math.round((100 * (i - x)) / i)}%` : "—"}</td></tr>;
            })}
            <tr className="font-semibold"><td>Total</td><td className="text-right tabular-nums">{inr(sumLines(inc, inFy))}</td><td className="text-right tabular-nums">{inr(sumLines(exp, inFy))}</td><td className="text-right tabular-nums">{inr(sumLines(inc, inFy) - sumLines(exp, inFy))}</td><td /></tr>
          </tbody>
        </table>
      </Card>

      <Card title="Month by month (all entities)" className="mt-5" bodyClass="p-3">
        <DataGrid
          fileName={`month-by-month-${fy.label}`}
          footer={<>Income {inr(sumLines(inc, (l) => months.includes(monthOf(l.date))))} · Expenses {inr(sumLines(exp, (l) => months.includes(monthOf(l.date))))}</>}
          columns={[
            { key: "month", label: "Month" }, ...ENTITIES.map((e) => ({ key: e, label: `${ENTITY_SHORT[e]} net`, align: "right" as const })),
            { key: "inc", label: "Income", align: "right" }, { key: "exp", label: "Expenses", align: "right" }, { key: "net", label: "Net", align: "right" },
          ]}
          rows={months.map((m) => {
            const i = sumLines(inc, (l) => monthOf(l.date) === m);
            const x = sumLines(exp, (l) => monthOf(l.date) === m);
            const nets = ENTITIES.map((e) => sumLines(inc, (l) => l.entity === e && monthOf(l.date) === m) - sumLines(exp, (l) => l.entity === e && monthOf(l.date) === m));
            return {
              key: m,
              values: [m, ...nets, i, x, i - x],
              cells: [
                <span key="m" className="font-medium">{m}</span>,
                ...nets.map((v, n) => <span key={n} className={v < 0 ? "text-red-600" : ""}>{inr(v)}</span>),
                inr(i),
                inr(x),
                <span key="n" className={`font-semibold ${i - x < 0 ? "text-red-600" : "text-emerald-700"}`}>{inr(i - x)}</span>,
              ],
            };
          })}
        />
      </Card>

      <Card title={`Expenses by category — FY ${fy.label}`} className="mt-5" bodyClass="p-3">
        <DataGrid
          fileName={`expenses-by-category-${fy.label}`}
          footer={<>Total {inr(sumLines(exp, inFy))}</>}
          columns={[{ key: "cat", label: "Category" }, ...ENTITIES.map((e) => ({ key: e, label: ENTITY_SHORT[e], align: "right" as const })), { key: "total", label: "Total", align: "right" }]}
          rows={[...cats.entries()]
            .map(([c, m]) => ({ c, m, total: [...m.values()].reduce((x, y) => x + y, 0) }))
            .sort((a, b) => b.total - a.total)
            .map(({ c, m, total }) => ({
              key: c,
              values: [c, ...ENTITIES.map((e) => m.get(e) ?? ""), total],
              cells: [c, ...ENTITIES.map((e) => (m.get(e) ? inr(m.get(e)!) : "—")), <span key="t" className="font-semibold">{inr(total)}</span>],
            }))}
        />
      </Card>
      <p className="mt-3 text-xs text-muted">Need more detail? <Link href="/finance/receivables" className="underline">Receivables & payables</Link> · <Link href="/finance/accounts" className="underline">Account statements</Link> · <Link href="/finance/budgets" className="underline">Budgets & Approvals</Link></p>
        </>
      )}

      {tab === "daily" && (
        <>
          <form method="get" action="/finance/reports" className="mb-4 flex flex-wrap items-end gap-2 text-[12px]">
            <input type="hidden" name="tab" value="daily" />
            <label className="flex flex-col gap-0.5">Date<input type="date" name="date" defaultValue={day} className="input w-auto py-1 text-[12px]" /></label>
            <button className="btn-primary py-1 text-[12px]">Show</button>
          </form>
          <p className="mb-3 text-sm text-navy">Statement for <b>{fmtDate(day)}</b> — in {inr(dayRows.filter((r) => r.type === "Receipt").reduce((a, r) => a + r.amount, 0))} · out {inr(dayRows.filter((r) => r.type === "Payment").reduce((a, r) => a + r.amount, 0))} · income {inr(dayRows.filter(isIncome).reduce((a, r) => a + r.amount, 0))}</p>
          <div className="grid gap-5 xl:grid-cols-2">
            <DayPanel title="Expense" rows={dayRows.filter((r) => r.type === "Payment")} tone="text-red-600" />
            <DayPanel title="Income" rows={dayRows.filter((r) => r.type === "Receipt")} tone="text-emerald-700" />
          </div>
        </>
      )}

      {tab === "audit" && (
        <Card title={`Audit history (${audit.length})`} bodyClass="p-3">
          <DataGrid
            fileName="finance-audit-history"
            minWidth="min-w-[56rem]"
            empty="No finance changes in the audit log yet"
            columns={[{ key: "at", label: "When" }, { key: "who", label: "Who" }, { key: "table", label: "Record type" }, { key: "action", label: "Action" }, { key: "id", label: "Record" }, { key: "change", label: "Change" }]}
            rows={audit.map((r) => {
              const what = r.changes ? Object.entries(r.changes).filter(([k]) => !/^(id|created_at)$/.test(k)).slice(0, 6).map(([k, v]) => `${k}: ${v !== null && typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" · ") : "";
              return {
                key: String(r.id),
                values: [r.at, r.user_email, r.table_name, r.action, r.record_id, what],
                cells: [
                  <span key="a" className="whitespace-nowrap">{fmtDate(r.at)} <span className="text-[11px] text-muted">{r.at.slice(11, 16)}</span></span>,
                  <span key="w" className="text-xs">{r.user_email ?? ""}</span>,
                  <Badge key="t" tone="slate">{r.table_name.replace(/_/g, " ")}</Badge>,
                  <Badge key="x" tone={r.action === "delete" ? "red" : r.action === "insert" ? "green" : "blue"}>{r.action}</Badge>,
                  <span key="i" className="font-mono text-[11px]">{r.record_id ?? ""}</span>,
                  <span key="c" className="block max-w-xl text-xs text-muted">{what}</span>,
                ],
              };
            })}
          />
          <p className="mt-2 text-[11px] text-muted">Shows what the audit log records for finance tables (fees received, other income and cash book, invoices, payroll, vendors and any finance table the database audits).</p>
        </Card>
      )}

      {tab === "settings" && (
        <div className="grid gap-5 xl:grid-cols-3">
          <Card title="Expense categories">
            <ul className="space-y-1 text-sm">{EXPENSE_CATEGORIES.map((c) => <li key={c}><Link href={`/finance/expenses?tab=${encodeURIComponent(c)}`} className="hover:text-brand">{c}</Link></li>)}</ul>
          </Card>
          <Card title="Income types by business">
            {ENTITIES.map((e) => (
              <div key={e} className="mb-3 last:mb-0">
                <div className="mb-1"><EntityBadge entity={e} /></div>
                <div className="flex flex-wrap gap-1">{INCOME_TYPES[e].map((c) => <Badge key={c} tone="slate">{c}</Badge>)}</div>
              </div>
            ))}
          </Card>
          <Card title="Expense views, accounts & approvals">
            <dl className="space-y-2 text-sm">
              <div><dt className="text-muted">Expense views</dt><dd>{Object.values(EXPENSE_VIEWS).map((v) => v.label).join(" · ")}</dd></div>
              <div><dt className="text-muted">Businesses</dt><dd>{ENTITIES.map((e) => ENTITY_LABEL[e]).join(" · ")}</dd></div>
              <div><dt className="text-muted">Account types</dt><dd>Bank · Cash · UPI · Wallet, plus rent and student-fee collections not yet banked</dd></div>
              <div><dt className="text-muted">Approval limit</dt><dd>Bills over {inr(APPROVAL_THRESHOLD)} wait for a super admin</dd></div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/finance/budgets" className="btn-ghost text-xs">Budgets & Approvals</Link>
              <Link href="/finance/accounts#add-account" className="btn-ghost text-xs">Manage accounts</Link>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
