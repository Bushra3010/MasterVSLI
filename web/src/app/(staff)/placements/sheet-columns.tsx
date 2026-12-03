"use client";

import { FileSpreadsheet, GripVertical, Pencil, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteDriveAction, renameDriveAction, saveDriveColumnsAction } from "./column-actions";

type DriveTab = { id: string; company: string; job_role: string };

/**
 * Google Sheet columns, set per drive: pick the drive, then add, rename, remove or drag columns into the order the
 * company asked for. Used for the Google Sheet sync and the Excel download of that drive.
 */
export function SheetColumns({ drives, selectedId, initial, defaults, admin }: {
  drives: DriveTab[];
  selectedId: string;
  initial: string[];
  defaults: string[];
  admin: boolean;
}) {
  const router = useRouter();
  const [cols, setCols] = useState<string[]>(initial);
  const [drag, setDrag] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [pending, start] = useTransition();
  const sel = drives.find((d) => d.id === selectedId);
  const dirty = cols.join("\u0000") !== initial.join("\u0000");

  const go = (id: string) => {
    if (dirty && !window.confirm("You have unsaved column changes. Leave without saving?")) return;
    router.push(`/placements?drive=${id}#sheet-columns`, { scroll: false });
  };
  const move = (from: number, to: number) =>
    setCols((c) => {
      const next = [...c];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x);
      return next;
    });
  const run = (fn: () => Promise<{ ok: boolean; message: string; columns?: string[] }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMsg({ ok: r.ok, text: r.message });
      if (r.columns) setCols(r.columns);
      if (r.ok) { after?.(); router.refresh(); }
    });

  // The selected drive first, then a few others as quick tabs.
  const tabs = sel ? [sel, ...drives.filter((d) => d.id !== sel.id)].slice(0, 4) : drives.slice(0, 4);

  return (
    <div id="sheet-columns" className="card scroll-mt-20 p-4">
      <h3 className="flex items-center gap-2 text-[15px] font-semibold text-navy"><FileSpreadsheet size={16} /> Google Sheet columns</h3>
      <p className="mt-0.5 text-xs text-muted">Configure Google Sheet columns for each drive separately.</p>

      {!drives.length ? (
        <p className="mt-3 text-sm text-muted">Create a drive first, then set its columns here.</p>
      ) : (
        <>
          <label className="label mt-3" htmlFor="col-drive">Select Drive</label>
          <div className="flex flex-wrap items-center gap-2">
            <select id="col-drive" className="input min-w-0 flex-1" value={selectedId} onChange={(e) => go(e.target.value)}>
              {drives.map((d) => <option key={d.id} value={d.id}>{d.company} — {d.job_role}</option>)}
            </select>
            <a href="#create-drive" className="inline-flex items-center gap-1 rounded-md border border-emerald-500 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"><Plus size={13} /> Add Drive</a>
            <button type="button" onClick={() => setRenaming((v) => !v)} className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1.5 text-xs font-medium text-navy hover:bg-slate-50"><Pencil size={12} /> Rename</button>
            {admin && (
              <button type="button" disabled={pending}
                onClick={() => sel && window.confirm(`Delete the drive "${sel.company} — ${sel.job_role}" and all its student responses? This cannot be undone.`) && run(() => deleteDriveAction(sel.id), () => router.push("/placements"))}
                className="inline-flex items-center gap-1 rounded-md border border-red-300 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"><Trash2 size={12} /> Delete</button>
            )}
          </div>

          {renaming && sel && (
            <form className="mt-2 grid gap-2 rounded-md border border-line bg-slate-50 p-2 sm:grid-cols-[1fr_1fr_auto]"
              onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => renameDriveAction(sel.id, String(f.get("company")), String(f.get("job_role"))), () => setRenaming(false)); }}>
              <input name="company" defaultValue={sel.company} aria-label="Company name" className="input" required />
              <input name="job_role" defaultValue={sel.job_role} aria-label="Job role" className="input" />
              <button className="btn-primary px-3 py-1.5 text-xs" disabled={pending}>Save name</button>
            </form>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {tabs.map((d) => (
              <button key={d.id} type="button" onClick={() => d.id !== selectedId && go(d.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${d.id === selectedId ? "bg-[#1f4fd8] text-white" : "border border-line bg-slate-50 text-navy hover:bg-slate-100"}`}>
                {d.id === selectedId ? `Columns (${d.company})` : d.company}
              </button>
            ))}
            <a href="#create-drive" title="Add a drive" aria-label="Add a drive" className="rounded-md border border-line bg-slate-50 px-3 py-1.5 text-xs font-medium text-navy hover:bg-slate-100">+</a>
          </div>

          <div className="mt-3 overflow-hidden rounded-md border border-line">
            <table className="w-full text-sm">
              <thead className="bg-[#eef3fb] text-xs text-navy">
                <tr><th className="w-8" /><th className="w-8 py-2 text-left">#</th><th className="py-2 text-left">Column Name <span className="text-red-600">*</span></th><th className="w-16 py-2 text-center">Actions</th></tr>
              </thead>
              <tbody>
                {cols.map((c, i) => (
                  <tr key={i} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()}
                    onDrop={() => { if (drag !== null && drag !== i) move(drag, i); setDrag(null); }}
                    className={`border-t border-line ${drag === i ? "opacity-50" : ""}`}>
                    <td className="cursor-grab text-center text-slate-400" title="Drag to reorder"><GripVertical size={15} className="mx-auto" /></td>
                    <td className="text-xs text-slate-600">{i + 1}</td>
                    <td className="py-1 pr-2">
                      <input value={c} list="sheet-col-options" required aria-label={`Column ${i + 1}`} maxLength={60}
                        onChange={(e) => setCols((x) => x.map((v, n) => (n === i ? e.target.value : v)))} className="input py-1" />
                    </td>
                    <td className="text-center">
                      <button type="button" onClick={() => setCols((x) => x.filter((_, n) => n !== i))} aria-label={`Remove column ${i + 1}`}
                        className="rounded border border-red-300 px-2 text-sm leading-6 text-red-700 hover:bg-red-50">−</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <datalist id="sheet-col-options">{defaults.map((d) => <option key={d} value={d} />)}</datalist>
          </div>
          <p className="mt-1 text-[11px] text-muted">Pick a suggested name to fill it from the student&apos;s profile; any other name is added as a blank column.</p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setCols((c) => [...c, ""])} className="inline-flex items-center gap-1 rounded-md border border-emerald-500 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"><Plus size={13} /> Add Column</button>
            <span className="ml-auto" />
            <button type="button" onClick={() => setCols(defaults)} title="Back to the standard columns (not saved until you press Save Columns)"
              className="inline-flex items-center gap-1 rounded-md border border-line px-3 py-1.5 text-xs font-medium text-navy hover:bg-slate-50"><RotateCcw size={12} /> Reset</button>
            <button type="button" disabled={pending || !sel} onClick={() => sel && run(() => saveDriveColumnsAction(sel.id, cols))}
              className="inline-flex items-center gap-1 rounded-md bg-[#1f4fd8] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1a43b8] disabled:opacity-60"><Save size={13} /> {pending ? "Saving…" : "Save Columns"}</button>
          </div>
          {msg && <p role="status" className={`mt-2 text-xs ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
          {dirty && !msg && <p className="mt-2 text-xs text-amber-700">Unsaved changes</p>}
        </>
      )}
    </div>
  );
}
