import { ArrowLeftRight, Handshake, Send } from "lucide-react";
import { DataGrid } from "@/components/data-grid";
import { ActionForm } from "@/components/finance-ui";
import { EntityBadge, FIELD, RefSelect } from "@/components/finance-bits";
import { FormGrid, FormGroup } from "@/components/form-sections";
import { Badge, Card, PageHeader } from "@/components/ui";
import { balanceSheet, refLabel, tenancyView } from "@/lib/finance";
import { fmtDate, inr } from "@/lib/format";
import { getFinance } from "@/lib/server";
import { ENTITY_SHORT } from "@/lib/types-finance";
import { settleAction, transferAction } from "../actions";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";
import { PaymentForm } from "./payment-form";

export const metadata = { title: "Payments & fund transfer" };

export default async function PayPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const d = await (await getFinance()).load();
  const refs = balanceSheet(d);
  const vendorName = new Map(d.vendors.map((v) => [v.id, v.name]));
  const bills = d.expenses
    .filter((e) => e.status === "approved" && Number(e.amount) - Number(e.paid_amount) > 0)
    .map((e) => ({ id: e.id, label: `${e.description}${e.invoice_no ? ` · ${e.invoice_no}` : ""}`, due: Number(e.amount) - Number(e.paid_amount), entity: e.entity, payee: e.payee ?? vendorName.get(e.vendor_id ?? "") ?? "", vendor_id: e.vendor_id ?? null }));
  const tenancies = d.tenancies.filter((t) => t.status !== "ended").map((t) => { const v = tenancyView(d, t); return { id: t.id, label: `${v.unit?.code ?? ""} · ${v.tenant.full_name}` }; });
  const pending = d.settlements.filter((s) => s.status === "pending");

  return (
    <>
      <PageHeader title={FINANCE_TITLE} subtitle="Payments & fund transfer — pay vendors and bills from any account, rent collections or student-fee collections, or a mix. Move money between accounts and settle what entities owe each other." tabs={<FinanceTabs active="/finance/pay" />} />
      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Make a payment (multi-source)" icon={<Send size={15} />} className="xl:col-span-2">
          <PaymentForm refs={refs} bills={bills} tenancies={tenancies} preselect={typeof sp.expense === "string" ? sp.expense : undefined} today={d.today} />
        </Card>
        <Card title="Transfer between accounts" icon={<ArrowLeftRight size={15} />}>
          <ActionForm action={transferAction} submit="Transfer" className="">
            <FormGroup title="Transfer" first>
              <FormGrid cols={1}>
                <RefSelect name="from_ref" label="From *" required options={refs} />
                <RefSelect name="to_ref" label="To *" required options={refs} />
              </FormGrid>
              <FormGrid cols={2} className="mt-3">
                <FIELD label="Amount (₹) *" name="amount" type="number" required min={1} />
                <FIELD label="Date" name="transfer_date" type="date" defaultValue={d.today} required />
              </FormGrid>
            </FormGroup>
            <FormGroup title="Reference">
              <FormGrid cols={2}>
                <FIELD label="Reference" name="reference" placeholder="IMPS / cash deposit slip" wide />
                <FIELD label="Note" name="note" wide />
              </FormGrid>
              <p className="mt-2 text-[11px] text-muted">Use this to bank cash collections too: from &quot;Rent collections&quot; or &quot;Student fee collections&quot; into a bank account.</p>
            </FormGroup>
          </ActionForm>
        </Card>
      </div>

      <Card title={`Inter-entity settlement / reimbursement (${pending.length} pending)`} icon={<Handshake size={15} />} className="mt-5" bodyClass="p-3">
        <div id="settlements" />
        <DataGrid
          fileName="inter-entity-settlements"
          minWidth="min-w-[56rem]"
          empty="No inter-entity balances"
          footer={<>Pending {inr(pending.reduce((t, x) => t + Number(x.amount), 0))} · Settled {inr(d.settlements.filter((x) => x.status === "settled").reduce((t, x) => t + Number(x.amount), 0))}</>}
          columns={[
            { key: "date", label: "Date" }, { key: "owes", label: "Owes" }, { key: "to", label: "To" }, { key: "amount", label: "Amount", align: "right" },
            { key: "reason", label: "Reason" }, { key: "status", label: "Status" }, { key: "settle", label: "Settle" },
          ]}
          rows={d.settlements.map((s) => {
            const fromRefs = refs.filter((r) => r.entity === s.from_entity);
            const toRefs = refs.filter((r) => r.entity === s.to_entity && r.ref.startsWith("account:"));
            const st = s.status === "settled" ? `Settled ${fmtDate(s.settled_on)}` : "Pending";
            return {
              key: s.id,
              values: [s.created_at?.slice(0, 10), ENTITY_SHORT[s.from_entity], ENTITY_SHORT[s.to_entity], Number(s.amount), s.reason, st, ""],
              cells: [
                <span key="d" className="whitespace-nowrap">{fmtDate(s.created_at)}</span>,
                <EntityBadge key="f" entity={s.from_entity} />,
                <EntityBadge key="t" entity={s.to_entity} />,
                <span key="a" className="font-semibold">{inr(Number(s.amount))}</span>,
                <span key="r" className="block max-w-72 text-xs">{s.reason}</span>,
                <Badge key="s" tone={s.status === "settled" ? "green" : "amber"}>{st}</Badge>,
                s.status === "pending" ? (
                  <ActionForm key="x" action={settleAction.bind(null, s.id)} submit="Settle" className="flex flex-wrap items-center gap-1" reset={false}>
                    <select name="from_ref" required aria-label={`Pay from ${ENTITY_SHORT[s.from_entity]}`} className="input w-auto py-1 text-xs">{fromRefs.map((r) => <option key={r.ref} value={r.ref}>{r.label} ({inr(r.balance)})</option>)}</select>
                    <select name="to_ref" required aria-label={`Into ${ENTITY_SHORT[s.to_entity]}`} className="input w-auto py-1 text-xs">{toRefs.map((r) => <option key={r.ref} value={r.ref}>{r.label}</option>)}</select>
                    <input type="hidden" name="date" value={d.today} />
                  </ActionForm>
                ) : "",
              ],
            };
          })}
        />
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title="Payments history" bodyClass="p-3">
          <DataGrid
            fileName="payments"
            empty="No payments yet"
            footer={<>Paid {inr(d.fundPayments.reduce((t, p) => t + Number(p.total), 0))}</>}
            columns={[{ key: "date", label: "Date" }, { key: "payee", label: "Payee" }, { key: "ref", label: "Reference" }, { key: "total", label: "Total", align: "right" }, { key: "from", label: "Paid from" }]}
            rows={d.fundPayments.map((p) => {
              const src = d.sources.filter((s) => s.payment_id === p.id);
              return {
                key: p.id,
                values: [p.paid_on, p.payee, p.reference, Number(p.total), src.map((s) => `${refLabel(s.source_ref, d.accounts)}: ${inr(Number(s.amount))}`).join("; ")],
                cells: [
                  <span key="d" className="whitespace-nowrap">{fmtDate(p.paid_on)}</span>,
                  <span key="p" className="font-medium">{p.payee}</span>,
                  <span key="r" className="text-xs">{p.reference ?? ""}</span>,
                  inr(Number(p.total)),
                  <span key="f" className="text-xs">{src.map((s) => <span key={s.id} className="block">{refLabel(s.source_ref, d.accounts)}: {inr(Number(s.amount))}</span>)}</span>,
                ],
              };
            })}
          />
        </Card>
        <Card title="Transfers history" bodyClass="p-3">
          <DataGrid
            fileName="transfers"
            empty="No transfers yet"
            footer={<>Moved {inr(d.transfers.reduce((t, x) => t + Number(x.amount), 0))}</>}
            columns={[{ key: "date", label: "Date" }, { key: "from", label: "From" }, { key: "to", label: "To" }, { key: "ref", label: "Reference" }, { key: "amount", label: "Amount", align: "right" }]}
            rows={d.transfers.map((t) => ({
              key: t.id,
              values: [t.transfer_date, refLabel(t.from_ref, d.accounts), refLabel(t.to_ref, d.accounts), t.reference, Number(t.amount)],
              cells: [
                <span key="d" className="whitespace-nowrap">{fmtDate(t.transfer_date)}</span>,
                <span key="f" className="text-xs">{refLabel(t.from_ref, d.accounts)}</span>,
                <span key="t" className="text-xs">{refLabel(t.to_ref, d.accounts)}</span>,
                <span key="r" className="text-xs">{t.reference ?? ""}</span>,
                inr(Number(t.amount)),
              ],
            }))}
          />
        </Card>
      </div>
    </>
  );
}
