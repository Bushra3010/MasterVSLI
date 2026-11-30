import { DataGrid } from "@/components/data-grid";
import { Bar, EntityBadge, SubTabs } from "@/components/finance-bits";
import { FormActions, FormGrid, FormGroup, RecordEditor, SelectField, TextField } from "@/components/form-sections";
import { Badge, Card, PageHeader } from "@/components/ui";
import { expenseLines, lastMonths, monthOf } from "@/lib/finance";
import { fmtDate, inr } from "@/lib/format";
import { getFinance } from "@/lib/server";
import { getSession } from "@/lib/session";
import { APPROVAL_THRESHOLD, ENTITIES, ENTITY_LABEL, EXPENSE_CATEGORIES } from "@/lib/types-finance";
import { decideExpenseAction, saveFinanceRow } from "../actions";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";

export const metadata = { title: "Budgets & approvals" };

export default async function BudgetsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const [d, me] = await Promise.all([(await getFinance()).load(), getSession()]);
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : monthOf(d.today);
  const lines = expenseLines(d).filter((l) => monthOf(l.date) === month);
  const budgets = d.budgets.filter((b) => b.month === month);
  const rows = budgets.map((b) => {
    const actual = lines.filter((l) => l.entity === b.entity && l.category === b.category).reduce((a, l) => a + l.amount, 0);
    return { b, actual, pct: Number(b.amount) ? (100 * actual) / Number(b.amount) : 0 };
  });
  const unbudgeted = new Map<string, number>();
  for (const l of lines) if (!budgets.some((b) => b.entity === l.entity && b.category === l.category)) unbudgeted.set(`${l.entity}|${l.category}`, (unbudgeted.get(`${l.entity}|${l.category}`) ?? 0) + l.amount);
  const pending = d.expenses.filter((e) => e.status === "pending_approval");
  const decided = d.expenses.filter((e) => e.approved_at && (e.status === "rejected" || Number(e.amount) > APPROVAL_THRESHOLD)).sort((a, b) => (b.approved_at ?? "").localeCompare(a.approved_at ?? "")).slice(0, 10);
  const superAdmin = me?.role === "super_admin";

  return (
    <>
      <PageHeader
        title={FINANCE_TITLE}
        subtitle={`Budgets & approvals — monthly budgets per entity and category against actual spend. Bills over ${inr(APPROVAL_THRESHOLD)} need a super admin's approval before they can be paid.`}
        tabs={<FinanceTabs active="/finance/budgets" />}
      />
      <SubTabs label="Month" className="mb-4" items={lastMonths(d.today, 6).reverse().map((m) => ({ href: `/finance/budgets?month=${m}`, label: m, active: m === month }))} />

      <Card title={`Approval queue (${pending.length})`} bodyClass="p-3">
        <DataGrid
          fileName="approval-queue"
          empty="Nothing waiting for approval"
          footer={<>Waiting {inr(pending.reduce((t, e) => t + Number(e.amount), 0))}</>}
          columns={[
            { key: "date", label: "Date" }, { key: "entity", label: "Entity" }, { key: "desc", label: "Description" }, { key: "payee", label: "Payee" },
            { key: "amount", label: "Amount", align: "right" }, { key: "by", label: "Added by" }, { key: "act", label: "" },
          ]}
          rows={pending.map((e) => ({
            key: e.id,
            values: [e.expense_date, ENTITY_LABEL[e.entity], `${e.description} ${e.category}${e.invoice_no ? ` ${e.invoice_no}` : ""}`, e.payee, Number(e.amount), e.created_by, ""],
            cells: [
              <span key="d" className="whitespace-nowrap">{fmtDate(e.expense_date)}</span>,
              <EntityBadge key="e" entity={e.entity} />,
              <span key="x" className="font-medium">{e.description}<span className="block text-[11px] font-normal text-muted">{e.category}{e.invoice_no ? ` · ${e.invoice_no}` : ""}</span></span>,
              e.payee ?? "—",
              <span key="a" className="font-semibold">{inr(Number(e.amount))}</span>,
              <span key="b" className="text-xs">{e.created_by}</span>,
              superAdmin ? (
                <div key="f" className="flex gap-1">
                  <form action={decideExpenseAction.bind(null, e.id, true)}><button className="btn py-1 text-xs border border-emerald-300 bg-emerald-50 text-emerald-800">Approve</button></form>
                  <form action={decideExpenseAction.bind(null, e.id, false)}><button className="btn py-1 text-xs border border-red-200 bg-red-50 text-red-600">Reject</button></form>
                </div>
              ) : <span key="f" className="text-xs text-muted">Super admin approves</span>,
            ],
          }))}
        />
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title={`Budget vs actual — ${month}`} className="xl:col-span-2">
          <DataGrid
            fileName={`budget-vs-actual-${month}`}
            empty={`No budgets set for ${month}. Add them on the right.`}
            footer={<>Budget {inr(rows.reduce((t, r) => t + Number(r.b.amount), 0))} · Actual {inr(rows.reduce((t, r) => t + r.actual, 0))}</>}
            columns={[
              { key: "entity", label: "Entity" }, { key: "cat", label: "Category" }, { key: "budget", label: "Budget", align: "right" }, { key: "actual", label: "Actual", align: "right" },
              { key: "var", label: "Remaining", align: "right" }, { key: "pct", label: "Used" },
            ]}
            rows={rows.map(({ b, actual, pct }) => ({
              key: b.id,
              values: [ENTITY_LABEL[b.entity], b.category, Number(b.amount), actual, Number(b.amount) - actual, Math.round(pct)],
              cells: [
                <EntityBadge key="e" entity={b.entity} />,
                b.category,
                inr(Number(b.amount)),
                inr(actual),
                <span key="v" className={actual > Number(b.amount) ? "text-red-600" : ""}>{inr(Number(b.amount) - actual)}</span>,
                <span key="p" className="block min-w-32">
                  {pct > 100 ? <Badge tone="red">Over by {inr(actual - Number(b.amount))}</Badge> : pct > 85 ? <Badge tone="amber">{Math.round(pct)}%</Badge> : <Badge tone="green">{Math.round(pct)}%</Badge>}
                  <Bar value={actual} max={Math.max(Number(b.amount), actual)} tone={pct > 100 ? "bg-brand" : pct > 85 ? "bg-amber-500" : "bg-emerald-500"} />
                </span>,
              ],
            }))}
          />
          {unbudgeted.size > 0 && (
            <div className="mt-4 border-t border-line pt-3 text-xs text-muted">
              Spent without a budget: {[...unbudgeted.entries()].map(([k, v]) => `${k.split("|")[1]} (${ENTITY_LABEL[k.split("|")[0] as "mastervlsi"].split(" (")[0]}) ${inr(v)}`).join(" · ")}
            </div>
          )}
        </Card>
        <Card title="Set budgets">
          {budgets.map((b) => (
            <RecordEditor key={b.id} title={`${ENTITY_LABEL[b.entity].split(" (")[0]} · ${b.category}`} meta={inr(Number(b.amount))}>
              <form action={saveFinanceRow.bind(null, "budgets")}>
                <input type="hidden" name="id" value={b.id} />
                <FormGrid cols={1}>
                  <TextField label={`Budget for ${month} (₹)`} name="amount" type="number" value={b.amount} />
                </FormGrid>
                <FormActions><button className="btn-primary">Save</button></FormActions>
              </form>
            </RecordEditor>
          ))}
          <form action={saveFinanceRow.bind(null, "budgets")}>
            <input type="hidden" name="month" value={month} />
            <FormGroup title={`Add a budget for ${month}`} first={!budgets.length}>
              <FormGrid cols={1}>
                <SelectField label="Entity" name="entity" options={ENTITIES.map((e) => [e, ENTITY_LABEL[e]] as const)} />
                <SelectField label="Category" name="category">{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</SelectField>
                <TextField label="Budget (₹)" name="amount" type="number" required />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">+ Budget</button></FormActions>
          </form>
        </Card>
        {decided.length > 0 && (
          <Card title="Recent decisions" className="xl:col-span-3" bodyClass="p-3">
            <DataGrid
              fileName="approval-decisions"
              columns={[{ key: "desc", label: "Description" }, { key: "amount", label: "Amount", align: "right" }, { key: "status", label: "Decision" }, { key: "by", label: "By" }, { key: "on", label: "On" }]}
              rows={decided.map((e) => ({
                key: e.id,
                values: [e.description, Number(e.amount), e.status === "rejected" ? "Rejected" : "Approved", e.approved_by, e.approved_at?.slice(0, 10)],
                cells: [e.description, inr(Number(e.amount)), <Badge key="s" tone={e.status === "rejected" ? "slate" : "green"}>{e.status === "rejected" ? "Rejected" : "Approved"}</Badge>, <span key="b" className="text-xs text-muted">{e.approved_by}</span>, <span key="o" className="text-xs text-muted">{fmtDate(e.approved_at)}</span>],
              }))}
            />
          </Card>
        )}
      </div>
    </>
  );
}
