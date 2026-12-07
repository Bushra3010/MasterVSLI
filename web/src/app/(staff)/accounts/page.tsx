import { ArrowDownCircle, ArrowUpCircle, Handshake, Landmark } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, SelectField, TextField } from "@/components/form-sections";
import { Badge, Card, ModuleTabs, PageHeader, Stat } from "@/components/ui";
import { fmtDate, inr, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { addFinanceEntryAction, removeFinanceEntryAction } from "../module-actions";

export const metadata = { title: "Accounts & finance" };

const EXPENSE_CATS = ["Rent", "Salaries", "Software licenses", "Utilities", "Marketing", "Equipment", "Travel", "Other"];
const INCOME_CATS = ["Corporate training", "Workshop", "Consulting", "Interest", "Other"];

export default async function AccountsPage({ searchParams }: PageProps<"/accounts">) {
  const sp = await searchParams;
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : "";
  const company = sp.company === "enrich" ? "enrich" : "mastervlsi";
  const repo = await getRepo();
  const [{ vendors, allocations, installments, payments: allPayments }, allEntries] = await Promise.all([repo.ledger(), repo.financeEntries()]);
  const entries = allEntries.filter((e) => (e.company ?? "mastervlsi") === company);
  const payments = company === "mastervlsi" ? allPayments : [];
  const inMonth = (d: string) => !month || d.startsWith(month);

  const feeIncome = payments.filter((p) => inMonth(p.paid_at.slice(0, 10))).reduce((a, p) => a + Number(p.amount), 0);
  const shown = entries.filter((e) => inMonth(e.entry_date));
  const sum = (k: string) => shown.filter((e) => e.kind === k).reduce((a, e) => a + Number(e.amount), 0);
  const otherIncome = sum("income");
  const expense = sum("expense");
  const settled = sum("settlement");
  const net = feeIncome + otherIncome - expense - settled;

  const byCat = new Map<string, number>();
  for (const e of shown.filter((x) => x.kind === "expense")) byCat.set(e.category, (byCat.get(e.category) ?? 0) + Number(e.amount));
  const maxCat = Math.max(1, ...byCat.values());

  const allocVendor = new Map(allocations.map((a) => [a.id, a.vendor_id]));
  const parents = vendors.filter((v) => !v.parent_id);
  const settlement = parents.map((v) => {
    const collected = installments.filter((i) => allocVendor.get(i.allocation_id) === v.id).reduce((a, i) => a + Number(i.paid_amount), 0);
    const paidOut = entries.filter((e) => e.kind === "settlement" && e.vendor_id === v.id).reduce((a, e) => a + Number(e.amount), 0);
    return { v, collected, paidOut };
  });
  const vendorName = new Map(vendors.map((v) => [v.id, v.name]));

  const months = [...new Set([...payments.map((p) => p.paid_at.slice(0, 7)), ...entries.map((e) => e.entry_date.slice(0, 7))])].sort().reverse().slice(0, 12);

  return (
    <>
      <PageHeader
        title="Accounts & Finance Management 360°"
        subtitle="Fee income plus other income, institute expenses and vendor settlements, in one cash book."
        tabs={
          <ModuleTabs
            label="Books"
            items={([["mastervlsi", "MasterVLSI books"], ["enrich", "Enrich Silicon books"]] as const).map(([k, l]) => ({ href: `/accounts?company=${k}`, label: l, active: company === k }))}
          />
        }
      />
      <nav aria-label="Period" className="mb-4 flex flex-wrap gap-1 rounded-[9px] border border-[#dce4ed] bg-[#eef3f8] p-1 text-[12px]">
        <Link href="/accounts" aria-current={!month ? "page" : undefined} className={`rounded-[6px] px-2.5 py-1 ${!month ? "bg-[#20354b] font-medium text-white" : "text-[#20354b] hover:bg-white"}`}>All time</Link>
        {months.slice(0, 6).map((m) => (
          <Link key={m} href={`/accounts?month=${m}`} aria-current={month === m ? "page" : undefined} className={`rounded-[6px] px-2.5 py-1 ${month === m ? "bg-[#20354b] font-medium text-white" : "text-[#20354b] hover:bg-white"}`}>{m}</Link>
        ))}
      </nav>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Fee income" value={inr(feeIncome)} tone="green" icon={<ArrowDownCircle size={16} />} />
        <Stat label="Other income" value={inr(otherIncome)} tone="green" />
        <Stat label="Expenses" value={inr(expense)} tone="red" icon={<ArrowUpCircle size={16} />} />
        <Stat label="Vendor settlements" value={inr(settled)} tone="amber" icon={<Handshake size={16} />} />
        <Stat label="Net cash" value={inr(net)} tone={net >= 0 ? "blue" : "red"} icon={<Landmark size={16} />} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title="Record income / expense / settlement" className="xl:col-span-2">
          <form action={addFinanceEntryAction}>
            <input type="hidden" name="company" value={company} />
            <FormGroup title="Entry" first>
              <FormGrid cols={4}>
                <SelectField label="Type" name="kind" value="expense" options={[["expense", "Expense"], ["income", "Other income"], ["settlement", "Vendor settlement"]]} />
                <TextField label="Category" name="category" list="fin-cats" required placeholder="e.g. Rent" />
                <TextField label="Amount (₹)" name="amount" type="number" min={1} step="0.01" required />
                <TextField label="Date" name="entry_date" type="date" required value={todayISO()} />
              </FormGrid>
              <datalist id="fin-cats">{[...EXPENSE_CATS, ...INCOME_CATS, "Vendor settlement"].map((c) => <option key={c} value={c} />)}</datalist>
            </FormGroup>
            <FormGroup title="Details">
              <FormGrid cols={4}>
                <SelectField label="Vendor (for settlements)" name="vendor_id" value="" blank>
                  {vendors.map((v) => <option key={v.id} value={v.id}>{v.parent_id ? `↳ ${v.name}` : v.name}</option>)}
                </SelectField>
                <TextField label="Reference" name="reference" placeholder="Invoice / UTR" />
                <TextField label="Note" name="note" wide />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">Save entry</button></FormActions>
          </form>
        </Card>

        <Card title="Expenses by category">
          {[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => (
            <div key={c} className="mb-2 text-sm">
              <div className="flex justify-between"><span>{c}</span><span className="tabular-nums">{inr(v)}</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand" style={{ width: `${(100 * v) / maxCat}%` }} /></div>
            </div>
          ))}
          {!byCat.size && <p className="text-sm text-muted">No expenses recorded{month && ` in ${month}`}.</p>}
        </Card>
      </div>

      <Card title="Vendor settlement" icon={<Handshake size={15} />} className="mt-5" bodyClass="p-3">
        <DataGrid
          fileName="vendor-settlement"
          footer={<>Collected {inr(settlement.reduce((t, x) => t + x.collected, 0))} · Settled {inr(settlement.reduce((t, x) => t + x.paidOut, 0))}</>}
          columns={[{ key: "vendor", label: "Vendor" }, { key: "coll", label: "Collected from students", align: "right" }, { key: "paid", label: "Settled to vendor", align: "right" }, { key: "bal", label: "Balance to settle", align: "right" }]}
          rows={settlement.map(({ v, collected, paidOut }) => ({
            key: v.id,
            values: [v.name, collected, paidOut, collected - paidOut > 0 ? collected - paidOut : "Settled"],
            cells: [
              <span key="v" className="font-medium">{v.name}</span>,
              inr(collected),
              inr(paidOut),
              <span key="b" className="font-semibold">{collected - paidOut > 0 ? <span className="text-amber-700">{inr(collected - paidOut)}</span> : <Badge tone="green">Settled</Badge>}</span>,
            ],
          }))}
        />
      </Card>

      <Card title={`Cash book${month ? ` · ${month}` : ""}`} className="mt-5" bodyClass="p-3">
        <DataGrid
          fileName={`cash-book-${company}${month ? `-${month}` : ""}`}
          empty="No entries yet."
          footer={<>Received {inr(otherIncome)} · Paid {inr(expense + settled)}</>}
          columns={[{ key: "date", label: "Date" }, { key: "type", label: "Type" }, { key: "cat", label: "Category" }, { key: "details", label: "Details" }, { key: "amount", label: "Amount", align: "right" }, { key: "del", label: "" }]}
          rows={shown.map((e) => {
            const details = [e.vendor_id && vendorName.get(e.vendor_id), e.note, e.reference].filter(Boolean).join(" · ");
            return {
              key: e.id,
              values: [e.entry_date, e.kind, e.category, details, e.kind === "income" ? Number(e.amount) : -Number(e.amount), ""],
              cells: [
                <span key="d" className="whitespace-nowrap">{fmtDate(e.entry_date)}</span>,
                <Badge key="k" tone={e.kind === "income" ? "green" : e.kind === "expense" ? "red" : "amber"}>{e.kind}</Badge>,
                e.category,
                <span key="x" className="text-sm text-muted">{details || "—"}</span>,
                <span key="a" className={e.kind === "income" ? "text-emerald-700" : "text-brand"}>{e.kind === "income" ? "+" : "−"} {inr(e.amount)}</span>,
                <form key="f" action={removeFinanceEntryAction.bind(null, e.id)}><button className="text-xs text-muted hover:text-brand">Delete</button></form>,
              ],
            };
          })}
        />
        <p className="mt-2 flex justify-between gap-3 text-sm font-medium">
          <span>Student fee payments ({payments.filter((p) => inMonth(p.paid_at.slice(0, 10))).length}) — see <Link href="/fees" className="text-brand hover:underline">Fees</Link></span>
          <span className="tabular-nums text-emerald-700">+ {inr(feeIncome)}</span>
        </p>
      </Card>
    </>
  );
}
