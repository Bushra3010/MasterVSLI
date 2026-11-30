"use client";

import { FileUp } from "lucide-react";
import { useActionState, useEffect, useId, useRef } from "react";
import { FormActions, FormGrid, FormGroup, SelectField } from "@/components/form-sections";
import { DOC_KINDS } from "@/lib/types";

type UploadState = { ok: true } | { ok: false; message: string } | null;

/** File picker + type selector; `action` is a (bound) server action returning an UploadResult. */
export function UploadForm({ action, kinds = Object.keys(DOC_KINDS) }: { action: (prev: UploadState, form: FormData) => Promise<UploadState>; kinds?: string[] }) {
  const [state, run, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const uid = useId();
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form ref={ref} action={run} className="mt-3 border-t border-line pt-3">
      <FormGroup title="Upload a document" first>
        <FormGrid cols={1}>
          <SelectField label="Document type" name="kind" aria-label="Document type" value={kinds[0]} options={kinds.map((k) => [k, DOC_KINDS[k]] as const)} />
          <div>
            <label className="label" htmlFor={`${uid}-file`}>File</label>
            <input id={`${uid}-file`} name="file" type="file" required aria-label="File" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx" className="input text-xs file:mr-2 file:rounded file:border-0 file:bg-navy-soft file:px-2 file:py-1 file:text-navy" />
          </div>
        </FormGrid>
      </FormGroup>
      {state && !state.ok && <p className="mt-2 text-xs text-brand">{state.message}</p>}
      {state?.ok && <p className="mt-2 text-xs text-emerald-700">Uploaded.</p>}
      <FormActions note="PDF, image or Word · up to 5 MB">
        <button className="btn-primary" disabled={pending}><FileUp size={13} /> {pending ? "Uploading…" : "Upload"}</button>
      </FormActions>
    </form>
  );
}
