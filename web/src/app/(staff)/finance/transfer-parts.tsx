import { DataGrid } from "@/components/data-grid";
import { ActionForm } from "@/components/finance-ui";
import { FIELD, RefSelect } from "@/components/finance-bits";
import { FormGrid, FormGroup } from "@/components/form-sections";
import { refLabel, type FinanceData } from "@/lib/finance";
import { fmtDate, inr } from "@/lib/format";
import type { Entity } from "@/lib/types-finance";
import { transferAction } from "./actions";

type Ref = { ref: string; label: string; balance: number; entity: Entity };

/** "Transfer between accounts" form (internal transfer / settlement). Used on /finance/pay and Accounts → Transfers. */
export function TransferForm({ refs, today }: { refs: Ref[]; today: string }) {
  return (
    <ActionForm action={transferAction} submit="Transfer" className="">
      <FormGroup title="Transfer" first>
        <FormGrid cols={1}>
          <RefSelect name="from_ref" label="From *" required options={refs} />
          <RefSelect name="to_ref" label="To *" required options={refs} />
        </FormGrid>
        <FormGrid cols={2} className="mt-3">
          <FIELD label="Amount (₹) *" name="amount" type="number" required min={1} />
          <FIELD label="Date" name="transfer_date" type="date" defaultValue={today} required />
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
  );
}

/** Every transfer between accounts, newest first. */
export function TransfersGrid({ d }: { d: FinanceData }) {
  return (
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
  );
}
