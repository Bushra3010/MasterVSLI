"use client";

import { useActionState } from "react";
import { newPunchTokenAction, type PunchTokenResult } from "./integration-actions";

/** Creates the punch token. Only its hash is saved, so it is shown here once and never again. */
export function PunchToken({ exists }: { exists: boolean }) {
  const [state, action, pending] = useActionState<PunchTokenResult | null, FormData>(newPunchTokenAction, null);
  return (
    <div className="mt-2 space-y-2 text-xs">
      {state?.token && (
        <div className="rounded-[7px] bg-emerald-50 p-3 text-emerald-900">
          <b>New token. Copy it now: it is not shown again.</b> Type it into the attendance software at the institute yourself. Do not send it by chat or e-mail.
          <code className="mt-2 block select-all break-all rounded bg-white p-2 font-mono text-[12px] text-[#0f172a] ring-1 ring-line">{state.token}</code>
        </div>
      )}
      {state?.error && <p className="rounded-[7px] bg-red-50 p-2 text-red-800">{state.error}</p>}
      <form
        action={action}
        onSubmit={(e) => { if (exists && !confirm("Make a new token? The old token stops working at once, and punches wait at the institute until the new one is typed in there.")) e.preventDefault(); }}
      >
        <button className={exists ? "btn-ghost border border-line" : "btn-primary"} disabled={pending}>{pending ? "Creating…" : exists ? "Make a new token (the old one stops)" : "Create punch token"}</button>
      </form>
    </div>
  );
}
