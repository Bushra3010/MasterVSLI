import { Plus, Repeat } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { ActionForm } from "@/components/finance-ui";
import { Bar, EntityBadge, FIELD, Kpi, SubTabs } from "@/components/finance-bits";
import { CheckField, FormActions, FormGrid, FormGroup, RecordEditor, SelectField, TextField } from "@/components/form-sections";
import { Badge, Card, PageHeader } from "@/components/ui";
import { expenseLines, monthOf, refLabel, sumLines } from "@/lib/finance";
import { fmtDate, inr, titleCase } from "@/lib/format";
import { getSession } from "@/lib/session";
import { APPROVAL_THRESHOLD, ENTITIES, ENTITY_LABEL, EXPENSE_CATEGORIES, EXPENSE_VIEWS, type Entity } from "@/lib/types-finance";
import { addExpenseAction, decideExpenseAction, generateRecurringAction, saveFinanceRow } from "../actions";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";
import { loadFinance, unifiedLedger } from "../ledger";

export const metadata = { title: "Expenditure" };

const FREQUENCIES = [["monthly", "Monthly"], ["quarterly", "Quarterly"], ["yearly", "Yearly"]] as const;

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const viewKey = typeof sp.view === "string" && EXPENSE_VIEWS[sp.view] ? sp.view : "all";
  const view = EXPENSE_VIEWS[viewKey];
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : "";
  const status = typeof sp.status === "string" ? sp.status : "";
  const [{ d, allocations }, me] = await Promise.all([loadFinance(), getSession()]);
  const superAdmin = me?.role === "super_admin";
  // Category sub-tab (?tab=<category>); "All" when absent. Combines with the business view (?view=), month and status.
  const usedCats = new Set([...d.expenses.map((e) => e.category), ...expenseLines(d).map((l) => l.category)]);
  const catTabs = [...EXPENSE_CATEGORIES.filter((c) => usedCats.has(c)), ...[...usedCats].filter((c) => !(EXPENSE_CATEGORIES as readonly string[]).includes(c)).sort()];
  const tab = typeof sp.tab === "string" && catTabs.includes(sp.tab) ? sp.tab : "";

  const match = (entity: Entity, category: string) => (!view.entity || entity === view.entity) && (!view.categories || view.categories.includes(category)) && (!tab || category === tab);
  const rows = d.expenses.filter((e) => match(e.entity, e.category) && (!month || monthOf(e.expense_date) === month) && (!status || e.status === status));
  // Payroll and cash-book spends are expenses too; they have no bill, so they show only when no bill status is picked.
  const other = status
    ? []
    : unifiedLedger(d, allocations).filter((r) => (r.kind === "payroll" || r.kind === "expense" || r.kind === "settlement") && match(r.entity, r.category) && (!month || monthOf(r.date) === month));
  const paidFrom = (id: string) => {
    const pays = d.fundPayments.filter((p) => p.expense_id === id);
    const src = d.sources.filter((s) => pays.some((p) => p.id === s.payment_id));
    return { mode: src.length > 1 ? "Multi-source" : pays.length ? "Paid" : "", account: [...new Set(src.map((s) => refLabel(s.source_ref, d.accounts)))].join(" + ") };
  };
  const vendorOf = (id?: string | null) => {
    const v = d.vendors.find((x) => x.id === id);
    const parent = v?.parent_id ? d.vendors.find((x) => x.id === v.parent_id) : undefined;
    return parent ? { vendor: parent.name, sub: v!.name } : { vendor: v?.name ?? "", sub: "" };
  };
  const lines = expenseLines(d).filter((l) => match(l.entity, l.category));
  const thisMonth = monthOf(d.today);
  const monthTotal = sumLines(lines, (l) => monthOf(l.date) === thisMonth);
  const pending = d.expenses.filter((e) => e.status === "pending_approval" && match(e.entity, e.category));
  const unpaid = d.expenses.filter((e) => e.status === "approved" && match(e.entity, e.category));
  const byCat = new Map<string, number>();
  for (const l of lines.filter((x) => monthOf(x.date) === thisMonth)) byCat.set(l.category, (byCat.get(l.category) ?? 0) + l.amount);
  const maxCat = Math.max(1, ...byCat.values());
  const vendorName = new Map(d.vendors.map((v) => [v.id, v.name]));
  const months = [...new Set(d.expenses.map((e) => monthOf(e.expense_date)))].sort().reverse().slice(0, 6);
  const q = (k: string, v: string) => { const p = new URLSearchParams({ view: viewKey, ...(tab ? { tab } : {}), ...(month ? { month } : {}), ...(status ? { status } : {}) }); if (v) p.set(k, v); else p.delete(k); return `/finance/expenses?${p}`; };

  return (
    <>
      <PageHeader
        title={FINANCE_TITLE}
        subtitle={`Expenditure — ${tab || "All"}${viewKey !== "all" ? ` · ${view.label}` : ""}. Every bill and spend across MasterVLSI, Enrich Silicon and the rental property. Pay any bill from one or several accounts.`}
        tabs={<FinanceTabs active="/finance/expenses" />}
        actions={<Link href="/finance/budgets" className="btn-ghost">Budgets & Approvals</Link>}
      />
      <SubTabs label="Expense categories" className="mb-2" items={[{ href: q("tab", ""), label: "All", active: !tab }, ...catTabs.map((c) => ({ href: q("tab", c), label: c, active: tab === c }))]} />
      <SubTabs label="Expense views" className="mb-4" items={Object.entries(EXPENSE_VIEWS).map(([k, v]) => ({ href: tab ? `/finance/expenses?view=${k}&tab=${encodeURIComponent(tab)}` : `/finance/expenses?view=${k}`, label: v.label, active: k === viewKey }))} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Spent this month" value={monthTotal} tone="red" hint="includes payroll" />
        <Kpi label="Waiting for approval" value={pending.reduce((a, e) => a + Number(e.amount), 0)} tone="amber" hint={`${pending.length} bill(s) over ${inr(APPROVAL_THRESHOLD)}`} />
        <Kpi label="Approved, not yet paid" value={unpaid.reduce((a, e) => a + Number(e.amount) - Number(e.paid_amount), 0)} tone="violet" hint={`${unpaid.length} bill(s)`} />
        <Kpi label="Recurring per month (approx.)" value={d.recurring.filter((r) => r.active && match(r.entity, r.category)).reduce((a, r) => a + Number(r.amount) / (r.frequency === "monthly" ? 1 : r.frequency === "quarterly" ? 3 : 12), 0)} tone="blue" />
      </div>

      {pending.length > 0 && (
        <Card title={`Waiting for approval (${pending.length})`} className="mt-5" bodyClass="p-3">
          <DataGrid
            fileName="expenses-waiting-approval"
            footer={<>Waiting {inr(pending.reduce((t, e) => t + Number(e.amount), 0))}</>}
            columns={[
              { key: "date", label: "Date" }, { key: "entity", label: "Entity" }, { key: "desc", label: "Description" }, { key: "payee", label: "Payee" },
              { key: "amount", label: "Amount", align: "right" }, { key: "by", label: "Added by" }, { key: "act", label: "" },
            ]}
            rows={pending.map((e) => ({
              key: e.id,
              values: [e.expense_date, ENTITY_LABEL[e.entity], `${e.description} ${e.category}`, e.payee ?? vendorName.get(e.vendor_id ?? "") ?? "", Number(e.amount), e.created_by, ""],
              cells: [
                <span key="d" className="whitespace-nowrap">{fmtDate(e.expense_date)}</span>,
                <EntityBadge key="e" entity={e.entity} />,
                <span key="x" className="font-medium">{e.description}<span className="block text-[11px] font-normal text-muted">{e.category}</span></span>,
                e.payee ?? vendorName.get(e.vendor_id ?? "") ?? "—",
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
      )}

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card
          title="Expenses"
          className="xl:col-span-2"
          bodyClass="p-3"
          actions={
            <div className="flex flex-wrap gap-1">
              <SubTabs label="Month" items={[{ href: q("month", ""), label: "All", active: !month }, ...months.map((m) => ({ href: q("month", m), label: m, active: month === m }))]} />
              <SubTabs label="Payment status" items={["approved", "paid"].map((s) => ({ href: q("status", status === s ? "" : s), label: s === "approved" ? "Unpaid" : "Paid", active: status === s }))} />
            </div>
          }
        >
          <DataGrid
            fileName={`expenses-${viewKey}${tab ? `-${tab}` : ""}`}
            minWidth="min-w-[74rem]"
            empty="No expenses here"
            footer={<>Net −{inr(rows.reduce((t, e) => t + Number(e.amount), 0) + other.reduce((t, r) => t + r.amount, 0))} · Bills paid {inr(rows.reduce((t, e) => t + Number(e.paid_amount), 0))} · Unpaid {inr(rows.filter((e) => e.status === "approved").reduce((t, e) => t + Number(e.amount) - Number(e.paid_amount), 0))}</>}
            columns={[
              { key: "date", label: "Date" }, { key: "party", label: "Party / Business" }, { key: "cat", label: "Category" }, { key: "vendor", label: "Vendor" },
              { key: "sub", label: "Sub-vendor" }, { key: "mode", label: "Mode" }, { key: "account", label: "Account" }, { key: "amount", label: "Amount", align: "right" },
              { key: "proof", label: "Proof" }, { key: "act", label: "Action" },
            ]}
            rows={[
              ...rows.slice(0, 500).map((e) => {
                const st = e.status === "approved" ? "Unpaid" : titleCase(e.status);
                const v = vendorOf(e.vendor_id);
                const paid = paidFrom(e.id);
                const payee = e.payee || v.sub || v.vendor;
                return {
                  key: e.id,
                  date: e.expense_date,
                  values: [e.expense_date, `${e.description} ${payee} ${ENTITY_LABEL[e.entity]} ${st}${e.recurring_id ? " Recurring" : ""}`, e.category, v.vendor, v.sub, paid.mode, paid.account, -Number(e.amount), e.invoice_no ? `Invoice ${e.invoice_no}` : "", st],
                  cells: [
                    <span key="d" className="whitespace-nowrap">{fmtDate(e.expense_date)}</span>,
                    <span key="x" className="block min-w-48"><span className="font-medium">{e.description}</span> <Badge tone={e.status === "paid" ? "green" : e.status === "approved" ? "violet" : e.status === "rejected" ? "slate" : "amber"}>{st}</Badge>{e.recurring_id && <> <Badge tone="blue">Recurring</Badge></>}<span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted"><EntityBadge entity={e.entity} /> {payee || "—"}</span></span>,
                    <span key="c" className="text-xs">{e.category}</span>,
                    v.vendor,
                    v.sub,
                    paid.mode,
                    <span key="ac" className="text-xs">{paid.account}</span>,
                    <span key="a" className="font-medium whitespace-nowrap text-red-600">− {inr(Number(e.amount))}{Number(e.paid_amount) > 0 && Number(e.paid_amount) < Number(e.amount) && <span className="block text-[11px] font-normal text-muted">paid {inr(Number(e.paid_amount))}</span>}</span>,
                    e.invoice_no ? <span key="v" className="text-[11px] text-muted">Invoice {e.invoice_no}</span> : <span key="v" className="text-xs text-muted">—</span>,
                    e.status === "approved" ? <Link key="l" href={`/finance/pay?expense=${e.id}`} className="text-xs font-medium text-navy underline">Pay</Link> : <span key="l" className="text-xs text-muted">{st}</span>,
                  ],
                };
              }),
              ...other.slice(0, 500).map((r) => ({
                key: r.key,
                date: r.date,
                values: [r.date, `${r.party} ${ENTITY_LABEL[r.entity]} ${r.source}`, r.category, r.vendor, r.sub, r.mode, r.account, -r.amount, "", r.reference],
                cells: [
                  <span key="d" className="whitespace-nowrap">{fmtDate(r.date)}</span>,
                  <span key="x" className="block min-w-48"><span className="font-medium">{r.party}</span><span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted"><EntityBadge entity={r.entity} /> {r.source}</span></span>,
                  <span key="c" className="text-xs">{r.category}</span>,
                  r.vendor,
                  r.sub,
                  r.mode,
                  <span key="ac" className="text-xs">{r.account}</span>,
                  <span key="a" className="font-medium whitespace-nowrap text-red-600">− {inr(r.amount)}</span>,
                  <span key="v" className="text-xs text-muted">—</span>,
                  <Link key="l" href={r.href} className="text-xs font-medium text-navy underline">Open</Link>,
                ],
              })),
            ].sort((x, y) => y.date.localeCompare(x.date))}
          />
        </Card>

        <div className="space-y-5">
          <Card title="Record expense / bill" icon={<Plus size={15} />}>
            <ActionForm action={addExpenseAction} submit="Save expense" className="">
              <FormGroup title="Bill details" first>
                <FormGrid cols={2}>
                  <SelectField id="entity" label="Entity *" name="entity" value={view.entity ?? "mastervlsi"} options={ENTITIES.map((e) => [e, ENTITY_LABEL[e]] as const)} />
                  <SelectField id="category" label="Category *" name="category" value={view.categories?.[0] ?? "Office & operational"}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</SelectField>
                  <FIELD label="Description *" name="description" required placeholder="e.g. Electrical wiring — lab" wide />
                  <FIELD label="Amount (₹) *" name="amount" type="number" required min={1} />
                  <FIELD label="Date" name="expense_date" type="date" defaultValue={d.today} />
                </FormGrid>
              </FormGroup>
              <FormGroup title="Payee & invoice">
                <FormGrid cols={2}>
                  <SelectField id="vendor_id" label="Vendor" name="vendor_id" blank="— (type payee below)" options={d.vendors.map((v) => [v.id, v.name] as const)} wide />
                  <FIELD label="Payee" name="payee" placeholder="ABC Electricals" wide />
                  <FIELD label="Invoice no." name="invoice_no" />
                  <FIELD label="Pay by" name="due_date" type="date" />
                  <SelectField id="unit_id" label="Home (property expenses)" name="unit_id" blank options={d.units.map((u) => [u.id, u.code] as const)} wide />
                </FormGrid>
              </FormGroup>
              <p className="mt-3 text-[11px] text-muted">Bills over {inr(APPROVAL_THRESHOLD)} wait for a super admin&apos;s approval{superAdmin ? " (yours are approved straight away)" : ""}.</p>
            </ActionForm>
          </Card>

          <Card title="This month by category">
            <ul className="space-y-2 text-sm">
              {[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => (
                <li key={c}><div className="flex justify-between"><span>{c}</span><span className="tabular-nums">{inr(v)}</span></div><Bar value={v} max={maxCat} tone="bg-red-500" /></li>
              ))}
              {!byCat.size && <li className="text-muted">Nothing spent yet this month</li>}
            </ul>
          </Card>
        </div>

        <Card
          title="Recurring payments"
          icon={<Repeat size={15} />}
          className="xl:col-span-3"
          actions={
            <form action={async () => { "use server"; await generateRecurringAction(); }}>
              <button className="btn-ghost py-1 text-xs">Create bills that are due now</button>
            </form>
          }
        >
          {d.recurring.filter((r) => match(r.entity, r.category)).map((r) => (
            <RecordEditor
              key={r.id}
              title={r.description}
              meta={`${ENTITY_LABEL[r.entity].split(" (")[0]} · ${r.category} · ${inr(Number(r.amount))} ${r.frequency} · next due ${fmtDate(r.next_due)}`}
              badge={!r.active && <Badge tone="slate">Inactive</Badge>}
            >
              <form action={saveFinanceRow.bind(null, "recurring_payments")}>
                <input type="hidden" name="id" value={r.id} />
                <FormGroup title="Payment" first>
                  <FormGrid cols={4}>
                    <SelectField label="Entity" name="entity" value={r.entity} options={ENTITIES.map((e) => [e, ENTITY_LABEL[e].split(" (")[0]] as const)} />
                    <SelectField label="Category" name="category" value={r.category}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</SelectField>
                    <TextField label="Description" name="description" value={r.description} required />
                    <TextField label="Amount (₹)" name="amount" type="number" value={r.amount} required />
                  </FormGrid>
                </FormGroup>
                <FormGroup title="Schedule">
                  <FormGrid cols={4}>
                    <SelectField label="Frequency" name="frequency" value={r.frequency} options={FREQUENCIES} />
                    <TextField label="Next due" name="next_due" type="date" value={r.next_due} required />
                    <CheckField label="Active" name="active" checked={r.active} />
                  </FormGrid>
                </FormGroup>
                <FormActions><button className="btn-primary">Save</button></FormActions>
              </form>
            </RecordEditor>
          ))}
          <form action={saveFinanceRow.bind(null, "recurring_payments")}>
            <FormGroup title="Add a recurring payment">
              <FormGrid cols={4}>
                <SelectField label="Entity" name="entity" value={view.entity ?? "mastervlsi"} options={ENTITIES.map((e) => [e, ENTITY_LABEL[e].split(" (")[0]] as const)} />
                <SelectField label="Category" name="category" value={view.categories?.[0] ?? "Rent / office building"}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</SelectField>
                <TextField label="Description" name="description" required placeholder="e.g. Office rent" />
                <TextField label="Amount (₹)" name="amount" type="number" required />
                <SelectField label="Frequency" name="frequency" options={FREQUENCIES} />
                <TextField label="Next due" name="next_due" type="date" value={d.today} required />
              </FormGrid>
              <input type="hidden" name="active" value="on" />
            </FormGroup>
            <FormActions><button className="btn-primary">+ Add</button></FormActions>
          </form>
          <p className="mt-2 text-xs text-muted">The daily job turns due recurring payments into approved bills automatically; use the button to do it now.</p>
        </Card>
      </div>
    </>
  );
}
