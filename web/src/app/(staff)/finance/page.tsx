import {
  ArrowRight,
  BarChart3,
  Building2,
  CalendarClock,
  Handshake,
  Home,
  Landmark,
  Lightbulb,
  PieChart,
  Receipt,
  Send,
  Wallet,
} from "lucide-react";
import Link from "@/components/link";
import { EntityBadge, Kpi } from "@/components/finance-bits";
import { Badge, Card, PageHeader } from "@/components/ui";
import { balanceSheet, expenseLines, incomeLines, lastMonths, monthOf, receivablesPayables, refLabel, sumLines, upcomingPayments } from "@/lib/finance";
import { fmtDate, inr } from "@/lib/format";
import { ENTITIES, ENTITY_LABEL, ENTITY_SHORT } from "@/lib/types-finance";
import { FINANCE_TITLE, FinanceTabs } from "./finance-tabs";
import { isIncome, loadFinance, unifiedLedger } from "./ledger";
import { PaymentsGrid } from "./payments-grid";

export const metadata = { title: "Finance & fund flow" };

/** A small "label · amount" list panel with a total line. */
function MoneyList({ rows, empty, total = true }: { rows: [string, number, string?][]; empty: string; total?: boolean }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {rows.map(([l, v, hint]) => (
        <li key={l} className="flex items-start justify-between gap-3">
          <span className="min-w-0">{l}{hint && <span className="block text-[11px] text-muted">{hint}</span>}</span>
          <span className="font-semibold whitespace-nowrap tabular-nums">{inr(v)}</span>
        </li>
      ))}
      {!rows.length && <li className="text-muted">{empty}</li>}
      {total && rows.length > 0 && (
        <li className="flex justify-between gap-3 border-t border-line pt-1.5 font-semibold"><span>Total</span><span className="tabular-nums">{inr(rows.reduce((a, r) => a + r[1], 0))}</span></li>
      )}
    </ul>
  );
}

