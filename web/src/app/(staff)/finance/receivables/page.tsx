import Link from "next/link";
import { DataGrid } from "@/components/data-grid";
import { EntityBadge, Kpi, SubTabs } from "@/components/finance-bits";
import { Badge, Card, PageHeader } from "@/components/ui";
import { receivablesPayables, type RPItem } from "@/lib/finance";
import { fmtDate, inr } from "@/lib/format";
import { getFinance } from "@/lib/server";
import { ENTITIES, ENTITY_SHORT, type Entity } from "@/lib/types-finance";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";

export const metadata = { title: "Receivables & payables" };

function List({ items, title }: { items: RPItem[]; title: string }) {
  const sorted = [...items].sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.due ?? "").localeCompare(b.due ?? ""));
  return (
    <Card title={`${title} (${items.length})`} bodyClass="p-3">
      <DataGrid
        fileName={title.toLowerCase()}
        empty="Nothing here"
        footer={<>{title === "Payables" ? "Payable" : "Receivable"} {inr(items.reduce((t, x) => t + x.amount, 0))} · Overdue {inr(items.filter((x) => x.overdue).reduce((t, x) => t + x.amount, 0))}</>}
        columns={[{ key: "entity", label: "Entity" }, { key: "type", label: "Type" }, { key: "party", label: "Party" }, { key: "due", label: "Due" }, { key: "amount", label: "Amount", align: "right" }]}
        rows={sorted.map((r, i) => {
          const party = ENTITY_SHORT[r.party as Entity] ?? r.party;
          return {
            key: String(i),
            values: [ENTITY_SHORT[r.entity], r.kind, `${party} ${r.detail}`, `${r.due ?? ""}${r.overdue ? " Overdue" : ""}`, r.amount],
            cells: [
              <EntityBadge key="e" entity={r.entity} />,
              <span key="k" className="text-xs">{r.kind}</span>,
              <span key="p">{r.href ? <Link href={r.href} className="font-medium text-navy hover:text-brand">{party}</Link> : <span className="font-medium">{party}</span>}<span className="block max-w-64 truncate text-[11px] text-muted">{r.detail}</span></span>,
              <span key="d" className="whitespace-nowrap">{r.due ? fmtDate(r.due) : "—"}{r.overdue && <span className="block"><Badge tone="red">Overdue</Badge></span>}</span>,
              <span key="a" className="font-medium">{inr(r.amount)}</span>,
            ],
          };
        })}
      />
    </Card>
  );
}

export default async function ReceivablesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const entity = ENTITIES.includes(sp.entity as Entity) ? (sp.entity as Entity) : null;
  const d = await (await getFinance()).load();
  const { receivables, payables } = receivablesPayables(d);
  const r = receivables.filter((x) => !entity || x.entity === entity);
  const p = payables.filter((x) => !entity || x.entity === entity);
  const sum = (xs: RPItem[], f: (x: RPItem) => boolean = () => true) => xs.filter(f).reduce((a, x) => a + x.amount, 0);
  return (
    <>
      <PageHeader title={FINANCE_TITLE} subtitle="Receivables & payables — money coming in (rent, fees, invoices, inter-entity) and going out (bills, deposits to refund, inter-entity)." tabs={<FinanceTabs active="/finance/receivables" />} />
      <SubTabs
        label="Entity"
        className="mb-4"
        items={[{ href: "/finance/receivables", label: "All entities", active: !entity }, ...ENTITIES.map((e) => ({ href: `/finance/receivables?entity=${e}`, label: ENTITY_SHORT[e], active: entity === e }))]}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Receivable" value={sum(r)} tone="green" />
        <Kpi label="…of which overdue" value={sum(r, (x) => x.overdue)} tone="red" />
        <Kpi label="Payable" value={sum(p)} tone="amber" />
        <Kpi label="…of which overdue" value={sum(p, (x) => x.overdue)} tone="red" />
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <List items={r} title="Receivables" />
        <List items={p} title="Payables" />
      </div>
    </>
  );
}
