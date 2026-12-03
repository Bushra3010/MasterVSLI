"use client";

import { useEffect, useState } from "react";

/**
 * Shown when a page fails to load on the server (a timeout, a busy database). It tries again once by itself,
 * which is usually enough, and otherwise offers Try again / Back. The user stays signed in either way.
 */
// Kept outside the component so a remount after a failed retry doesn't start another automatic one.
let lastAutoRetry = 0;

export function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const [busy, setBusy] = useState(() => Date.now() - lastAutoRetry > 20_000);
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;

  useEffect(() => {
    console.error(error);
    if (Date.now() - lastAutoRetry < 20_000) { setBusy(false); return; }
    lastAutoRetry = Date.now();
    const t = setTimeout(() => { retry(); setTimeout(() => setBusy(false), 4000); }, 800);
    return () => clearTimeout(t);
  }, [error, retry]);

  return (
    <div className="mx-auto mt-16 max-w-md rounded-lg border border-slate-200 bg-white p-6 text-center shadow-sm">
      <h2 className="text-lg font-semibold text-slate-800">{busy ? "Loading again…" : "This page didn't load"}</h2>
      <p className="mt-2 text-sm text-slate-600">
        {busy ? "The server took too long. Trying once more." : "The server took too long or hit a problem. You are still signed in."}
      </p>
      {!busy && (
        <div className="mt-5 flex justify-center gap-3">
          <button type="button" onClick={() => { setBusy(true); retry(); setTimeout(() => setBusy(false), 4000); }}
            className="rounded-md bg-[#3d5ee1] px-4 py-2 text-sm font-medium text-white hover:bg-[#2f4bc0]">Try again</button>
          <button type="button" onClick={() => history.back()}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Back</button>
        </div>
      )}
      {digest && <p className="mt-4 text-xs text-slate-400">Ref: {digest}</p>}
    </div>
  );
}
