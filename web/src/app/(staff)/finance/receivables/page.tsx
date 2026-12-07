import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { EntityBadge, Kpi, SubTabs } from "@/components/finance-bits";
import { Badge, Card, PageHeader } from "@/components/ui";
import { dueBalance, dueTotal, tenancyView, type FinanceData } from "@/lib/finance";
import { addDays, fmtDate, inr } from "@/lib/format";
import { getFinance } from "@/lib/server";
import { ENTITIES, ENTITY_SHORT, type Entity } from "@/lib/types-finance";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";

export const metadata = { title: "Receivable / Payable" };

type Item = { entity: Entity; category: string; party: string; detail: string; total: number; paid: number; due?: string | null; overdue: boolean; href?: string; action: string };

/** The same items as lib/finance receivablesPayables(), with the total and the part already paid. */
function items(d: FinanceData) {
  const today = d.today;
  const receivable: Item[] = [];
  const payable: Item[] = [];
  for (const t of d.tenancies.filter((x) => x.status !== "ended")) {
    const v = tenancyView(d, t);
    for (const r of v.dues.filter((x) => dueBalance(x) > 0))
      receivable.push({ entity: "property", category: "Rent", party: v.tenant.full_name, detail: `${v.unit?.code ?? ""} · ${r.period}`, total: dueTotal(r), paid: Number(r.paid), due: r.due_date, href: `/finance/tenants/${t.id}?tab=rent`, overdue: r.due_date < today, action: "Collect" });
  }
  for (const i of d.installments)
    if (i.status !== "paid") {
      const s = d.students.find((x) => x.id === i.student_id);
      receivable.push({ entity: "mastervlsi", category: "Student fee", party: s?.full_name ?? "Student", detail: `Installment #${i.seq}`, total: Number(i.amount), paid: Number(i.paid_amount), due: i.due_date, href: `/students/${i.student_id}`, overdue: i.due_date < today, action: "Collect" });
    }
  for (const inv of d.invoices)
    if (inv.status === "unpaid")
      receivable.push({ entity: inv.company === "mastervlsi" ? "mastervlsi" : "enrich", category: "Invoice", party: inv.invoice_no, detail: inv.description ?? "", total: Number(inv.amount), paid: 0, due: inv.issue_date, href: `/enrich/invoice/${inv.id}`, overdue: addDays(inv.issue_date, 30) < today, action: "Collect" });
  for (const e of d.expenses)
    if (e.status === "approved" || (e.status === "paid" && Number(e.paid_amount) < Number(e.amount)))
      payable.push({ entity: e.entity, category: e.category, party: e.payee || d.vendors.find((v) => v.id === e.vendor_id)?.name || "Payee", detail: e.description, total: Number(e.amount), paid: Number(e.paid_amount), due: e.due_date ?? e.expense_date, href: `/finance/pay?expense=${e.id}`, overdue: (e.due_date ?? e.expense_date) < today, action: "Pay" });
  for (const b of d.bills)
    if (b.payer === "owner" && b.status === "unpaid")
      payable.push({ entity: "property", category: "Utility", party: b.utility, detail: `${d.units.find((u) => u.id === b.unit_id)?.code ?? ""} · ${b.bill_month}`, total: Number(b.amount), paid: 0, due: `${b.bill_month}-28`, overdue: `${b.bill_month}-28` < today, href: b.tenancy_id ? `/finance/tenants/${b.tenancy_id}?tab=utilities` : undefined, action: "Pay" });
  for (const t of d.tenancies.filter((x) => x.status === "notice"))
    payable.push({ entity: "property", category: "Deposit refund", party: d.tenants.find((x) => x.id === t.tenant_id)?.full_name ?? "Tenant", detail: "Tenant on notice", total: tenancyView(d, t).depositHeld, paid: 0, due: t.exit_date, href: `/finance/tenants/${t.id}?tab=deposit`, overdue: false, action: "Refund" });
  for (const s of d.settlements.filter((x) => x.status === "pending")) {
    payable.push({ entity: s.from_entity, category: "Inter-entity", party: ENTITY_SHORT[s.to_entity], detail: s.reason ?? "", total: Number(s.amount), paid: 0, due: null, href: "/finance/pay#settlements", overdue: false, action: "Settle" });
    receivable.push({ entity: s.to_entity, category: "Inter-entity", party: ENTITY_SHORT[s.from_entity], detail: s.reason ?? "", total: Number(s.amount), paid: 0, due: null, href: "/finance/pay#settlements", overdue: false, action: "Settle" });
  }
  return { receivable, payable };
}

