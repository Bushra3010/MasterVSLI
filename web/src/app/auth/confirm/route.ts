import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabaseServer } from "@/lib/supabase/clients";

/** Landing page of the password-reset email: signs the user in with the one-time token, then asks for a new password. */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const fail = NextResponse.redirect(new URL("/login/forgot?e=expired", request.url));
  if (!isSupabaseConfigured()) return fail;
  const db = await supabaseServer();
  const tokenHash = sp.get("token_hash");
  const code = sp.get("code");
  const { error } = tokenHash
    ? await db.auth.verifyOtp({ type: (sp.get("type") ?? "recovery") as EmailOtpType, token_hash: tokenHash })
    : code
      ? await db.auth.exchangeCodeForSession(code)
      : { error: new Error("no token") };
  if (error) return fail;
  return NextResponse.redirect(new URL("/auth/reset", request.url));
}
