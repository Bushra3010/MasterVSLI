"use client";

import { Camera, FileUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { FormActions, FormGrid, FormGroup, SelectField } from "@/components/form-sections";
import { DOC_HINTS, DOC_KINDS, SINGLE_DOC_KINDS } from "@/lib/types";

type UploadState = { ok: true } | { ok: false; message: string } | null;

/** File picker + type selector; `action` is a (bound) server action returning an UploadResult. */
type Stage = (kind: string, name: string, size: number, type: string) => Promise<{ ok: true; path: string; url: string | null } | { ok: false; message: string }>;

/**
 * Sends the file straight from the browser to storage through a one-time link (stage), then saves only the
 * file's path with the form, so large photos and scans never pass through the app server. Without a link
 * (demo mode) or if the direct upload fails, the file goes with the form as before.
 */
async function sendDirect(stage: Stage | undefined, form: FormData) {
  const file = form.get("file");
  if (!stage || !(file instanceof File) || file.size === 0) return form;
  // Some Windows setups report no type for .jpg / .pdf; work it out from the name.
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const known = ["image/jpeg", "image/png", "image/webp", "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
  const type = known.includes(file.type) ? file.type : ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" } as Record<string, string>)[ext] || "";
  const typed = file.type === type ? file : new File([file], file.name, { type });
  form.set("file", typed);
  const st = await stage(String(form.get("kind") ?? ""), file.name, file.size, type);
  if (!st.ok) throw new Error(st.message);
  if (!st.url) return form;
  const body = new FormData();
  body.append("cacheControl", "3600");
  body.append("", typed);
  const res = await fetch(st.url, { method: "PUT", body, headers: { "x-upsert": "false", ...(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY } : {}) } }).catch(() => null);
  if (!res?.ok) return form; // fall back to sending the file with the form
  const out = new FormData();
  out.set("kind", String(form.get("kind") ?? ""));
  out.set("staged", st.path);
  return out;
}

export function UploadForm({ action, stage, kinds = Object.keys(DOC_KINDS) }: { action: (prev: UploadState, form: FormData) => Promise<UploadState>; stage?: Stage; kinds?: string[] }) {
  // The form still posts to the server action (works without JavaScript); with JavaScript, onSubmit first
  // sends the file straight to storage and then posts only its path.
  const [served, run, posting] = useActionState(action, null);
  const [kind, setKind] = useState(kinds[0]);
  const [local, setLocal] = useState<UploadState>(null);
  // A photo must be an image: warn as soon as a PDF / Word file is picked, and clear it.
  const [fileWarn, setFileWarn] = useState("");
  const isPhoto = kind === "photo";
  const checkPick = (input: HTMLInputElement | null) => {
    const f = input?.files?.[0];
    const ok = !f || !isPhoto || /\.(jpe?g|png|webp)$/i.test(f.name) || /^image\/(jpeg|png|webp)$/.test(f.type);
    setFileWarn(ok ? "" : `"${f!.name}" is not a JPG or PNG image. The photo must be a JPG or PNG — please choose another file.`);
    if (!ok && input) input.value = "";
  };
  const [sending, setSending] = useState(false);
  const state = local ?? served;
  const pending = posting || sending;
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    if (!stage) return;
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLocal(null);
    setSending(true);
    try {
      const out = await sendDirect(stage, fd);
      startTransition(() => run(out));
    } catch (err) {
      setLocal({ ok: false, message: err instanceof Error && err.message ? err.message : "Upload failed. Please try again." });
    } finally {
      setSending(false);
    }
  };
  const ref = useRef<HTMLFormElement>(null);
  const uid = useId();
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={run} onSubmit={onSubmit} onReset={() => { setKind(kinds[0]); setFileWarn(""); }} className="mt-3 border-t border-line pt-3">
      <FormGroup title="Upload a document" first>
        <FormGrid cols={1}>
          <div>
            <SelectField label="Document type" name="kind" aria-label="Document type" value={kinds[0]} options={kinds.map((k) => [k, DOC_KINDS[k]] as const)} onValue={(k) => { setKind(k); setFileWarn(""); }} />
            {DOC_HINTS[kind] && <p className="mt-1 rounded-md bg-[#eef5fc] px-2.5 py-1.5 text-[12px] text-[#23354b]">{DOC_HINTS[kind]}{SINGLE_DOC_KINDS.includes(kind) ? " Uploading again replaces the previous one." : ""}</p>}
          </div>
          <div>
            <label className="label" htmlFor={`${uid}-file`}>File</label>
            <input id={`${uid}-file`} key={isPhoto ? "photo" : "doc"} name="file" type="file" required aria-label="File" accept={isPhoto ? ".jpg,.jpeg,.png,.webp" : ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"} onChange={(e) => checkPick(e.currentTarget)} />
            {fileWarn && <p role="alert" className="mt-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-[12px] font-medium text-red-800">{fileWarn}</p>}
          </div>
        </FormGrid>
      </FormGroup>
      {state && !state.ok && <p className="mt-2 text-xs text-brand">{state.message}</p>}
      {state?.ok && <p className="mt-2 text-xs text-emerald-700">Uploaded.</p>}
      <FormActions note={isPhoto ? "Photo: JPG or PNG · up to 5 MB" : "PDF, image or Word · up to 5 MB"}>
        <button className="btn-primary" disabled={pending}><FileUp size={13} /> {pending ? "Uploading…" : "Upload"}</button>
      </FormActions>
    </form>
  );
}

/**
 * The record's photo box: click it (or "Upload photo") to pick a JPG / PNG / WebP and upload it straight away
 * as the student's profile photo. The page then shows the new photo.
 */
export function PhotoUpload({ action, stage, children }: { action: (prev: UploadState, form: FormData) => Promise<UploadState>; stage?: Stage; children: React.ReactNode }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setMsg("");
    if (file.size > 5 * 1024 * 1024) { setMsg("Photo must be under 5 MB."); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("kind", "photo");
      fd.set("file", file);
      const r = await action(null, await sendDirect(stage, fd));
      if (r && !r.ok) setMsg(r.message);
      else router.refresh();
    } catch (err) {
      setMsg(err instanceof Error && err.message && !err.message.includes("Server Components") ? err.message : "Upload failed. Please try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <button type="button" onClick={() => input.current?.click()} disabled={busy} title="Upload / change photo" aria-label="Upload photo"
        className="group relative size-16 overflow-hidden rounded-[6px] border border-[#dce4ed] bg-slate-50">
        {children}
        <span className={`absolute inset-0 grid place-items-center bg-black/45 text-white transition ${busy ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
          {busy ? <span className="text-[10px]">Uploading…</span> : <Camera size={18} />}
        </span>
      </button>
      <button type="button" onClick={() => input.current?.click()} disabled={busy} className="text-[11px] font-medium text-navy underline hover:text-brand">
        {busy ? "Uploading…" : "Upload photo"}
      </button>
      <input ref={input} type="file" accept=".jpg,.jpeg,.png,.webp" hidden onChange={(e) => pick(e.target.files?.[0])} />
      {msg && <p role="alert" className="max-w-40 text-center text-[11px] text-brand">{msg}</p>}
    </div>
  );
}
