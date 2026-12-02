import Image from "next/image";
import { fmtDate, inr } from "@/lib/format";
import { finalPaymentId, gstSplit, INSTITUTE, invoiceNo, receiptNo, rupeesInWords, SAC_TRAINING } from "@/lib/fees";
import type { Repo } from "@/lib/repo";
import type { PaymentSubmission } from "@/lib/types";
import { PrintButton } from "./print-button";

export async function loadReceipt(repo: Repo, paymentId: string) {
  const payment = await repo.payment(paymentId);
  if (!payment) return null;
  const [p, ledger, subs] = await Promise.all([
    repo.profile(payment.student_id),
    repo.ledger(),
    repo.list<PaymentSubmission>("payment_submissions", { eq: { student_id: payment.student_id } }).catch(() => [] as PaymentSubmission[]),
  ]);
  if (!p) return null;
  const route = (installmentId: string) => {
    const inst = ledger.installments.find((i) => i.id === installmentId);
    const alloc = ledger.allocations.find((a) => a.id === inst?.allocation_id);
    return { inst, vendor: ledger.vendors.find((v) => v.id === alloc?.vendor_id), sub: ledger.vendors.find((v) => v.id === inst?.sub_vendor_id) };
  };
  const { inst, vendor, sub } = route(payment.installment_id);
  const submission = subs.find((x) => x.payment_id === payment.id) ?? null;
  // The payment that brought the balance to zero is billed as the Tax Invoice; every other payment gets a receipt.
  const isInvoice = finalPaymentId(p.fee, p.payments) === payment.id;
  const history = [...p.payments].sort((a, b) => a.paid_at.localeCompare(b.paid_at)).map((x) => ({ ...x, ...route(x.installment_id) }));
  return { payment, p, inst, vendor, sub, submission, isInvoice, history };
}
export type ReceiptData = NonNullable<Awaited<ReturnType<typeof loadReceipt>>>;

/** Fee receipt with institute branding; prints to PDF. Receipt no. is derived from the payment id. */
/** `internal` (staff and admin copies) shows the vendor / sub-vendor the money went through; the student's copy shows MasterVLSI. */
export function Receipt({ data, internal = false }: { data: ReceiptData; internal?: boolean }) {
  if (data.isInvoice) return <TaxInvoice data={data} internal={internal} />;
  const { payment, p, inst, vendor, sub, submission } = data;
  const no = receiptNo(payment);
  const row = (k: string, v: React.ReactNode) => (
    <div className="grid grid-cols-[10rem_1fr] border-b border-line py-2 text-sm"><span className="text-muted">{k}</span><span className="font-medium">{v}</span></div>
  );
  return (
    <div className="brand-classic">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <div className="mx-auto max-w-2xl rounded-lg border border-line bg-white p-8 shadow-sm print:border-0 print:shadow-none">
        <div className="flex items-center justify-between border-b-2 border-brand pb-4">
          <Image src="/logo-official.png" alt="MasterVLSI — Leader In Semiconductor Industry" width={220} height={52} unoptimized priority className="h-14 w-auto" />
          <div className="text-right">
            <div className="text-lg font-semibold text-navy">PAYMENT RECEIPT</div>
            <div className="font-mono text-xs text-muted">{no}</div>
          </div>
        </div>
        <div className="mt-4">
          {row("Received from", `${p.student.full_name} (${p.student.enrollment_no})`)}
          {row("Course", p.course?.name ?? "—")}
          {row("Date", fmtDate(payment.paid_at))}
          {submission?.paid_on && submission.paid_on !== payment.paid_at.slice(0, 10) && row("Paid on (by student)", fmtDate(submission.paid_on))}
          {row("Towards", `Installment ${inst?.seq ?? "—"} · ${internal && vendor ? `${vendor.name}${sub ? ` → ${sub.name}` : ""}` : "MasterVLSI"}`)}
          {row("Payment mode", payment.mode)}
          {row("Transaction ref.", payment.reference ?? "—")}
          {submission?.document_id && row("Payment screenshot", <a href={`/api/documents/${submission.document_id}`} target="_blank" rel="noreferrer" className="text-brand underline">View</a>)}
        </div>
        <div className="mt-5 flex items-center justify-between rounded-md bg-navy-soft px-4 py-3">
          <span className="text-sm text-navy">Amount received</span>
          <span className="text-2xl font-bold text-navy tabular-nums">{inr(payment.amount)}</span>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3 text-center text-xs">
          <div className="rounded border border-line p-2"><div className="text-muted">Total fee</div><div className="font-semibold">{inr(p.fee.total)}</div></div>
          <div className="rounded border border-line p-2"><div className="text-muted">Paid to date</div><div className="font-semibold text-emerald-700">{inr(p.fee.paid)}</div></div>
          <div className="rounded border border-line p-2"><div className="text-muted">Balance</div><div className="font-semibold text-brand">{inr(p.fee.balance)}</div></div>
        </div>
        <p className="mt-6 text-[11px] text-muted">Payment receipt for this payment. The GST tax invoice is issued with the payment that clears the fee.</p>
        <p className="mt-1 text-[11px] text-muted">This is a computer-generated receipt and does not need a signature.</p>
      </div>
    </div>
  );
}

