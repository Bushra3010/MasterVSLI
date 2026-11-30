import Link from "next/link";
import { DataGrid } from "@/components/data-grid";
import { ActionForm } from "@/components/finance-ui";
import { Bar, FIELD, Kpi, RefSelect, SubTabs } from "@/components/finance-bits";
import { FormGrid, FormGroup, SelectField } from "@/components/form-sections";
import { Card, PageHeader } from "@/components/ui";
import { balanceSheet, financialYear, incomeLines, monthOf, sumLines } from "@/lib/finance";
import { fmtDate, inr } from "@/lib/format";
import { getFinance } from "@/lib/server";
import { ENTITIES, ENTITY_LABEL, type Entity } from "@/lib/types-finance";
import { addIncomeAction } from "../actions";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";

export const metadata = { title: "Income" };

const SOURCES: Record<Entity, string> = {
  mastervlsi: "Student fees (from Fees Management) plus any other income recorded here.",
  enrich: "Paid project / service invoices (from Enrich Silicon) plus any other income recorded here.",
  property: "Rent, utilities and maintenance recovered from tenants (from Rental Income).",
};

export default async function IncomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const entity: Entity = ENTITIES.includes(sp.entity as Entity) ? (sp.entity as Entity) : "mastervlsi";
  const d = await (await getFinance()).load();
  const fy = financialYear(d.today);
  const month = monthOf(d.today);
  const lines = incomeLines(d).filter((l) => l.entity === entity).sort((a, b) => b.date.localeCompare(a.date));
  const byCat = new Map<string, number>();
  for (const l of lines.filter((x) => x.date >= fy.from && x.date <= fy.to)) byCat.set(l.category, (byCat.get(l.category) ?? 0) + l.amount);
  const max = Math.max(1, ...byCat.values());
  const refs = balanceSheet(d).filter((r) => r.entity === entity && r.ref.startsWith("account:"));

  return (
    <>
      <PageHeader title={FINANCE_TITLE} subtitle={`Income — ${ENTITY_LABEL[entity]}. ${SOURCES[entity]}`} tabs={<FinanceTabs active="/finance/income" />} />
      <SubTabs label="Entity" className="mb-4" items={ENTITIES.map((e) => ({ href: e === "property" ? "/finance/income?entity=property" : `/finance/income?entity=${e}`, label: ENTITY_LABEL[e], active: entity === e }))} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="This month" value={sumLines(lines, (l) => monthOf(l.date) === month)} tone="green" />
        <Kpi label="Last month" value={sumLines(lines, (l) => monthOf(l.date) === monthOf(new Date(Date.parse(month + "-01") - 86400000).toISOString()))} tone="blue" />
        <Kpi label={`Financial year ${fy.label}`} value={sumLines(lines, (l) => l.date >= fy.from && l.date <= fy.to)} tone="violet" />
        <Kpi label="All time" value={sumLines(lines)} tone="navy" />
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title="Income received" className="xl:col-span-2" bodyClass="p-3">
          <DataGrid
            fileName={`income-${entity}`}
            empty="No income recorded yet"
            footer={<>Received {inr(sumLines(lines.slice(0, 500)))}</>}
            columns={[{ key: "date", label: "Date" }, { key: "source", label: "Source" }, { key: "details", label: "Details" }, { key: "amount", label: "Amount", align: "right" }]}
            rows={lines.slice(0, 500).map((l, i) => ({
              key: String(i),
              values: [l.date, l.category, l.label, l.amount],
              cells: [<span key="d" className="whitespace-nowrap">{fmtDate(l.date)}</span>, <span key="c" className="text-xs">{l.category}</span>, l.label, inr(l.amount)],
            }))}
          />
        </Card>
        <div className="space-y-5">
          <Card title={`By source — FY ${fy.label}`}>
            <ul className="space-y-2 text-sm">
              {[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => <li key={c}><div className="flex justify-between"><span>{c}</span><span className="tabular-nums">{inr(v)}</span></div><Bar value={v} max={max} tone="bg-emerald-500" /></li>)}
              {!byCat.size && <li className="text-muted">Nothing this year yet</li>}
            </ul>
          </Card>
          {entity === "property" ? (
            <Card title="Record rent">
              <p className="text-sm text-muted">Rent is recorded against each tenant so dues and receipts stay correct.</p>
              <Link href="/finance/tenants" className="btn-primary mt-3">Go to tenants</Link>
            </Card>
          ) : (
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
          )}
        </div>
      </div>
    </>
  );
}
