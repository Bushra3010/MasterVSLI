import "server-only";
import { supabaseServer } from "@/lib/supabase/clients";

/**
 * Sends the reset link. With Resend set up (and the service key), our own email goes out, plus a WhatsApp copy when
 * WhatsApp is set up and a student has this email. If Resend is missing or refuses the message, Supabase sends its
 * own reset email instead. Returns which channels were used; throws only when every channel failed.
 */
export async function sendResetLink(email: string, origin: string): Promise<string[]> {
  const used: string[] = [];
  const errors: string[] = [];
  const m = await import("@/lib/messaging");
  if (process.env.SUPABASE_SERVICE_ROLE_KEY && (m.emailConfigured() || m.whatsappConfigured())) {
    const { supabaseAdmin } = await import("@/lib/supabase/clients");
    const { data, error } = await supabaseAdmin().auth.admin.generateLink({ type: "recovery", email });
    const token = data?.properties?.hashed_token;
    if (error || !token) errors.push(`generateLink: ${error?.message ?? "no token"}`);
    else {
      const link = `${origin}/auth/confirm?token_hash=${encodeURIComponent(token)}&type=recovery`;
      if (m.emailConfigured()) {
        try {
          await m.sendEmail(email, "Reset your MasterVLSI ERP password",
            `Hello,\n\nWe received a request to reset the password for your MasterVLSI ERP account.\n\nSet a new password here (the link works once and expires in 1 hour):\n${link}\n\nIf you did not ask for this, ignore this email; your password stays the same.\n\nMasterVLSI`);
          used.push("email (Resend)");
        } catch (e) {
          errors.push(e instanceof Error ? e.message : String(e));
        }
      }
      if (m.whatsappConfigured()) {
        try {
          const { getServiceStore } = await import("@/lib/session");
          const { studentWithEmail } = await import("@/lib/unique-email");
          const st = await studentWithEmail(getServiceStore(), email);
          const to = st ? m.studentWa(st as Parameters<typeof m.studentWa>[0]) : null;
          if (to) {
            await m.sendWhatsApp(to, `MasterVLSI ERP: set a new password here (works once, expires in 1 hour): ${link}\nIf you did not ask for this, ignore this message.`);
            used.push("WhatsApp");
          }
        } catch (e) {
          errors.push(`WhatsApp: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }
  }
  if (!used.some((u) => u.startsWith("email"))) {
    const { error } = await (await supabaseServer()).auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/confirm` });
    if (error) errors.push(`Supabase email: ${error.message}`);
    else used.push("email (Supabase)");
  }
  if (!used.length) throw new Error(errors.join(" · ") || "No way to send the link");
  if (errors.length) console.error("[password reset]", errors.join(" · "));
  return used;
}
