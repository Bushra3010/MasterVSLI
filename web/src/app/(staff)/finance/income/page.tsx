import Link from "@/components/link";
import { ActionForm } from "@/components/finance-ui";
import { Bar, FIELD, Kpi, RefSelect, SubTabs } from "@/components/finance-bits";
import { FormGrid, FormGroup, SelectField } from "@/components/form-sections";
import { Card, PageHeader } from "@/components/ui";
import { balanceSheet, financialYear, monthOf } from "@/lib/finance";
import { inr } from "@/lib/format";
import { ENTITIES, ENTITY_LABEL, ENTITY_SHORT, type Entity } from "@/lib/types-finance";
import { addIncomeAction } from "../actions";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";
import { isIncome, loadFinance, signed, unifiedLedger, type LedgerRow } from "../ledger";
import { PaymentsGrid } from "../payments-grid";

export const metadata = { title: "Income & Fees" };

const SOURCES: Record<Entity, string> = {
  mastervlsi: "Student fees (from Fees Management) plus any other income recorded here.",
  enrich: "Paid project / service invoices (from Enrich Silicon) plus any other income recorded here.",
  property: "Rent, utilities and maintenance recovered from tenants (from Rental Income).",
};
const TABS = { all: "All", fees: "Student fee", advance: "Rental advance" } as const;
type Tab = keyof typeof TABS;

export default async function IncomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  // Business tabs keep their ?entity= links; the others are ?tab=. No parameter at all shows every business.
  const entity: Entity | null = ENTITIES.includes(sp.entity as Entity) ? (sp.entity as Entity) : null;
  const tab: Tab = !entity && typeof sp.tab === "string" && sp.tab in TABS ? (sp.tab as Tab) : "all";
  const { d, allocations } = await loadFinance();
  const fy = financialYear(d.today);
  const month = monthOf(d.today);
  const lastMonth = monthOf(new Date(Date.parse(month + "-01") - 86400000).toISOString());
  const ledger = unifiedLedger(d, allocations);
  const rows: LedgerRow[] = entity
    ? ledger.filter((r) => isIncome(r) && r.entity === entity)
    : tab === "fees"
      ? ledger.filter((r) => r.kind === "fee")
      : tab === "advance"
        ? ledger.filter((r) => r.kind === "deposit" || r.kind === "refund")
        : ledger.filter(isIncome);
  const sum = (f: (r: LedgerRow) => boolean = () => true) => rows.filter(f).reduce((a, r) => a + signed(r), 0);
  const byCat = new Map<string, number>();
  for (const r of rows.filter((x) => x.date >= fy.from && x.date <= fy.to)) byCat.set(r.category, (byCat.get(r.category) ?? 0) + signed(r));
  const max = Math.max(1, ...byCat.values());
  const refs = entity ? balanceSheet(d).filter((r) => r.entity === entity && r.ref.startsWith("account:")) : [];
  const heading = entity ? ENTITY_LABEL[entity] : tab === "all" ? "All businesses" : TABS[tab];
  const note = entity
    ? SOURCES[entity]
    : tab === "fees"
      ? "Every student fee received, with the vendor / sub-vendor who collected it."
      : tab === "advance"
        ? "Security deposits (rental advances) received from tenants and refunded on exit. Held, not counted as income."
        : "Every receipt counted as income: student fees, invoices, other income and rent.";

  return (
    <>
      <PageHeader title={FINANCE_TITLE} subtitle={`Income & Fees — ${heading}. ${note}`} tabs={<FinanceTabs active="/finance/income" />} />
      <SubTabs
        label="Income"
        className="mb-4"
        items={[
          { href: "/finance/income?tab=all", label: TABS.all, active: !entity && tab === "all" },
          ...ENTITIES.map((e) => ({ href: `/finance/income?entity=${e}`, label: e === "property" ? "Rental" : ENTITY_SHORT[e], active: entity === e })),
          { href: "/finance/income?tab=fees", label: TABS.fees, active: tab === "fees" },
          { href: "/finance/income?tab=advance", label: TABS.advance, active: tab === "advance" },
        ]}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={tab === "advance" ? "Net held this month" : "This month"} value={sum((r) => monthOf(r.date) === month)} tone="green" />
        <Kpi label="Last month" value={sum((r) => monthOf(r.date) === lastMonth)} tone="blue" />
        <Kpi label={`Financial year ${fy.label}`} value={sum((r) => r.date >= fy.from && r.date <= fy.to)} tone="violet" />
        <Kpi label={tab === "advance" ? "Held now (all time)" : "All time"} value={sum()} tone="navy" />
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title={tab === "advance" ? "Rental advances" : "Income received"} className="xl:col-span-2" bodyClass="p-3">
          <PaymentsGrid rows={rows} fileName={`income-${entity ?? tab}`} empty="No income recorded yet" />
        </Card>
        <div className="space-y-5">
          <Card title={`By source — FY ${fy.label}`}>
            <ul className="space-y-2 text-sm">
              {[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => <li key={c}><div className="flex justify-between"><span>{c}</span><span className="tabular-nums">{inr(v)}</span></div><Bar value={Math.max(0, v)} max={max} tone="bg-emerald-500" /></li>)}
              {!byCat.size && <li className="text-muted">Nothing this year yet</li>}
            </ul>
          </Card>
          {entity === "mastervlsi" || entity === "enrich" ? (
            <div id="record-income">
              <Card title="Record other income">
                <ActionForm action={addIncomeAction} submit="Save income" className="">
                  <input type="hidden" name="entity" value={entity} />
                  <FormGroup title="Income details" first>
                    <FormGrid cols={2}>
                      <SelectField id="category" label="Type" name="category">{(entity === "enrich" ? ["Projects & services", "Consulting", "Corporate training", "Interest", "Other"] : ["Corporate training", "Workshop", "Consulting", "Placement fee", "Interest", "Other"]).map((c) => <option key={c}>{c}</option>)}</SelectField>
                      <FIELD label="Amount (₹) *" name="amount" type="number" required min={1} />
                      <FIELD label="Date" name="entry_date" type="date" defaultValue={d.today} />
                    </FormGrid>
                  </FormGroup>
                  <FormGroup title="Payment">
                    <FormGrid cols={2}>
                      <RefSelect name="account" label="Received into" options={refs} />
                      <FIELD label="Reference" name="reference" />
                      <FIELD label="Note" name="note" wide />
                    </FormGrid>
                  </FormGroup>
                </ActionForm>
              </Card>
            </div>
          ) : (
            <Card title="Record income">
              <ul className="space-y-2 text-sm">
                <li><Link href="/finance/income?entity=mastervlsi#record-income" className="text-navy underline">Other income — MasterVLSI</Link> <span className="text-muted">(training, workshops, consulting…)</span></li>
                <li><Link href="/finance/income?entity=enrich#record-income" className="text-navy underline">Other income — Enrich Silicon</Link></li>
                <li><Link href="/fees" className="text-navy underline">Student fees</Link> <span className="text-muted">are recorded in Fees Management</span></li>
                <li><Link href="/finance/tenants" className="text-navy underline">Rent and rental advances</Link> <span className="text-muted">are recorded against each tenant</span></li>
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
