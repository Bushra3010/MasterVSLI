"use client";

import { UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { quickAddAction, type QuickAddKind } from "@/app/(staff)/students/quick-add-actions";

/** "+ Add person": adds a staff member by name (as a lead counsellor by default) and refreshes the page. */
export function QuickAddPerson({ kind = "counsellor", label = "Add person" }: { kind?: Extract<QuickAddKind, "staff" | "counsellor">; label?: string }) {
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const add = () =>
    start(async () => {
      const r = await quickAddAction(kind, name);
      setMsg(r.ok ? { ok: true, text: `${r.label} added.` } : { ok: false, text: r.message ?? "Could not add" });
      if (r.ok) {
        setName("");
        router.refresh();
      }
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} placeholder="Full name of the new person" aria-label="Full name of the new person" className="input max-w-xs" />
      <button type="button" disabled={pending || name.trim().length < 2} onClick={add} className="btn-primary"><UserPlus size={14} /> {pending ? "Adding…" : label}</button>
      {msg && <span className={`text-xs ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</span>}
    </div>
  );
}
