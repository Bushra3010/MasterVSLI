"use server";

import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { isSupabaseConfigured, supabaseServer } from "@/lib/supabase/clients";

/**
 * Uses the one-time reset token only when the person presses the button, so a mail scanner or link preview that
 * opens the link first does not use it up. A token_hash link works on any device; a ?code= link only in the
 * browser that asked for the reset.
 */
export async function confirmResetAction(form: FormData) {
  const tokenHash = String(form.get("token_hash") ?? "");
  const code = String(form.get("code") ?? "");
  const type = (String(form.get("type") ?? "") || "recovery") as EmailOtpType;
  if (!isSupabaseConfigured() || (!tokenHash && !code)) redirect("/login/forgot?e=expired");
  const db = await supabaseServer();
  const { error } = tokenHash ? await db.auth.verifyOtp({ type, token_hash: tokenHash }) : await db.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("[password reset] confirm failed:", error.message);
    redirect("/login/forgot?e=expired");
  }
  redirect("/auth/reset");
}
