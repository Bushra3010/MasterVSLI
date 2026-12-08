"use client";

import { useActionState, useState } from "react";
import { SOCIAL_LINKS } from "@/lib/social";
import { socialConfirmAction } from "../actions";

/** Registration step 1: open and follow every official MasterVLSI page before the profile form unlocks. */
export function SocialStep({ opened: initial }: { opened: Record<string, string> }) {
  const [opened, setOpened] = useState<Record<string, boolean>>(() => Object.fromEntries(Object.keys(initial).map((k) => [k, true])));
  const [state, formAction, pending] = useActionState(socialConfirmAction, null);
  const done = SOCIAL_LINKS.filter((l) => opened[l.key]).length;
  const all = done === SOCIAL_LINKS.length;
  return (
    <div className="card mt-4 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-brand">Step 1 of registration</p>
      <h2 className="mt-1 text-[16px] font-semibold text-navy">Follow MasterVLSI on social media</h2>
      <p className="mt-1 text-[13px] text-muted">
        Following / subscribing to all our official pages is mandatory. Open each page below, follow or subscribe, then confirm to continue to your profile.
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {SOCIAL_LINKS.map((l) => (
          <li key={l.key} className="flex items-center justify-between gap-2 rounded-[6px] border border-[#dce4ed] px-3 py-2 text-[13px]">
            <span className="font-medium text-[#23354b]">{l.label}</span>
            <a
              href={`/api/social/${l.key}`}
              target="_blank"
              rel="noreferrer"
              data-social={l.key}
              onClick={() => setOpened((o) => ({ ...o, [l.key]: true }))}
              className={opened[l.key] ? "btn-secondary" : "btn-primary"}
            >
              {opened[l.key] ? `✓ Opened — ${l.action}` : `${l.action} →`}
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] text-muted">{done} of {SOCIAL_LINKS.length} pages opened.</p>
      <form action={formAction} className="mt-3 space-y-2">
        <label className={`flex items-start gap-2 text-[13px] ${all ? "" : "opacity-50"}`}>
          <input type="checkbox" name="confirm" required disabled={!all} className="mt-0.5" />
          <span>I have followed / subscribed to all the official MasterVLSI pages above.</span>
        </label>
        {state && !state.ok && <p className="text-[12px] text-red-600">{state.message}</p>}
        <button type="submit" className="btn-primary" disabled={!all || pending}>{pending ? "Saving…" : "Continue to my profile →"}</button>
      </form>
    </div>
  );
}
