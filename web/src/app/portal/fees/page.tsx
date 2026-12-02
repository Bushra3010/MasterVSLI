import Link from "next/link";
import { Flash, Kpi } from "@/components/student360";
import { FormActions, FormGrid, FormGroup, FormSection, SelectField, TextField } from "@/components/form-sections";
import { Badge, Card, PageHeader, StatusBadge } from "@/components/ui";
import { fmtDate, inr, todayISO } from "@/lib/format";
import { requireStudent } from "@/lib/session";
import { getStudent360 } from "@/lib/student360";
import { PAYMENT_MODES } from "@/lib/types";
import { finalPaymentId, stageOf } from "@/lib/fees";
import { PayNow } from "../pay-now";
import { submitPaymentAction } from "../actions-360";

export const metadata = { title: "Fees & payments" };

/** What the student sees at each approval stage. */
const STAGE_TEXT = {
  awaiting: ["Pending verification", "amber"],
  reversed: ["Pending verification (rechecking)", "amber"],
  staff_approved: ["Pending verification — staff approved, awaiting final approval", "blue"],
  approved: ["Approved", "green"],
  rejected: ["Rejected", "red"],
} as const;

export default async function PortalFees({ searchParams }: PageProps<"/portal/fees">) {
  const sp = await searchParams;
  const s = await requireStudent();
  const d = await getStudent360(s.studentId);
  if (!d) return <p>Profile not found.</p>;
  const { p, submissions } = d;
  const open = p.installments.filter((i) => i.status !== "paid");
  const waiting = new Set(submissions.filter((x) => x.status === "pending").map((x) => x.installment_id));
  const today = todayISO();
  const invoiceId = finalPaymentId(p.fee, p.payments);
  const proofOf = new Map(submissions.filter((x) => x.payment_id && x.document_id).map((x) => [x.payment_id!, x.document_id!]));

  return (
    <>
      <PageHeader title="Fees & Payments" subtitle="Fee agreement, installments, payment submission, office verification and receipts." />
      <Flash sp={sp} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Total fee (agreement)" value={inr(p.fee.total)} />
        <Kpi label="Paid" value={inr(p.fee.paid)} tone="green" />
        <Kpi label="Outstanding" value={inr(Math.max(0, p.fee.balance))} tone={p.fee.balance > 0 ? "amber" : "green"} />
        <Kpi label="Next due" value={p.fee.next_due ? fmtDate(p.fee.next_due) : "—"} tone={p.fee.next_due && p.fee.next_due < today ? "red" : undefined} />
      </div>

      <Card title="Installments" className="mb-5" bodyClass="p-0 overflow-x-auto">
        <table className="table">
          <thead><tr><th>#</th><th>Due date</th><th>Amount</th><th>Paid</th><th>Status</th><th>Pay</th></tr></thead>
          <tbody>
            {p.installments.map((i) => (
              <tr key={i.id}>
                <td>{i.seq}</td>
                <td className="whitespace-nowrap">{fmtDate(i.due_date)}</td>
                <td className="tabular-nums">{inr(Number(i.amount))}</td>
                <td className="tabular-nums">{inr(Number(i.paid_amount))}</td>
                <td>{waiting.has(i.id) ? <Badge tone="blue">Awaiting office verification</Badge> : <StatusBadge status={i.status !== "paid" && i.due_date < today ? "overdue" : i.status} />}</td>
                <td>{i.status !== "paid" && <PayNow installmentId={i.id} />}</td>
              </tr>
            ))}
            {!p.installments.length && <tr><td colSpan={6} className="text-center text-muted">No installments yet.</td></tr>}
          </tbody>
        </table>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <FormSection title="Submit a payment you made">
          {open.length ? (
            <form action={submitPaymentAction}>
              <FormGroup title="Payment details" first>
                <FormGrid cols={2}>
                  <SelectField label="Installment" name="installment_id" id="installment_id" required wide>
                    {open.map((i) => <option key={i.id} value={i.id}>#{i.seq} · due {fmtDate(i.due_date)} · balance {inr(Number(i.amount) - Number(i.paid_amount))}</option>)}
                  </SelectField>
                  <TextField label="Amount paid (₹)" name="amount" id="amount" type="number" min={1} step="1" required />
                  <SelectField label="Payment mode" name="mode" id="mode" options={PAYMENT_MODES} />
                  <TextField label="Transaction / UTR no." name="reference" id="reference" placeholder="Not needed for cash" />
                  <TextField label="Paid on" name="paid_on" id="paid_on" type="date" value={today} max={today} />
                </FormGrid>
              </FormGroup>
              <FormGroup title="Proof & note">
                <FormGrid cols={2}>
                  <div className="sm:col-span-2"><label className="label" htmlFor="proof">Payment screenshot (optional)</label><input id="proof" name="proof" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="input" /></div>
                  <TextField label="Note (optional)" name="note" id="note" wide />
                </FormGrid>
              </FormGroup>
              <FormActions note="The receipt is issued only after the office verifies the payment.">
                <button className="btn-primary">Submit payment</button>
              </FormActions>
            </form>
          ) : <p className="text-sm text-muted">All installments are paid. Thank you!</p>}
        </FormSection>

        <Card title={`My submissions (${submissions.length})`} bodyClass="p-0 overflow-x-auto">
          <table className="table">
            <thead><tr><th>Paid on</th><th>Amount</th><th>Mode · ref</th><th>Screenshot</th><th>Office verification</th></tr></thead>
            <tbody>
              {submissions.map((x) => (
                <tr key={x.id}>
                  <td className="whitespace-nowrap">{fmtDate(x.paid_on)}</td>
                  <td className="tabular-nums">{inr(Number(x.amount))}</td>
                  <td className="text-xs">{x.mode}{x.reference ? ` · ${x.reference}` : ""}</td>
                  <td className="text-xs">{x.document_id ? <a href={`/api/documents/${x.document_id}`} target="_blank" rel="noreferrer" className="text-brand underline">View</a> : "—"}</td>
                  <td><Badge tone={STAGE_TEXT[stageOf(x)][1]}>{STAGE_TEXT[stageOf(x)][0]}</Badge>{x.office_note && <div className="text-[11px] text-muted">{x.office_note}</div>}</td>
                </tr>
              ))}
              {!submissions.length && <tr><td colSpan={5} className="text-center text-muted">Nothing submitted yet.</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>

      <Card title={`Receipts (${p.payments.length})`} className="mt-5" bodyClass="p-0 overflow-x-auto" actions={<span className="text-xs text-muted">Each part payment gets a payment receipt; the payment that clears your fee gets the GST tax invoice.</span>}>
        <table className="table">
          <thead><tr><th>Date</th><th>Amount</th><th>Mode</th><th>Reference</th><th>Screenshot</th><th>Receipt</th></tr></thead>
          <tbody>
            {p.payments.map((x) => (
              <tr key={x.id}>
                <td className="whitespace-nowrap">{fmtDate(x.paid_at)}</td>
                <td className="tabular-nums">{inr(Number(x.amount))}</td>
                <td>{x.mode}</td>
                <td className="text-xs">{x.reference ?? "—"}</td>
                <td className="text-xs">{proofOf.get(x.id) ? <a href={`/api/documents/${proofOf.get(x.id)}`} target="_blank" rel="noreferrer" className="text-brand underline">View</a> : "—"}</td>
                <td><Link href={`/portal/receipt/${x.id}`} className="font-medium text-brand hover:underline">{x.id === invoiceId ? "Tax invoice" : "Receipt"}</Link></td>
              </tr>
            ))}
            {!p.payments.length && <tr><td colSpan={6} className="text-center text-muted">No approved payments yet.</td></tr>}
          </tbody>
        </table>
      </Card>
    </>
  );
}
