"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_COOKIE } from "@/lib/session";
import { isSupabaseConfigured, supabaseServer } from "@/lib/supabase/clients";

export async function signIn(_: unknown, form: FormData) {
  if (!isSupabaseConfigured()) {
    const persona = String(form.get("persona") || "admin");
    (await cookies()).set(DEMO_COOKIE, persona, { httpOnly: true, sameSite: "lax", path: "/" });
    redirect(persona === "admin" ? "/dashboard" : persona.startsWith("college:") ? "/college" : "/portal");
  }
  const db = await supabaseServer();
  const { error } = await db.auth.signInWithPassword({
    email: String(form.get("email") || ""),
    password: String(form.get("password") || ""),
  });
  if (error) return { error: error.message };
  redirect("/");
}

export async function signOut() {
  if (!isSupabaseConfigured()) (await cookies()).delete(DEMO_COOKIE);
  else await (await supabaseServer()).auth.signOut();
  redirect("/login");
}

async function siteOrigin() {
  const { headers } = await import("next/headers");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

const SENT = "If an account exists for that email, a password reset link has been sent. Check your inbox (and spam folder); the link works once and expires in 1 hour.";

/** Forgot password: emails a one-time reset link. Always gives the same answer, so it never reveals who has an account. */
export async function requestPasswordResetAction(_: unknown, form: FormData): Promise<{ ok: boolean; message: string }> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, message: "Enter the email address you sign in with." };
  if (!isSupabaseConfigured()) return { ok: true, message: SENT };
  const origin = await siteOrigin();
  try {
    if (process.env.RESEND_API_KEY && process.env.NOTIFY_FROM && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const { supabaseAdmin } = await import("@/lib/supabase/clients");
      const { data, error } = await supabaseAdmin().auth.admin.generateLink({ type: "recovery", email });
      const token = data?.properties?.hashed_token;
      if (!error && token) {
        const { sendEmail } = await import("@/lib/messaging");
        const link = `${origin}/auth/confirm?token_hash=${encodeURIComponent(token)}&type=recovery`;
        await sendEmail(email, "Reset your MasterVLSI ERP password",
          `Hello,\n\nWe received a request to reset the password for your MasterVLSI ERP account.\n\nSet a new password here (the link works once and expires in 1 hour):\n${link}\n\nIf you did not ask for this, ignore this email; your password stays the same.\n\nMasterVLSI`);
      }
    } else {
      await (await supabaseServer()).auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/confirm` });
    }
  } catch {
    // Same answer either way; the office can still reset the password from the student's record.
  }
  return { ok: true, message: SENT };
}

/** Sets the new password for the user signed in by the reset link. */
export async function setNewPasswordAction(_: unknown, form: FormData): Promise<{ ok: boolean; message: string } | null> {
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { ok: false, message: "Use at least 8 characters." };
  if (password !== String(form.get("confirm") ?? "")) return { ok: false, message: "The two passwords don't match." };
  const db = await supabaseServer();
  const { data } = await db.auth.getUser();
  if (!data.user) return { ok: false, message: "This reset link has expired. Ask for a new one from the sign-in page." };
  const { error } = await db.auth.updateUser({ password });
  if (error) return { ok: false, message: /different from the old/i.test(error.message) ? "Choose a password different from your old one." : error.message };
  redirect("/");
}
