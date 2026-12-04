"use client";

import { startTransition, type FormEvent } from "react";

export const SAVE_FAILED = "The server took too long, so this was not saved. Everything you typed is still here — please press Save again.";

/** Redirects and not-found raised by a server action must still go through to Next.js. */
export const isNextSignal = (e: unknown) => typeof (e as { digest?: unknown })?.digest === "string" && (e as { digest: string }).digest.startsWith("NEXT_");

/**
 * Submits a form through `run` without React's automatic reset, so a failed or slow save never clears what was typed.
 * (The form keeps `action=` too, so it still posts without JavaScript.)
 */
export function submitKeeping(e: FormEvent<HTMLFormElement>, run: (fd: FormData) => unknown) {
  e.preventDefault();
  const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
  const fd = new FormData(e.currentTarget, submitter && (submitter as HTMLButtonElement).form === e.currentTarget ? submitter : undefined);
  startTransition(() => { void run(fd); });
}