export default async function ReceivablesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const entity = ENTITIES.includes(sp.entity as Entity) ? (sp.entity as Entity) : null;
  const tab = sp.tab === "payable" ? "payable" : "receivable";
  const d = await (await getFinance()).load();
  const all = items(d);
  const list = all[tab].filter((x) => !entity || x.entity === entity).sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.due ?? "").localeCompare(b.due ?? ""));
  const bal = (x: Item) => x.total - x.paid;
  const outstanding = list.reduce((a, x) => a + bal(x), 0);
  const overdue = list.filter((x) => x.overdue).reduce((a, x) => a + bal(x), 0);
  const link = (t: string, e: Entity | null) => `/finance/receivables?${new URLSearchParams({ ...(t === "payable" ? { tab: t } : {}), ...(e ? { entity: e } : {}) })}`;
  const label = tab === "payable" ? "Payable" : "Receivable";

  return (
    <>
      <PageHeader
        title={FINANCE_TITLE}
        subtitle="Receivable / Payable — money to come in (rent, student fees, invoices, inter-entity) and to go out (bills, owner-paid utilities, deposits to refund, inter-entity)."
        tabs={<FinanceTabs active="/finance/receivables" />}
        actions={
          tab === "payable"
            ? <Link href="/finance/expenses" className="btn-primary">+ Add Payable (bill)</Link>
            : <Link href="/enrich" className="btn-primary">+ Add Receivable (invoice)</Link>
        }
      />
      <SubTabs label="Receivable or payable" className="mb-2" items={[{ href: link("receivable", entity), label: "Receivable", active: tab === "receivable" }, { href: link("payable", entity), label: "Payable", active: tab === "payable" }]} />
      <SubTabs
        label="Business"
        className="mb-4"
        items={[{ href: link(tab, null), label: "All businesses", active: !entity }, ...ENTITIES.map((e) => ({ href: link(tab, e), label: ENTITY_SHORT[e], active: entity === e }))]}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Outstanding" value={outstanding} tone={tab === "payable" ? "amber" : "green"} hint={`${list.length} ${label.toLowerCase()} item(s)`} />
        <Kpi label="…of which overdue" value={overdue} tone="red" />
        <Kpi label="Total receivable" value={all.receivable.filter((x) => !entity || x.entity === entity).reduce((a, x) => a + bal(x), 0)} tone="blue" />
        <Kpi label="Total payable" value={all.payable.filter((x) => !entity || x.entity === entity).reduce((a, x) => a + bal(x), 0)} tone="violet" />
      </div>
      <Card title={`${label} (${list.length})`} className="mt-5" bodyClass="p-3">
        <DataGrid
          fileName={tab === "payable" ? "payables" : "receivables"}
          minWidth="min-w-[60rem]"
          empty="Nothing here"
          footer={<>{label} {inr(outstanding)} · Overdue {inr(overdue)}</>}
          columns={[
            { key: "party", label: "Party" }, { key: "cat", label: "Category" }, { key: "total", label: "Total", align: "right" }, { key: "paid", label: "Paid", align: "right" },
            { key: "bal", label: "Balance", align: "right" }, { key: "due", label: "Due date" }, { key: "act", label: "Action" },
          ]}
          rows={list.map((r, i) => ({
            key: String(i),
            values: [`${r.party} ${r.detail} ${ENTITY_SHORT[r.entity]}`, r.category, r.total, r.paid, bal(r), `${r.due ?? ""}${r.overdue ? " Overdue" : ""}`, r.action],
            cells: [
              <span key="p" className="block min-w-48"><span className="font-medium capitalize">{r.party}</span><span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted"><EntityBadge entity={r.entity} /> <span className="max-w-64 truncate">{r.detail}</span></span></span>,
              <span key="k" className="text-xs">{r.category}</span>,
              inr(r.total),
              <span key="pd" className="text-muted">{inr(r.paid)}</span>,
              <span key="b" className="font-semibold">{inr(bal(r))}</span>,
              <span key="d" className="whitespace-nowrap">{r.due ? fmtDate(r.due) : "—"}{r.overdue && <span className="block"><Badge tone="red">Overdue</Badge></span>}</span>,
              r.href ? <Link key="a" href={r.href} className="text-xs font-medium text-navy underline hover:text-brand">{r.action}</Link> : <span key="a" className="text-xs text-muted">—</span>,
            ],
          }))}
        />
      </Card>
    </>
  );
}
