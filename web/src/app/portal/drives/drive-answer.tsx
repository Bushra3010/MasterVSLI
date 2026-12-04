"use client";

import { useOptimistic, useTransition, type FormEvent } from "react";

type Answer = "yes" | "no" | undefined;

/**
 * Yes / No for one drive. The button picked turns on straight away and both wait ("Saving…") until the answer is
 * stored, so a second click can't send a second answer. Without JavaScript the forms post as before.
 */
export function DriveAnswer({ yes, no, current, resumes, resumeId }: {
  yes: (form: FormData) => Promise<void>;
  no: (form: FormData) => Promise<void>;
  current: Answer;
  resumes: { id: string; title: string; version: string }[];
  resumeId?: string;
}) {
  const [shown, setShown] = useOptimistic<Answer, Answer>(current, (_, next) => next);
  const [pending, start] = useTransition();
  const send = (answer: "yes" | "no", act: (f: FormData) => Promise<void>) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    start(async () => {
      setShown(answer);
      await act(fd);
    });
  };
  return (
    <>
      <form action={yes} onSubmit={send("yes", yes)} className="flex flex-wrap items-center gap-2">
        {resumes.length > 0 && (
          <select name="resume_id" defaultValue={resumeId} aria-label="Resume to send" disabled={pending} className="input w-auto py-1 text-xs">
            {resumes.map((x) => <option key={x.id} value={x.id}>{x.title} ({x.version})</option>)}
          </select>
        )}
        <button disabled={pending} aria-pressed={shown === "yes"} className={`btn disabled:cursor-wait ${shown === "yes" ? "bg-emerald-600 text-white" : "border border-emerald-300 text-emerald-700 hover:bg-emerald-50"}`}>
          {pending && shown === "yes" ? "Saving…" : "Yes, interested"}
        </button>
      </form>
      <form action={no} onSubmit={send("no", no)}>
        <button disabled={pending} aria-pressed={shown === "no"} className={`btn disabled:cursor-wait ${shown === "no" ? "bg-brand text-white" : "border border-red-200 text-brand hover:bg-red-50"}`}>
          {pending && shown === "no" ? "Saving…" : "No"}
        </button>
      </form>
    </>
  );
}
