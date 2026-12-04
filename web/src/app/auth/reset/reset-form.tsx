"use client";

import { useActionState } from "react";
import { setNewPasswordAction } from "../../auth-actions";

export function ResetForm() {
  const [state, action, pending] = useActionState(setNewPasswordAction, null);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="password">New password</label>
        <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="confirm">Confirm new password</label>
        <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
      </div>
      <p className="text-[11px] text-muted">At least 8 characters.</p>
      {state && !state.ok && <p className="text-sm text-brand">{state.message}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Saving…" : "Set new password"}</button>
    </form>
  );
}
