import Link from "@/components/link";
import { Kpi, SubTabs } from "@/components/finance-bits";
import { Card, PageHeader } from "@/components/ui";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";
import { isIncome, loadFinance, unifiedLedger, type LedgerRow } from "../ledger";
import { PaymentsGrid } from "../payments-grid";

export const metadata = { title: "Transactions" };

const TABS = { all: "All", income: "Income", expense: "Expense" } as const;
type Tab = keyof typeof TABS;
const str = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Every receipt and payment (the unified ledger), filtered on the server so it works without JavaScript. */
export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const tab: Tab = str(sp.tab) in TABS ? (str(sp.tab) as Tab) : "all";
  const f = { party: str(sp.party), from: isDate(str(sp.from)) ? str(sp.from) : "", to: isDate(str(sp.to)) ? str(sp.to) : "", vendor: str(sp.vendor), sub: str(sp.sub), mode: str(sp.mode) };
  const { d, allocations } = await loadFinance();
  const ledger = unifiedLedger(d, allocations);
  const needle = f.party.toLowerCase();
  const match = (r: LedgerRow) =>
    (tab === "all" || (tab === "income" ? r.type === "Receipt" : r.type === "Payment")) &&
    (!needle || [r.party, r.category, r.reference, r.source, r.vendor, r.sub].some((x) => x.toLowerCase().includes(needle))) &&
    (!f.from || r.date >= f.from) &&
    (!f.to || r.date <= f.to) &&
    (!f.vendor || r.vendorId === f.vendor) &&
    (!f.sub || r.subId === f.sub) &&
    (!f.mode || r.mode === f.mode);
  const rows = ledger.filter(match);
  const parents = d.vendors.filter((v) => !v.parent_id);
  const subs = d.vendors.filter((v) => v.parent_id && (!f.vendor || v.parent_id === f.vendor));
  const modes = [...new Set(ledger.map((r) => r.mode).filter(Boolean))].sort();
  const keep = (t: Tab) => `/finance/transactions?${new URLSearchParams({ ...(t !== "all" ? { tab: t } : {}), ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) })}`;
  const sel = "input w-auto py-1 text-[12px]";

  return (
    <>
      <PageHeader title={FINANCE_TITLE} subtitle="Transactions — every receipt and payment across fees, rent, invoices, other income, bill payments, cash book, vendor settlements and payroll." tabs={<FinanceTabs active="/finance/transactions" />} />
      <SubTabs label="Transaction type" className="mb-3" items={(Object.keys(TABS) as Tab[]).map((t) => ({ href: keep(t), label: TABS[t], active: tab === t }))} />
      <form method="get" action="/finance/transactions" className="mb-4 flex flex-wrap items-end gap-2 rounded-[9px] border border-[#dce4ed] bg-white p-2 text-[12px]">
        {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
        <label className="flex flex-col gap-0.5">Party name<input name="party" defaultValue={f.party} placeholder="Party, category or reference" className="input w-52 py-1 text-[12px]" /></label>
        <label className="flex flex-col gap-0.5">From date<input type="date" name="from" defaultValue={f.from} className={sel} /></label>
        <label className="flex flex-col gap-0.5">To date<input type="date" name="to" defaultValue={f.to} className={sel} /></label>
        <label className="flex flex-col gap-0.5">Vendor
          <select name="vendor" defaultValue={f.vendor} className={sel}><option value="">All vendors</option>{parents.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
        </label>
        <label className="flex flex-col gap-0.5">Sub-vendor
          <select name="sub" defaultValue={f.sub} className={sel}><option value="">All sub-vendors</option>{subs.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
        </label>
        <label className="flex flex-col gap-0.5">Mode
          <select name="mode" defaultValue={f.mode} className={sel}><option value="">All modes</option>{modes.map((m) => <option key={m}>{m}</option>)}</select>
        </label>
        <button className="btn-primary py-1 text-[12px]">Apply</button>
        <Link href={tab === "all" ? "/finance/transactions" : `/finance/transactions?tab=${tab}`} className="btn-ghost py-1 text-[12px]">Clear</Link>
      </form>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Money in" value={rows.filter((r) => r.type === "Receipt").reduce((a, r) => a + r.amount, 0)} tone="green" hint={`${rows.filter((r) => r.type === "Receipt").length} receipt(s)`} />
        <Kpi label="…of which income" value={rows.filter(isIncome).reduce((a, r) => a + r.amount, 0)} tone="blue" hint="excludes rental advances held" />
        <Kpi label="Money out" value={rows.filter((r) => r.type === "Payment").reduce((a, r) => a + r.amount, 0)} tone="red" hint={`${rows.filter((r) => r.type === "Payment").length} payment(s)`} />
        <Kpi label="Net" value={rows.reduce((a, r) => a + (r.type === "Receipt" ? r.amount : -r.amount), 0)} tone="navy" />
      </div>
      <Card title={`${TABS[tab]} transactions`} className="mt-5" bodyClass="p-3">
        <PaymentsGrid rows={rows} fileName={`transactions-${tab}`} empty="No transactions match" limit={2000} />
      </Card>
    </>
  );
}
