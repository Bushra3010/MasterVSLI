import "server-only";
import { todayISO } from "./format";
import { createRepo } from "./repo";
import type { Store } from "./store/types";
import type { Installment, Payment, PaymentSubmission, Role } from "./types";

/**
 * Fee payment approvals. Every payment goes through `payment_submissions`, whether the student submits it in the
 * portal or the office enters it. Stages use the existing columns:
 *   status 'pending' + decided_by null  → awaiting approval (also after a reversal: "Reversed — recheck")
 *   status 'pending' + decided_by set   → staff approved, awaiting super admin (decided_by = the staff approver)
 *   status 'approved'                   → final: a payments row exists (payment_id) and the receipt is issued
 *   status 'rejected'
 * Staff and admins give the first approval; only a super admin gives the final one (and may approve on their own).
 */

export const INSTITUTE = { name: "MasterVLSI Training Institute", city: "Bengaluru", state: "Karnataka", gstin: "29EGSPK7470J1ZG" };
/** SAC for commercial training and coaching services. */
export const SAC_TRAINING = "999293";
export const GST_RATE = 0.18;
export const ENTRY_MODES = ["UPI", "Cash", "Bank Transfer", "Cheque", "Card"];

export type Stage = "awaiting" | "reversed" | "staff_approved" | "approved" | "rejected";
export const STAGE_LABEL: Record<Stage, string> = {
  awaiting: "Awaiting approval",
  reversed: "Reversed — recheck",
  staff_approved: "Staff approved — awaiting super admin",
  approved: "Approved",
  rejected: "Rejected",
};
export const STAGE_TONE = { awaiting: "amber", reversed: "red", staff_approved: "blue", approved: "green", rejected: "red" } as const;

export function stageOf(x: Pick<PaymentSubmission, "status" | "decided_by" | "office_note">): Stage {
  if (x.status === "approved") return "approved";
  if (x.status === "rejected") return "rejected";
  if (x.decided_by) return "staff_approved";
  return /(^|· )Reversed by /.test(x.office_note ?? "") ? "reversed" : "awaiting";
}

/** Case- and space-insensitive form of a UTR / reference. */
export const normRef = (r?: string | null) => (r ?? "").replace(/\s+/g, "").toLowerCase();

/** Spellings of a reference that the database can match exactly (keeps the check indexed and unpaged). */
function refVariants(r: string) {
  const t = r.trim();
  const flat = t.replace(/\s+/g, "");
  return [...new Set([t, flat, t.toUpperCase(), t.toLowerCase(), flat.toUpperCase(), flat.toLowerCase(), r])];
}

/** A non-empty reference already used on another non-rejected submission or on a recorded payment. */
export async function duplicateReference(db: Store, reference: string | null | undefined, exceptSubmission?: string): Promise<string | null> {
  const n = normRef(reference);
  if (!n) return null;
  const variants = refVariants(String(reference));
  const [subs, pays] = await Promise.all([
    db.select<PaymentSubmission>("payment_submissions", { in: { reference: variants } }),
    db.select<Payment>("payments", { in: { reference: variants } }),
  ]);
  const sub = subs.find((x) => x.id !== exceptSubmission && x.status !== "rejected" && normRef(x.reference) === n);
  if (sub) return `UTR / reference "${String(reference).trim()}" was already submitted on ${sub.paid_on} (₹${Number(sub.amount).toLocaleString("en-IN")}, ${STAGE_LABEL[stageOf(sub)].toLowerCase()}). The same payment can't be entered twice.`;
  const mine = exceptSubmission ? subs.find((x) => x.id === exceptSubmission)?.payment_id : null;
  const pay = pays.find((p) => p.id !== mine && normRef(p.reference) === n);
  if (pay) return `UTR / reference "${String(reference).trim()}" is already recorded on a payment of ₹${Number(pay.amount).toLocaleString("en-IN")} (${pay.paid_at.slice(0, 10)}). The same payment can't be entered twice.`;
  return null;
}

const join = (...parts: (string | null | undefined)[]) => parts.map((p) => (p ?? "").trim()).filter(Boolean).join(" · ");
const withNote = (label: string, note?: string) => (note ? `${label} — ${note}` : label);

export interface Actor { role: Role; name: string }
const isSuper = (a: Actor) => a.role === "super_admin";
const isOffice = (a: Actor) => a.role === "super_admin" || a.role === "admin" || a.role === "staff";

export interface EntryInput {
  student_id: string;
  installment_id: string;
  amount: number;
  mode: string;
  reference?: string | null;
  paid_on?: string | null;
  note?: string | null;
  document_id?: string | null;
}

