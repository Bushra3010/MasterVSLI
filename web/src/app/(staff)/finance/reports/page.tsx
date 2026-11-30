import Link from "next/link";
import { Download } from "lucide-react";
import { DataGrid } from "@/components/data-grid";
import { EntityBadge } from "@/components/finance-bits";
import { Card, PageHeader } from "@/components/ui";
import { expenseLines, financialYear, incomeLines, lastMonths, monthOf, sumLines } from "@/lib/finance";
import { inr } from "@/lib/format";
import { getFinance } from "@/lib/server";
import { ENTITIES, ENTITY_SHORT } from "@/lib/types-finance";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";

export const metadata = { title: "Reports & MIS" };

export default async function ReportsPage() {
  const d = await (await getFinance()).load();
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
        subtitle={`Reports & MIS — financial year ${fy.label} (April–March). Income is counted when received; expenses on their bill date (pending approvals and rejected bills excluded); payroll is included.`}
        actions={
          <div className="flex flex-wrap gap-2">
            {[["pnl", "P&L by month"], ["income", "Income"], ["expenses", "Expenses"], ["receivables", "Receivables & payables"]].map(([k, l]) => (
              <a key={k} href={`/api/export/finance?type=${k}`} className="btn-ghost text-xs"><Download size={13} /> {l} (Excel)</a>
            ))}
          </div>
        }
      />
      <Card title={`Entity-wise P&L — FY ${fy.label}`} bodyClass="p-0 overflow-x-auto">
        <table className="table">
          <thead><tr><th>Entity</th><th className="text-right">Income</th><th className="text-right">Expenses</th><th className="text-right">Profit / loss</th><th className="text-right">Margin</th></tr></thead>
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
      <p className="mt-3 text-xs text-muted">Need more detail? <Link href="/finance/receivables" className="underline">Receivables & payables</Link> · <Link href="/finance/accounts" className="underline">Account statements</Link></p>
    </>
  );
}