/** Tax invoice for the whole course fee, issued with the payment that clears the balance. The fee is GST-inclusive at 18%. */
function TaxInvoice({ data, internal }: { data: ReceiptData; internal: boolean }) {
  const { payment, p, history } = data;
  const s = p.student;
  const gst = gstSplit(Number(p.fee.total), s.address?.state);
  const address = [s.address?.line, s.address?.city, s.address?.district, s.address?.state, s.address?.pincode].filter(Boolean).join(", ");
  const cell = "border border-line px-2 py-1.5";
  return (
    <div className="brand-classic">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <div className="mx-auto max-w-3xl rounded-lg border border-line bg-white p-8 shadow-sm print:border-0 print:shadow-none">
        <div className="flex items-start justify-between gap-4 border-b-2 border-brand pb-4">
          <div>
            <Image src="/logo-official.png" alt="MasterVLSI — Leader In Semiconductor Industry" width={220} height={52} unoptimized priority className="h-14 w-auto" />
            <div className="mt-2 text-sm font-semibold text-navy">{INSTITUTE.name}</div>
            <div className="text-xs text-muted">{INSTITUTE.city}, {INSTITUTE.state}, India</div>
            <div className="text-xs">GSTIN <span className="font-mono font-semibold">{INSTITUTE.gstin}</span></div>
          </div>
          <div className="text-right">
            <div className="text-lg font-semibold text-navy">TAX INVOICE</div>
            <div className="font-mono text-xs">{invoiceNo(payment)}</div>
            <div className="text-xs text-muted">Date {fmtDate(payment.paid_at)}</div>
            <div className="text-xs text-muted">Place of supply: {gst.intra ? "Karnataka (29)" : s.address?.state}</div>
          </div>
        </div>

        <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <div className="text-xs text-muted">Bill to</div>
            <div className="font-medium">{s.full_name}</div>
            <div className="text-xs">Student ID {s.enrollment_no}</div>
            {address && <div className="text-xs">{address}</div>}
            {s.phone && <div className="text-xs">{s.phone}</div>}
          </div>
          <div className="sm:text-right">
            <div className="text-xs text-muted">Course</div>
            <div className="font-medium">{p.course?.name ?? "—"}</div>
            <div className="text-xs">SAC {SAC_TRAINING} · Commercial training and coaching</div>
          </div>
        </div>

        <table className="mt-4 w-full border-collapse text-sm">
          <thead className="bg-navy-soft text-left text-xs text-navy">
            <tr><th className={cell}>Description</th><th className={cell}>SAC</th><th className={`${cell} text-right`}>Taxable value</th></tr>
          </thead>
          <tbody>
            <tr><td className={cell}>Training fee — {p.course?.name ?? "course"}</td><td className={cell}>{SAC_TRAINING}</td><td className={`${cell} text-right tabular-nums`}>{inr(gst.taxable)}</td></tr>
            {gst.intra ? (
              <>
                <tr><td className={cell} colSpan={2}>CGST @ 9%</td><td className={`${cell} text-right tabular-nums`}>{inr(gst.cgst)}</td></tr>
                <tr><td className={cell} colSpan={2}>SGST @ 9%</td><td className={`${cell} text-right tabular-nums`}>{inr(gst.sgst)}</td></tr>
              </>
            ) : (
              <tr><td className={cell} colSpan={2}>IGST @ 18%</td><td className={`${cell} text-right tabular-nums`}>{inr(gst.igst)}</td></tr>
            )}
            <tr className="font-semibold"><td className={cell} colSpan={2}>Total (inclusive of GST)</td><td className={`${cell} text-right tabular-nums`}>{inr(gst.total)}</td></tr>
          </tbody>
        </table>
        <p className="mt-1 text-xs">Amount in words: {rupeesInWords(gst.total)}</p>

        <h3 className="mt-5 text-sm font-semibold text-navy">Payments received</h3>
        <table className="mt-1 w-full border-collapse text-xs">
          <thead className="bg-navy-soft text-left text-navy">
            <tr><th className={cell}>Date</th><th className={cell}>Receipt no.</th><th className={cell}>Towards</th><th className={cell}>Mode</th><th className={cell}>Reference</th><th className={`${cell} text-right`}>Amount</th></tr>
          </thead>
          <tbody>
            {history.map((x) => (
              <tr key={x.id}>
                <td className={cell}>{fmtDate(x.paid_at)}</td>
                <td className={`${cell} font-mono`}>{x.id === payment.id ? invoiceNo(x) : receiptNo(x)}</td>
                <td className={cell}>Installment {x.inst?.seq ?? "—"}{internal && x.vendor ? ` · ${x.vendor.name}${x.sub ? ` → ${x.sub.name}` : ""}` : ""}</td>
                <td className={cell}>{x.mode}</td>
                <td className={`${cell} font-mono`}>{x.reference ?? "—"}</td>
                <td className={`${cell} text-right tabular-nums`}>{inr(x.amount)}</td>
              </tr>
            ))}
            <tr className="font-semibold"><td className={cell} colSpan={5}>Total received</td><td className={`${cell} text-right tabular-nums`}>{inr(p.fee.paid)}</td></tr>
          </tbody>
        </table>
        <div className="mt-3 flex justify-between text-xs"><span>Balance due</span><span className="font-semibold">{inr(Math.max(0, p.fee.balance))}</span></div>
        <p className="mt-6 text-[11px] text-muted">Fee received in full. This is a computer-generated tax invoice and does not need a signature.</p>
      </div>
    </div>
  );
}