/** Checks an entry before anything is stored (also used before a screenshot is uploaded). */
export async function checkEntry(db: Store, e: EntryInput, lookup: Store = db): Promise<string | null> {
  const [inst] = await db.select<Installment>("installments", { eq: { id: e.installment_id } });
  if (!inst || inst.student_id !== e.student_id) return "Choose an installment of this student.";
  if (!(e.amount > 0)) return "Enter the amount received.";
  if (!ENTRY_MODES.includes(e.mode)) return "Choose the payment mode.";
  const ref = (e.reference ?? "").trim();
  if (e.mode !== "Cash" && ref.length < 3) return "Enter the UTR / transaction reference (needed for everything except cash).";
  const paidOn = e.paid_on || todayISO();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || paidOn > todayISO()) return "The payment date can't be in the future.";
  return duplicateReference(lookup, ref);
}

/**
 * Office entry of a payment. Staff / admin entries count as the staff approval and wait for a super admin;
 * a super admin's entry is final straight away (single layer).
 */
export async function enterPayment(db: Store, actor: Actor, e: EntryInput, lookup: Store = db): Promise<{ ok: true; final: boolean } | { ok: false; message: string }> {
  if (!isOffice(actor)) return { ok: false, message: "Only the office can record payments." };
  const err = await checkEntry(db, e, lookup);
  if (err) return { ok: false, message: err };
  const now = new Date().toISOString();
  const [sub] = await db.insert<PaymentSubmission>("payment_submissions", [{
    student_id: e.student_id,
    installment_id: e.installment_id,
    amount: e.amount,
    mode: e.mode,
    reference: (e.reference ?? "").trim() || null,
    paid_on: e.paid_on || todayISO(),
    document_id: e.document_id ?? null,
    note: join(`Entered by ${actor.name}`, e.note),
    status: "pending",
    // A staff / admin entry is their approval; a super admin's entry is approved (final) just below.
    decided_by: isSuper(actor) ? null : actor.name,
    decided_at: isSuper(actor) ? null : now,
    office_note: isSuper(actor) ? null : `Staff: ${actor.name}`,
    created_at: now,
  }]);
  if (!sub) return { ok: false, message: "Could not save the payment." };
  if (isSuper(actor)) {
    const res = await approvePayment(db, actor, sub.id);
    if (!res.ok) return res;
    return { ok: true, final: true };
  }
  return { ok: true, final: false };
}

/** Approve one step: staff/admin → staff approval; super admin → final (records the payment). */
export async function approvePayment(db: Store, actor: Actor, id: string, note?: string): Promise<{ ok: true; final: boolean } | { ok: false; message: string }> {
  if (!isOffice(actor)) return { ok: false, message: "Only the office can approve payments." };
  const [sub] = await db.select<PaymentSubmission>("payment_submissions", { eq: { id } });
  if (!sub || sub.status !== "pending") return { ok: false, message: "This payment was already decided." };
  const now = new Date().toISOString();
  const stage = stageOf(sub);
  if (!isSuper(actor)) {
    if (stage === "staff_approved") return { ok: false, message: `Already approved by ${sub.decided_by}; it now needs a super admin's final approval.` };
    await db.update<PaymentSubmission>("payment_submissions", { id }, { decided_by: actor.name, decided_at: now, office_note: join(sub.office_note, withNote(`Staff: ${actor.name}`, note)) });
    return { ok: true, final: false };
  }
  if (!sub.installment_id) return { ok: false, message: "Pick the installment this payment is for." };
  const [inst] = await db.select<Installment>("installments", { eq: { id: sub.installment_id } });
  if (!inst) return { ok: false, message: "The installment for this payment no longer exists." };
  const dup = await duplicateReference(db, sub.reference, sub.id);
  if (dup) return { ok: false, message: dup };
  const p = await createRepo(db).recordPayment(sub.installment_id, Number(sub.amount), sub.mode, sub.reference ?? undefined);
  const staffPart = stage === "staff_approved" && !(sub.office_note ?? "").includes(`Staff: ${sub.decided_by}`) ? `Staff: ${sub.decided_by}` : null;
  await db.update<PaymentSubmission>("payment_submissions", { id }, {
    status: "approved",
    decided_by: actor.name,
    decided_at: now,
    payment_id: p?.id ?? null,
    office_note: join(sub.office_note, staffPart, withNote(`Super admin: ${actor.name}`, note)),
  });
  return { ok: true, final: true };
}

export async function rejectPayment(db: Store, actor: Actor, id: string, note?: string): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!isOffice(actor)) return { ok: false, message: "Only the office can reject payments." };
  const [sub] = await db.select<PaymentSubmission>("payment_submissions", { eq: { id } });
  if (!sub || sub.status !== "pending") return { ok: false, message: "This payment was already decided." };
  await db.update<PaymentSubmission>("payment_submissions", { id }, {
    status: "rejected",
    decided_by: actor.name,
    decided_at: new Date().toISOString(),
    office_note: join(sub.office_note, withNote(`Rejected by ${actor.name}`, note)),
  });
  return { ok: true };
}

