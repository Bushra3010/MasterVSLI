"use client";

import { useRef, useState, type FormEvent } from "react";

type Answer = "yes" | "no" | undefined;

const ERRORS: Record<string, string> = {
  blocked: "Placement applications are blocked for your account. Please contact the admin office.",
  terms: "Accept the Placement Terms & Conditions first (Placement Agreement in the menu).",
  closed: "That drive is no longer accepting answers.",
  placed: "You are already placed, so further placement drives are closed for you.",
  fees: "Placement opens once the required share of your course fee is paid. Please clear the dues.",
};

/**
 * Yes / No for one drive, in one click: the button picked turns on at once and the answer saves in the
 * background, without reloading the page. Clicking again while a save is running just changes what is saved
 * next (the last click wins). If the save is refused, the button goes back and the reason is shown.
 * Without JavaScript the forms post as before.
 */
export function DriveAnswer({ driveId, yes, no, save, current, resumes, resumeId }: {
  driveId: string;
  yes: (form: FormData) => Promise<void>;
  no: (form: FormData) => Promise<void>;
  save: (driveId: string, answer: "yes" | "no", resumeId: string) => Promise<string | null>;
  current: Answer;
  resumes: { id: string; label: string }[];
  resumeId?: string;
}) {
  const [shown, setShown] = useState<Answer>(current);
  const [error, setError] = useState("");
  const saved = useRef<Answer>(current);
  const busy = useRef(false);
  const next = useRef<{ answer: "yes" | "no"; resume: string } | null>(null);

  const flush = async () => {
    if (busy.current) return;
    busy.current = true;
    while (next.current) {
      const job = next.current;
      next.current = null;
      try {
        const code = await save(driveId, job.answer, job.resume);
        if (code) {
          next.current = null;
          setShown(saved.current);
          setError(ERRORS[code] ?? "Could not save your answer. Try again.");
        } else saved.current = job.answer;
      } catch {
        next.current = null;
        setShown(saved.current);
        setError("Could not save your answer. Check your connection and try again.");
      }
    }
    busy.current = false;
  };

  const send = (e: FormEvent<HTMLFormElement>, answer: "yes" | "no") => {
    e.preventDefault();
    const resume = String(new FormData(e.currentTarget).get("resume_id") ?? "");
    setError("");
    setShown(answer);
    next.current = { answer, resume };
    void flush();
  };

  return (
    <>
      <form action={yes} onSubmit={(e) => send(e, "yes")} className="flex flex-wrap items-center gap-2">
        {resumes.length > 0 && (
          <select name="resume_id" defaultValue={resumeId} aria-label="Resume to send" className="input w-auto max-w-full py-1 text-xs">
            {resumes.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        )}
        <button aria-pressed={shown === "yes"} className={`btn ${shown === "yes" ? "bg-emerald-600 text-white" : "border border-emerald-300 text-emerald-700 hover:bg-emerald-50"}`}>
          Yes, interested
        </button>
      </form>
      <form action={no} onSubmit={(e) => send(e, "no")}>
        <button aria-pressed={shown === "no"} className={`btn ${shown === "no" ? "bg-brand text-white" : "border border-red-200 text-brand hover:bg-red-50"}`}>
          No
        </button>
      </form>
      {error && <p role="alert" className="w-full text-xs text-red-700">{error}</p>}
    </>
  );
}
