import { ArrowLeftRight, CheckCheck, Landmark } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { EntityBadge, Kpi, SubTabs } from "@/components/finance-bits";
import { CheckField, FormActions, FormGrid, FormGroup, RecordEditor, SelectField, TextField } from "@/components/form-sections";
import { Badge, Card, PageHeader } from "@/components/ui";
import { balanceSheet, movements, refLabel } from "@/lib/finance";
import { fmtDate, inr } from "@/lib/format";
import { ENTITIES, ENTITY_LABEL } from "@/lib/types-finance";
import { saveFinanceRow } from "../actions";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";
import { loadFinance, unifiedLedger } from "../ledger";
import { TransferForm, TransfersGrid } from "../transfer-parts";

export const metadata = { title: "Accounts" };

const TABS = { balances: "Balances", transfers: "Transfers", reconciliation: "Reconciliation" } as const;
type Tab = keyof typeof TABS;

const KINDS = [["bank", "Bank"], ["cash", "Cash"], ["upi", "UPI"], ["wallet", "Wallet"]] as const;

export default async function AccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const tab: Tab = typeof sp.tab === "string" && sp.tab in TABS ? (sp.tab as Tab) : "balances";
  const { d, allocations } = await loadFinance();
  const sheet = balanceSheet(d);
  const selected = typeof sp.ref === "string" && sheet.some((r) => r.ref === sp.ref) ? sp.ref : sheet[0]?.ref;
  const mv = selected ? movements(d, selected) : [];
  const recon = tab === "reconciliation" ? unifiedLedger(d, allocations).slice(0, 1000) : [];
  const statement = mv.reduce<(typeof mv[number] & { balance: number })[]>((out, m) => [...out, { ...m, balance: (out.at(-1)?.balance ?? 0) + m.inflow - m.outflow }], []).reverse();

  return (
    <>
      <PageHeader
        title={FINANCE_TITLE}
        subtitle={`Accounts — ${TABS[tab]}. Live balances for every bank and cash account plus collections not yet banked, transfers between them, and receipts and payments to match against bank statements.`}
        tabs={<FinanceTabs active="/finance/accounts" />}
        actions={tab === "balances" ? <a href="#add-account" className="btn-primary">+ Add account</a> : undefined}
      />
      <SubTabs label="Accounts" className="mb-4" items={(Object.keys(TABS) as Tab[]).map((k) => ({ href: `/finance/accounts?tab=${k}`, label: TABS[k], active: tab === k }))} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {ENTITIES.map((e) => <Kpi key={e} label={ENTITY_LABEL[e]} value={sheet.filter((r) => r.entity === e).reduce((a, r) => a + r.balance, 0)} tone={e === "mastervlsi" ? "blue" : e === "enrich" ? "violet" : "green"} />)}
        <Kpi label="Total liquid balance" value={sheet.reduce((a, r) => a + r.balance, 0)} tone="navy" icon={<Landmark size={15} />} />
      </div>

      {tab === "balances" && (
      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title="Balances" bodyClass="p-0 overflow-x-auto">
          <table className="table">
            <thead><tr><th>Account</th><th>Type</th><th className="text-right">Opening (₹)</th><th className="text-right">Balance</th><th>Action</th></tr></thead>
            <tbody>
              {sheet.map((r) => {
                const acc = d.accounts.find((a) => `account:${a.id}` === r.ref);
                return (
                  <tr key={r.ref} className={r.ref === selected ? "bg-brand-soft/50" : ""}>
                    <td><Link href={`/finance/accounts?ref=${encodeURIComponent(r.ref)}`} className="font-medium text-navy hover:text-brand">{r.label}</Link><div className="mt-0.5"><EntityBadge entity={r.entity} /></div></td>
                    <td className="text-xs capitalize">{r.kind === "pool" ? "Collections" : r.kind}</td>
                    <td className="text-right text-xs tabular-nums text-muted">{acc ? Number(acc.opening_balance ?? 0).toLocaleString("en-IN") : "—"}</td>
                    <td className={`text-right font-semibold tabular-nums ${r.balance < 0 ? "text-red-600" : ""}`}>{inr(r.balance)}</td>
                    <td><Link href={`/finance/accounts?ref=${encodeURIComponent(r.ref)}`} className="text-xs text-navy underline">Statement</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>

        <Card title={`Statement — ${selected ? refLabel(selected, d.accounts) : ""}`} className="xl:col-span-2" bodyClass="p-3">
          <DataGrid
            fileName="account-statement"
            empty="No movements"
            footer={<>In {inr(mv.reduce((t, m) => t + m.inflow, 0))} · Out {inr(mv.reduce((t, m) => t + m.outflow, 0))} · Balance {inr(statement[0]?.balance ?? 0)}</>}
            columns={[{ key: "date", label: "Date" }, { key: "details", label: "Details" }, { key: "in", label: "In", align: "right" }, { key: "out", label: "Out", align: "right" }, { key: "bal", label: "Balance", align: "right" }]}
            rows={statement.map((m, i) => ({
              key: String(i),
              values: [m.date === "0000-00-00" ? "Opening" : m.date, m.label, m.inflow || "", m.outflow || "", m.balance],
              cells: [
                <span key="d" className="whitespace-nowrap">{m.date === "0000-00-00" ? "Opening" : fmtDate(m.date)}</span>,
                m.label,
                <span key="i" className="text-emerald-700">{m.inflow ? inr(m.inflow) : ""}</span>,
                <span key="o" className="text-red-600">{m.outflow ? inr(m.outflow) : ""}</span>,
                <span key="b" className="font-medium">{inr(m.balance)}</span>,
              ],
            }))}
          />
        </Card>

        <Card title="Manage accounts" className="xl:col-span-3">
          {d.accounts.map((a) => (
            <RecordEditor
              key={a.id}
              title={a.name}
              meta={[ENTITY_LABEL[a.entity], KINDS.find(([k]) => k === a.kind)?.[1], a.bank_name, a.account_no].filter(Boolean).join(" · ")}
              badge={!a.active && <Badge tone="slate">Inactive</Badge>}
            >
              <form action={saveFinanceRow.bind(null, "fin_accounts")}>
                <input type="hidden" name="id" value={a.id} />
                <FormGroup title="Account" first>
                  <FormGrid cols={4}>
                    <SelectField label="Entity" name="entity" value={a.entity} options={ENTITIES.map((e) => [e, ENTITY_LABEL[e]] as const)} />
                    <TextField label="Account name" name="name" value={a.name} required />
                    <SelectField label="Type" name="kind" value={a.kind} options={KINDS} />
                    <CheckField label="Active" name="active" checked={a.active} />
                  </FormGrid>
                </FormGroup>
                <FormGroup title="Bank details">
                  <FormGrid cols={4}>
                    <TextField label="Bank" name="bank_name" value={a.bank_name} />
                    <TextField label="Account no." name="account_no" value={a.account_no} />
                    <TextField label="IFSC" name="ifsc" value={a.ifsc} />
                    <TextField label="Opening balance (₹)" name="opening_balance" type="number" value={a.opening_balance} />
                  </FormGrid>
                </FormGroup>
                <FormActions><button className="btn-primary">Save</button></FormActions>
              </form>
            </RecordEditor>
          ))}
          <div id="add-account" />
          <form action={saveFinanceRow.bind(null, "fin_accounts")}>
            <FormGroup title="Add an account" first={!d.accounts.length}>
              <FormGrid cols={4}>
                <SelectField label="Entity" name="entity" options={ENTITIES.map((e) => [e, ENTITY_LABEL[e]] as const)} />
                <TextField label="Account name" name="name" required placeholder="e.g. MasterVLSI — Axis current" wide />
                <SelectField label="Type" name="kind" options={KINDS} />
                <TextField label="Bank" name="bank_name" />
                <TextField label="Account no." name="account_no" />
                <TextField label="IFSC" name="ifsc" />
                <TextField label="Opening balance (₹)" name="opening_balance" type="number" />
              </FormGrid>
              <input type="hidden" name="active" value="on" />
            </FormGroup>
            <FormActions><button className="btn-primary">+ Add account</button></FormActions>
          </form>
          <p className="mt-2 text-xs text-muted">Store only the last 4 digits of account numbers if you prefer. Balances are worked out from the opening balance and every payment, receipt and transfer recorded here.</p>
        </Card>
      </div>
      )}

      {tab === "transfers" && (
        <div className="mt-5 grid gap-5 xl:grid-cols-3">
          <Card title="Internal transfer / settlement" icon={<ArrowLeftRight size={15} />}>
            <TransferForm refs={sheet} today={d.today} />
            <p className="mt-2 text-[11px] text-muted">Money owed between MasterVLSI, Enrich Silicon and the property is settled on <Link href="/finance/pay#settlements" className="underline">Pay → Inter-entity settlement</Link>.</p>
          </Card>
          <Card title="Transfers" className="xl:col-span-2" bodyClass="p-3">
            <TransfersGrid d={d} />
          </Card>
        </div>
      )}

      {tab === "reconciliation" && (
        <Card title="Reconciliation" icon={<CheckCheck size={15} />} className="mt-5" bodyClass="p-3">
          <p className="mb-2 text-xs text-muted">Every receipt and payment with the account it went through and its reference, to tick off against the bank statement. A &quot;verified&quot; mark isn&apos;t stored, so rows without a reference are the ones to check first.</p>
          <DataGrid
            fileName="reconciliation"
            minWidth="min-w-[56rem]"
            empty="No receipts or payments yet"
            columns={[
              { key: "date", label: "Date" }, { key: "party", label: "Party" }, { key: "account", label: "Account" }, { key: "amount", label: "Amount", align: "right" },
              { key: "ver", label: "Reference to match" },
            ]}
            rows={recon.map((r) => ({
              key: r.key,
              values: [r.date, r.party, r.account, r.type === "Receipt" ? r.amount : -r.amount, r.reference || "No reference"],
              cells: [
                <span key="d" className="whitespace-nowrap">{fmtDate(r.date)}</span>,
                <span key="p"><span className="font-medium">{r.party}</span><span className="block text-[11px] text-muted">{r.source} · {r.category}</span></span>,
                <span key="a" className="text-xs">{r.account || "—"}</span>,
                <span key="m" className={`font-medium whitespace-nowrap ${r.type === "Receipt" ? "text-emerald-700" : "text-red-600"}`}>{r.type === "Receipt" ? "+" : "−"} {inr(r.amount)}</span>,
                r.reference ? <span key="v" className="font-mono text-[11px]">{r.reference}</span> : <Badge key="v" tone="amber">No reference</Badge>,
              ],
            }))}
          />
        </Card>
      )}
    </>
  );
}