export default async function FinanceDashboard() {
  const { d, allocations } = await loadFinance();
  const month = monthOf(d.today);
  const inc = incomeLines(d);
  const exp = expenseLines(d);
  const inMonth = (l: { date: string }) => monthOf(l.date) === month;
  const incomeBy = Object.fromEntries(ENTITIES.map((e) => [e, sumLines(inc, (l) => l.entity === e && inMonth(l))])) as Record<string, number>;
  const expenseBy = Object.fromEntries(ENTITIES.map((e) => [e, sumLines(exp, (l) => l.entity === e && inMonth(l))])) as Record<string, number>;
  const totalIncome = sumLines(inc, inMonth);
  const totalExpense = sumLines(exp, inMonth);

  const cat = new Map<string, number>();
  for (const l of exp.filter(inMonth)) cat.set(l.category, (cat.get(l.category) ?? 0) + l.amount);
  const cats = [...cat.entries()].sort((a, b) => b[1] - a[1]);

  const sheet = balanceSheet(d);
  const { receivables, payables } = receivablesPayables(d);
  const overdueRec = receivables.filter((r) => r.overdue).reduce((a, r) => a + r.amount, 0);
  const pendingSettle = d.settlements.filter((s) => s.status === "pending");
  const upcoming = upcomingPayments(d, 30).slice(0, 7);
  const months = lastMonths(d.today, 6);
  const trend = months.map((m) => ({ m, i: sumLines(inc, (l) => monthOf(l.date) === m), x: sumLines(exp, (l) => monthOf(l.date) === m) }));
  const maxTrend = Math.max(1, ...trend.flatMap((t) => [t.i, t.x]));
  const multi = d.fundPayments.find((p) => d.sources.filter((s) => s.payment_id === p.id).length > 1);
  const multiSources = multi ? d.sources.filter((s) => s.payment_id === multi.id) : [];
  const pendingApproval = d.expenses.filter((e) => e.status === "pending_approval");

  const ledger = unifiedLedger(d, allocations);
  const agent = ledger.filter((r) => isIncome(r) && inMonth(r) && r.vendorId).reduce((a, r) => a + r.amount, 0);
  const deposits = d.tenantPayments.filter((p) => p.kind === "deposit").reduce((a, p) => a + Number(p.amount), 0);
  const refunds = d.tenantPayments.filter((p) => p.kind === "refund").reduce((a, p) => a + Number(p.amount), 0);
  const rentMonth = d.tenantPayments.filter((p) => monthOf(p.paid_on) === month);
  const rentKind = (k: string) => rentMonth.filter((p) => p.kind === k).reduce((a, p) => a + Number(p.amount), 0);
  const rental: [string, number, string?][] = [
    ["Rent", rentKind("rent")],
    ["Maintenance", rentKind("maintenance")],
    ["Electricity & water", rentKind("utility"), "utility bills recovered from tenants"],
    ...(rentKind("other") ? [["Other", rentKind("other")] as [string, number]] : []),
    ["Rental advance", rentKind("deposit"), "security deposits received"],
  ];
  const incomeDetail: Record<string, string> = {
    mastervlsi: "Student fees, corporate training & other",
    enrich: "Paid project / service invoices",
    property: `Rent & recoveries · ${d.tenancies.filter((t) => t.status !== "ended").length} homes occupied`,
  };

  return (
    <>
      <PageHeader
        title={FINANCE_TITLE}
        subtitle={`Dashboard — Institute · Company · Rental property · Vendors · Expenses, one set of accounts. Figures for ${month} unless marked.`}
        tabs={<FinanceTabs active="/finance" />}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Income" value={totalIncome} tone="green" hint="this month" />
        <Kpi label="Expenditure" value={totalExpense} tone="red" hint="this month, incl. payroll" />
        <Kpi label="Net operating collections" value={totalIncome - totalExpense} tone={totalIncome - totalExpense >= 0 ? "navy" : "red"} hint="income − expenditure, this month" />
        <Kpi label="Receivable" value={receivables.reduce((a, r) => a + r.amount, 0)} tone="blue" hint={`outstanding now · ${inr(overdueRec)} overdue`} />
        <Kpi label="Payable" value={payables.reduce((a, r) => a + r.amount, 0)} tone="amber" hint="outstanding now" />
        <Kpi label="Office collections" value={totalIncome - agent} tone="violet" hint="collected directly by the office, this month" />
        <Kpi label="Agent collections" value={agent} tone="violet" hint="collected through vendors / sub-vendors, this month" />
        <Kpi label="Refundable advances" value={deposits - refunds} tone="navy" icon={<Home size={14} />} hint="deposits held minus refunded" />
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        <Card title="Money comes from" icon={<Wallet size={15} />}>
          <MoneyList rows={ENTITIES.map((e) => [ENTITY_LABEL[e], incomeBy[e], incomeDetail[e]] as [string, number, string])} empty="No income this month" />
          <Link href="/finance/income" className="mt-3 inline-flex items-center gap-1 text-xs text-navy underline">Income & Fees <ArrowRight size={12} /></Link>
        </Card>
        <Card title="Money goes to" icon={<PieChart size={15} />}>
          <MoneyList rows={cats.map(([c, v]) => [c, v] as [string, number])} empty="Nothing spent yet this month" />
          <Link href="/finance/expenses" className="mt-3 inline-flex items-center gap-1 text-xs text-navy underline">Expenditure <ArrowRight size={12} /></Link>
        </Card>
        <Card title="Rental collections" icon={<Home size={15} />}>
          <MoneyList rows={rental} empty="No rental collections this month" />
          <Link href="/finance/tenants" className="mt-3 inline-flex items-center gap-1 text-xs text-navy underline">Tenants <ArrowRight size={12} /></Link>
        </Card>
        <Card title="Accounts" icon={<Landmark size={15} />}>
          <ul className="space-y-1.5 text-sm">
            {sheet.map((r) => (
              <li key={r.ref} className="flex items-start justify-between gap-3">
                <Link href={`/finance/accounts?ref=${encodeURIComponent(r.ref)}`} className="min-w-0 hover:text-brand">{r.label}</Link>
                <span className={`font-semibold whitespace-nowrap tabular-nums ${r.balance < 0 ? "text-red-600" : ""}`}>{inr(r.balance)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-3 border-t border-line pt-1.5 font-semibold"><span>Total liquid balance</span><span className="tabular-nums">{inr(sheet.reduce((a, r) => a + r.balance, 0))}</span></li>
          </ul>
        </Card>
      </div>

      <Card title="Recent payments" icon={<Receipt size={15} />} className="mt-5" bodyClass="p-3" actions={<Link href="/finance/transactions" className="text-xs text-navy underline">All transactions →</Link>}>
        <PaymentsGrid rows={ledger} limit={10} fileName="recent-payments" />
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title="Quick insights" icon={<Lightbulb size={15} />}>
          <dl className="space-y-2 text-sm">
            {[
              ["Income (this month)", inr(totalIncome), ""],
              ["Expenses (this month)", inr(totalExpense), ""],
              ["Net surplus", inr(totalIncome - totalExpense), totalIncome - totalExpense < 0 ? "text-red-600" : "text-emerald-700"],
              ["Overdue receivables", inr(overdueRec), overdueRec ? "text-red-600" : ""],
              ["Inter-entity payable", inr(pendingSettle.reduce((a, s) => a + Number(s.amount), 0)), ""],
              ["Bills waiting for approval", String(pendingApproval.length), pendingApproval.length ? "text-amber-700" : ""],
            ].map(([l, v, c]) => <div key={l} className="flex justify-between"><dt className="text-muted">{l}</dt><dd className={`font-semibold tabular-nums ${c}`}>{v}</dd></div>)}
          </dl>
        </Card>

        <Card title="Example: multi-source vendor payment" icon={<Send size={15} />}>
          {multi ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="space-y-2">
                {multiSources.map((s) => (
                  <div key={s.id} className="rounded-[6px] border border-[#dce4ed] bg-[#f3f6fa] px-3 py-2 text-xs">
                    <div className="font-medium">{refLabel(s.source_ref, d.accounts)}</div>
                    <div className="flex items-center justify-between gap-2"><EntityBadge entity={s.entity} /><b className="tabular-nums">{inr(Number(s.amount))}</b></div>
                  </div>
                ))}
              </div>
              <ArrowRight className="text-muted" />
              <div className="rounded-[6px] border border-emerald-300 bg-emerald-50 px-3 py-2 text-center text-xs">
                <div className="font-semibold text-emerald-800">Payment completed</div>
                <div className="text-lg font-semibold tabular-nums text-emerald-800">{inr(Number(multi.total))}</div>
                <div>{multi.payee} · {fmtDate(multi.paid_on)}</div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">Pay a bill from several accounts at once — for example ₹30,000 from MasterVLSI&apos;s bank and ₹20,000 from Home 03&apos;s rent.</p>
          )}
          <Link href="/finance/pay" className="mt-3 inline-flex items-center gap-1 text-xs text-navy underline">Make a vendor payment <ArrowRight size={12} /></Link>
        </Card>

        <Card title="Upcoming & recurring payments" icon={<CalendarClock size={15} />} bodyClass="p-0 overflow-x-auto">
          <table className="table">
            <thead><tr><th>Due</th><th>Description</th><th className="text-right">Amount</th></tr></thead>
            <tbody>
              {upcoming.map((u, i) => (
                <tr key={i}>
                  <td className="whitespace-nowrap">{fmtDate(u.date)}{u.date < d.today && <div><Badge tone="red">Overdue</Badge></div>}</td>
                  <td>{u.label}<div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-muted capitalize"><EntityBadge entity={u.entity} /> {u.recurring ? u.kind : "bill"}</div></td>
                  <td className="text-right whitespace-nowrap tabular-nums">{inr(u.amount)}</td>
                </tr>
              ))}
              {!upcoming.length && <tr><td colSpan={3} className="text-center text-muted">Nothing due in the next 30 days</td></tr>}
            </tbody>
          </table>
        </Card>

        <Card title="Cash flow trend (last 6 months)" icon={<BarChart3 size={15} />} className="xl:col-span-2">
          <div className="flex h-44 items-end gap-3" role="img" aria-label="Income and expenses for the last six months">
            {trend.map((t) => (
              <div key={t.m} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex h-36 w-full items-end justify-center gap-1">
                  <div className="w-1/3 rounded-t bg-emerald-500" style={{ height: `${(100 * t.i) / maxTrend}%` }} title={`Income ${inr(t.i)}`} />
                  <div className="w-1/3 rounded-t bg-red-500" style={{ height: `${(100 * t.x) / maxTrend}%` }} title={`Expenses ${inr(t.x)}`} />
                </div>
                <div className="text-[10px] text-muted">{t.m.slice(2)}</div>
                <div className={`text-[10px] font-medium tabular-nums ${t.i - t.x < 0 ? "text-red-600" : "text-emerald-700"}`}>{inr(t.i - t.x)}</div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-4 text-xs text-muted"><span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-emerald-500" /> Income</span><span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-red-500" /> Expenses</span><span>Net shown under each month</span></div>
        </Card>

        <Card title="Inter-entity settlement / reimbursement" icon={<Handshake size={15} />} bodyClass="p-0">
          <table className="table">
            <tbody>
              {d.settlements.slice(0, 5).map((s) => <tr key={s.id}><td className="text-xs">{ENTITY_SHORT[s.from_entity]} → {ENTITY_SHORT[s.to_entity]}</td><td className="tabular-nums">{inr(Number(s.amount))}</td><td><Badge tone={s.status === "settled" ? "green" : "amber"}>{s.status === "settled" ? "Settled" : "Pending"}</Badge></td></tr>)}
              {!d.settlements.length && <tr><td className="text-center text-muted">Nothing owed between entities</td></tr>}
              <tr className="font-semibold"><td colSpan={2}>Total pending</td><td className="tabular-nums">{inr(pendingSettle.reduce((a, s) => a + Number(s.amount), 0))}</td></tr>
            </tbody>
          </table>
        </Card>
        <Card title="Entity-wise P&L (this month)" icon={<Building2 size={15} />} className="xl:col-span-3" bodyClass="p-0 overflow-x-auto">
          <table className="table">
            <thead><tr><th>Entity</th><th className="text-right">Income</th><th className="text-right">Expenses</th><th className="text-right">Profit / loss</th></tr></thead>
            <tbody>
              {ENTITIES.map((e) => <tr key={e}><td><EntityBadge entity={e} /></td><td className="text-right tabular-nums">{inr(incomeBy[e])}</td><td className="text-right tabular-nums">{inr(expenseBy[e])}</td><td className={`text-right font-semibold tabular-nums ${incomeBy[e] - expenseBy[e] < 0 ? "text-red-600" : "text-emerald-700"}`}>{inr(incomeBy[e] - expenseBy[e])}</td></tr>)}
              <tr className="font-semibold"><td>Total</td><td className="text-right tabular-nums">{inr(totalIncome)}</td><td className="text-right tabular-nums">{inr(totalExpense)}</td><td className="text-right tabular-nums">{inr(totalIncome - totalExpense)}</td></tr>
            </tbody>
          </table>
        </Card>
      </div>
    </>
  );
}
