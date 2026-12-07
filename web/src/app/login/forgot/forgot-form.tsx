"use client";

import Link from "@/components/link";
import { useActionState } from "react";
import { requestPasswordResetAction } from "../../auth-actions";

export function ForgotForm({ expired }: { expired?: boolean }) {
  const [state, action, pending] = useActionState(requestPasswordResetAction, null);
  if (state?.ok)
    return (
      <div className="space-y-4">
        <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">{state.message}</p>
        <Link href="/login" className="block text-center text-sm font-medium text-navy hover:text-brand">← Back to sign in</Link>
      </div>
    );
  return (
    <form action={action} className="space-y-4">
      {expired && <p className="rounded-md bg-amber-50 p-3 text-xs text-amber-900">That reset link has expired or was already used. Ask for a new one below.</p>}
      <p className="text-sm text-muted">Enter the email you sign in with. We&apos;ll send you a link to set a new password.</p>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" className="input" />
      </div>
      {state && !state.ok && <p className="text-sm text-brand">{state.message}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Sending…" : "Send reset link"}</button>
      <Link href="/login" className="block text-center text-sm font-medium text-navy hover:text-brand">← Back to sign in</Link>
    </form>
  );
}