/**
 * Super admin reversal of a recorded payment: the payment row is removed (the audit log keeps the deleted row),
 * the installment's paid amount and status go back, and the submission returns to "Reversed — recheck" so it can be
 * checked and approved again. A payment recorded without a submission (older "Mark paid" / Fees entries) gets a
 * submission created for it, so the reversal and the recheck leave a trace.
 */
export async function reversePayment(db: Store, actor: Actor, paymentId: string, reason: string): Promise<{ ok: true; studentId: string } | { ok: false; message: string }> {
  if (!isSuper(actor)) return { ok: false, message: "Only a super admin can reverse an approved payment." };
  if (reason.trim().length < 3) return { ok: false, message: "Give the reason for reversing the payment." };
  const [pay] = await db.select<Payment>("payments", { eq: { id: paymentId } });
  if (!pay) return { ok: false, message: "Payment not found (already reversed?)." };
  const [inst] = await db.select<Installment>("installments", { eq: { id: pay.installment_id } });
  const [sub] = await db.select<PaymentSubmission>("payment_submissions", { eq: { payment_id: paymentId } });
  const now = new Date().toISOString();
  const trail = `Reversed by ${actor.name} on ${todayISO()}: ${reason.trim()} (was ₹${Number(pay.amount).toLocaleString("en-IN")} ${pay.mode}${pay.reference ? ` ${pay.reference}` : ""})`;
  // Keep the submission first, so the record survives even if the steps below fail.
  if (sub) {
    await db.update<PaymentSubmission>("payment_submissions", { id: sub.id }, { status: "pending", decided_by: null, decided_at: now, payment_id: null, office_note: join(sub.office_note, trail) });
  } else {
    await db.insert<PaymentSubmission>("payment_submissions", [{
      student_id: pay.student_id,
      installment_id: pay.installment_id,
      amount: Number(pay.amount),
      mode: pay.mode,
      reference: pay.reference ?? null,
      paid_on: pay.paid_at.slice(0, 10),
      note: "Recorded directly by the office before dual approval",
      status: "pending",
      decided_by: null,
      decided_at: now,
      office_note: trail,
      created_at: now,
    }]);
  }
  await db.remove("payments", { id: paymentId });
  if (inst) {
    const paid = Math.max(0, Math.round((Number(inst.paid_amount) - Number(pay.amount)) * 100) / 100);
    const status = paid >= Number(inst.amount) ? "paid" : paid > 0 ? "partial" : "pending";
    await db.update<Installment>("installments", { id: inst.id }, { paid_amount: paid, status });
  }
  return { ok: true, studentId: pay.student_id };
}

// ---- receipts and the GST invoice ----------------------------------------------------------------

/** The payment that cleared the student's balance: its document is the Tax Invoice; all others are receipts. */
export function finalPaymentId(fee: { balance: number }, payments: Pick<Payment, "id" | "paid_at">[]): string | null {
  if (fee.balance > 0 || !payments.length) return null;
  return [...payments].sort((a, b) => b.paid_at.localeCompare(a.paid_at) || b.id.localeCompare(a.id))[0].id;
}

export const receiptNo = (p: Pick<Payment, "id" | "paid_at">) => `MV-RCT-${p.paid_at.slice(0, 4)}-${p.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
export const invoiceNo = (p: Pick<Payment, "id" | "paid_at">) => `MV-INV-${p.paid_at.slice(0, 4)}-${p.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** GST split of a GST-inclusive fee: CGST + SGST within Karnataka (or when the state is unknown), else IGST. */
export function gstSplit(total: number, state?: string | null) {
  const taxable = r2(total / (1 + GST_RATE));
  const tax = r2(total - taxable);
  const st = (state ?? "").trim().toLowerCase();
  const intra = !st || st === "karnataka" || st === "ka";
  const cgst = intra ? r2(tax / 2) : 0;
  return { taxable, tax, intra, cgst, sgst: intra ? r2(tax - cgst) : 0, igst: intra ? 0 : tax, total: r2(total) };
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function words99(n: number) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}
function words999(n: number) {
  const h = Math.floor(n / 100), r = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", r ? words99(r) : ""].filter(Boolean).join(" ");
}
/** Indian-system amount in words, e.g. "Rupees One Lakh Twenty Thousand Only". */
export function rupeesInWords(amount: number) {
  let n = Math.floor(Math.abs(amount));
  const paise = Math.round((Math.abs(amount) - n) * 100);
  if (n === 0 && !paise) return "Rupees Zero Only";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000); n %= 10_000_000;
  const lakh = Math.floor(n / 100_000); n %= 100_000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${words999(crore)} Crore`);
  if (lakh) parts.push(`${words99(lakh)} Lakh`);
  if (thousand) parts.push(`${words99(thousand)} Thousand`);
  if (n) parts.push(words999(n));
  return `Rupees ${parts.join(" ")}${paise ? ` and ${words99(paise)} Paise` : ""} Only`;
}
