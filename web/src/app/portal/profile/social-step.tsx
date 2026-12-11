"use client";

import { useActionState, useEffect, useState } from "react";
import { SOCIAL_LINKS, SOCIAL_MIN_SECONDS } from "@/lib/social";
import { socialConfirmAction, socialPageDoneAction } from "../actions";

type Link = (typeof SOCIAL_LINKS)[number];

/** One page: open it, then confirm the follow (only after it has been open long enough to subscribe). */
function SocialRow({ l, opened, done }: { l: Link; opened?: string; done: boolean }) {
  const [openedAt, setOpenedAt] = useState<number | null>(() => (opened ? Date.parse(opened) : null));
  const [now, setNow] = useState(() => Date.now());
  const [state, action, pending] = useActionState(socialPageDoneAction, null);
  const left = openedAt ? Math.max(0, Math.ceil((openedAt + SOCIAL_MIN_SECONDS * 1000 - now) / 1000)) : 0;
  useEffect(() => {
    if (!left) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [left]);
  const verb = l.action === "Subscribe" ? "subscribed" : "followed";
  const isDone = done || state?.ok;
  return (
    <li className="rounded-[6px] border border-[#dce4ed] px-3 py-2 text-[13px]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-[#23354b]">{l.label}</span>
        {isDone ? (
          <span className="font-medium text-emerald-700">✓ You {verb}</span>
        ) : (
          <span className="flex flex-wrap items-center justify-end gap-2">
            <a
              href={`/api/social/${l.key}`}
              target="_blank"
              rel="noreferrer"
              data-social={l.key}
              onClick={() => { const t = Date.now(); setOpenedAt((o) => o ?? t); setNow(t); }}
              className={openedAt ? "btn-secondary" : "btn-primary"}
            >
              {openedAt ? "Open again" : `${l.action} →`}
            </a>
            {openedAt && (
              <form action={action}>
                <input type="hidden" name="key" value={l.key} />
                <button className="btn-primary" disabled={left > 0 || pending}>{left > 0 ? `I've ${verb} (${left}s)` : `I've ${verb}`}</button>
              </form>
            )}
          </span>
        )}
      </div>
      {state && !state.ok && <p className="mt-1 text-[12px] text-red-600">{state.message}</p>}
    </li>
  );
}

/**
 * Registration step 1: follow every official MasterVLSI page before the profile form unlocks.
 * Opening a page doesn't count: the student confirms each page after following it. (The ERP can't see inside
 * YouTube, Instagram etc. to check the follow itself.)
 */
export function SocialStep({ opened, done }: { opened: Record<string, string>; done: Record<string, string> }) {
  const [state, formAction, pending] = useActionState(socialConfirmAction, null);
  const count = SOCIAL_LINKS.filter((l) => done[l.key]).length;
  const all = count === SOCIAL_LINKS.length;
  return (
    <div className="card mt-4 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-brand">Step 1 of registration</p>
      <h2 className="mt-1 text-[16px] font-semibold text-navy">Follow MasterVLSI on social media</h2>
      <p className="mt-1 text-[13px] text-muted">
        Following / subscribing to all our official pages is mandatory. For each page: open it, follow or subscribe there, then come back and press <b>“I&apos;ve followed”</b>. Our team checks the follower lists.
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {SOCIAL_LINKS.map((l) => <SocialRow key={l.key} l={l} opened={opened[l.key]} done={Boolean(done[l.key])} />)}
      </ul>
      <p className="mt-2 text-[12px] text-muted">{count} of {SOCIAL_LINKS.length} pages followed.{count < SOCIAL_LINKS.length && count > 0 ? " Reload the page if the count looks behind." : ""}</p>
      <form action={formAction} className="mt-3 space-y-2">
        <label className={`flex items-start gap-2 text-[13px] ${all ? "" : "opacity-50"}`}>
          <input type="checkbox" name="confirm" required disabled={!all} className="mt-0.5" />
          <span>I have followed / subscribed to all the official MasterVLSI pages above. I understand MasterVLSI may check this.</span>
        </label>
        {state && !state.ok && <p className="text-[12px] text-red-600">{state.message}</p>}
        <button type="submit" className="btn-primary" disabled={!all || pending}>{pending ? "Saving…" : "Continue to my profile →"}</button>
      </form>
    </div>
  );
}
