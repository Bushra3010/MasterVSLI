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
  const jar = await cookies();
  if (!isSupabaseConfigured()) jar.delete(DEMO_COOKIE);
  else {
    // Ends the session on Supabase; if that call fails (expired token, network), the cookies are still removed below.
    try { await (await supabaseServer()).auth.signOut({ scope: "local" }); } catch {}
    for (const c of jar.getAll()) if (c.name.startsWith("sb-")) jar.delete(c.name);
  }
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
  await (await import("@/lib/password-reset")).sendResetLink(email, origin).catch((e) => console.error("[password reset]", e instanceof Error ? e.message : e));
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
