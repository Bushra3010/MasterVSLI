"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { checkEntry, enterPayment, reversePayment, type EntryInput } from "@/lib/fees";
import { getRepo } from "@/lib/server";
import { getServiceStore, getStore, requireStaff } from "@/lib/session";
import { ALLOWED_TYPES, MAX_UPLOAD_BYTES, putFile, safeFileName } from "@/lib/storage";
import { todayISO } from "@/lib/format";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Back to a staff page with a message. Student records use their own keys (their "saved" flag means "Profile saved"). */
function finish(back: string, msg: string, ok = true): never {
  const path = back.startsWith("/") && !back.startsWith("//") ? back.split("#")[0] : "/fees";
  const record = /^\/students\/[^/?]+/.test(path);
  const key = record ? (ok ? "fee" : "fee_error") : ok ? "saved" : "error";
  const tab = record && !/[?&]tab=/.test(path) ? "tab=finance&" : "";
  redirect(`${path}${path.includes("?") ? "&" : "?"}${tab}${key}=${encodeURIComponent(msg)}${record ? "#record-payment" : ""}`);
}

/** Staff / admin / super admin enter a payment on the student's Finance tab ("Record a payment"). */
export async function enterPaymentAction(studentId: string, form: FormData) {
  const me = await requireStaff();
  const back = `/students/${studentId}`;
  const e: EntryInput = {
    student_id: studentId,
    installment_id: str(form, "installment_id"),
    amount: Number(str(form, "amount")),
    mode: str(form, "mode"),
    reference: str(form, "reference").slice(0, 80) || null,
    paid_on: str(form, "paid_on") || todayISO(),
    note: str(form, "pay_note").slice(0, 300) || null,
  };
  const db = await getStore();
  const lookup = getServiceStore(); // the duplicate-UTR check must see every account
  const err = await checkEntry(db, e, lookup);
  if (err) finish(back, err, false);
  const file = form.get("proof");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_UPLOAD_BYTES) finish(back, "The screenshot must be 5 MB or smaller.", false);
    if (!ALLOWED_TYPES[file.type]) finish(back, "Upload the screenshot as a PDF, JPG, PNG or WEBP file.", false);
    try {
      const path = `${studentId}/payment_proof/${Date.now()}-${safeFileName(file.name)}`;
      await putFile(path, file);
      e.document_id = (await (await getRepo()).addDocument(studentId, "payment_proof", path))?.id ?? null;
    } catch (x) {
      finish(back, x instanceof Error ? x.message : "Upload failed", false);
    }
  }
  const res = await enterPayment(db, { role: me.role, name: me.name }, e, lookup);
  if (!res.ok) finish(back, res.message, false);
  revalidatePath("/", "layout");
  finish(back, res.ok && res.final ? "Payment recorded and approved (super admin). The receipt is ready." : "Payment entered with your staff approval. It now waits for a super admin's final approval; the receipt follows.");
}

/** Super admin: undo an approved payment so it can be rechecked. */
export async function reversePaymentAction(paymentId: string, form: FormData) {
  const me = await requireStaff();
  const back = str(form, "back") || "/student-desk?tab=payments";
  const res = await reversePayment(await getStore(), { role: me.role, name: me.name }, paymentId, str(form, "reason").slice(0, 300));
  if (!res.ok) finish(back, res.message, false);
  revalidatePath("/", "layout");
  finish(back, "Payment reversed. It is back in Payment verification as \"Reversed — recheck\"; the balance and receipt were updated.");
}
