"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdmin, requireStaff } from "@/lib/session";

const back = (q: string): never => redirect(`/settings?${q}#email-test`);

/** Admins: send a real password-reset link to an address and see which channel worked, or the exact error. */
export async function testResetEmailAction(form: FormData) {
  if (!isAdmin(await requireStaff())) back(`error=${encodeURIComponent("Only admins can run this test.")}`);
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) back(`error=${encodeURIComponent("Enter an email address.")}`);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const origin = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  let msg = "";
  try {
    const used = await (await import("@/lib/password-reset")).sendResetLink(email, origin);
    msg = `saved=${encodeURIComponent(`Reset link sent to ${email} by ${used.join(" and ")}. If it doesn't arrive in a few minutes, check spam.`)}`;
  } catch (e) {
    msg = `error=${encodeURIComponent(`Could not send to ${email}: ${e instanceof Error ? e.message : String(e)}`)}`;
  }
  back(msg);
}
