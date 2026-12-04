"use client";

import { Minus, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { quickAddAction, quickRemoveAction, type QuickAddKind } from "@/app/(staff)/students/quick-add-actions";

/**
 * A dropdown with "+" to add a new entry on the spot (a person, course, batch, branch …).
 * With `kind`, the new entry is saved to its list and selected; without it, the typed value is only added to this
 * dropdown and saved with the form (e.g. a new lead source).
 */
export function QuickSelect({
  name,
  label,
  options,
  value,
  blank = "Select",
  kind,
  courseId,
  addLabel = "Add",
  placeholder = "New name",
  required,
  canRemove = false,
  onChange,
  className = "",
}: {
  name: string;
  label?: string;
  options: [string, string][];
  value?: string | null;
  blank?: string | false;
  kind?: QuickAddKind;
  /** For a new batch: the course it belongs to. */
  courseId?: string;
  addLabel?: string;
  placeholder?: string;
  required?: boolean;
  /** Show "−" to remove the chosen entry from the list (admins). */
  canRemove?: boolean;
  onChange?: (v: string) => void;
  className?: string;
}) {
  const initial = value && !options.some(([v]) => v === value) ? [...options, [value, value] as [string, string]] : options;
  const [list, setList] = useState(initial);
  const [current, setCurrent] = useState(value ?? "");
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const id = useId();
  const pick = (v: string) => {
    setCurrent(v);
    onChange?.(v);
  };
  const add = () =>
    start(async () => {
      const text = draft.trim();
      if (text.length < 2) return setMsg("Enter a name (at least 2 characters).");
      if (!kind) {
        setList((l) => (l.some(([v]) => v === text) ? l : [...l, [text, text]]));
        pick(text);
      } else {
        const r = await quickAddAction(kind, text, courseId);
        if (!r.ok || !r.value) return setMsg(r.message ?? "Could not add");
        setList((l) => (l.some(([v]) => v === r.value) ? l : [...l, [r.value!, r.label ?? text]]));
        pick(r.value);
        router.refresh();
      }
      setDraft("");
      setMsg("");
      setAdding(false);
    });

  const remove = () =>
    start(async () => {
      const label = list.find(([v]) => v === current)?.[1] ?? current;
      if (!window.confirm(`Remove “${label}” from this list?`)) return;
      if (kind) {
        const r = await quickRemoveAction(kind, current);
        if (!r.ok) return setMsg(r.message ?? "Could not remove");
        setMsg(r.label ?? "");
        router.refresh();
      } else setMsg("");
      setList((l) => l.filter(([v]) => v !== current));
      pick("");
    });

  return (
    <div className={className}>
      {label && <label className="label" htmlFor={id}>{label}{required && <span className="text-red-600"> *</span>}</label>}
      <div className="flex gap-1">
        <select id={id} name={name} value={current} required={required} onChange={(e) => pick(e.target.value)} aria-label={label ?? name} className="input min-w-0 flex-1">
          {blank !== false && <option value="">{blank}</option>}
          {list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button type="button" title={`${addLabel} new`} aria-label={`${addLabel} new ${label ?? ""}`.trim()} onClick={() => { setAdding((a) => !a); setMsg(""); }} className="grid size-9 shrink-0 place-items-center rounded-[5px] border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100">
          <Plus size={14} />
        </button>
        {canRemove && current && (
          <button type="button" disabled={pending} title="Remove from this list" aria-label={`Remove ${label ?? ""} entry`.trim()} onClick={remove} className="grid size-9 shrink-0 place-items-center rounded-[5px] border border-red-200 bg-red-50 text-red-700 hover:bg-red-100">
            <Minus size={14} />
          </button>
        )}
      </div>
      {adding && (
        <div className="mt-1 flex gap-1">
          <input
            value={draft}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
            placeholder={placeholder}
            aria-label={placeholder}
            className="input min-w-0 flex-1 py-1.5 text-xs"
          />
          <button type="button" disabled={pending || !draft.trim()} onClick={add} className="btn-navy py-1.5 text-xs">{pending ? "Adding…" : addLabel}</button>
        </div>
      )}
      {msg && <p className={`mt-1 text-[11px] ${/deactivated/.test(msg) ? "text-emerald-700" : "text-red-600"}`}>{msg}</p>}
    </div>
  );
}
