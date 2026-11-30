"use client";

import { useActionState, useState } from "react";
import { FormActions, FormGrid, FormGroup, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { broadcastAction, type BroadcastResult } from "../module-actions";

export function BroadcastForm({ audiences, batches }: { audiences: Record<string, string>; batches: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<BroadcastResult | null, FormData>(broadcastAction, null);
  const [channel, setChannel] = useState<"whatsapp" | "email">("whatsapp");

  return (
    <form action={action}>
      <FormGroup title="Recipients" first>
        <FormGrid cols={1}>
          <div>
            <span className="label">Channel</span>
            <div className="flex gap-2">
              {(["whatsapp", "email"] as const).map((c) => (
                <label key={c} className={`flex-1 cursor-pointer rounded-lg border px-3 py-2 text-center text-sm font-medium ${channel === c ? "border-brand bg-brand-soft text-brand" : "border-line"}`}>
                  <input type="radio" name="channel" value={c} checked={channel === c} onChange={() => setChannel(c)} className="sr-only" />
                  {c === "whatsapp" ? "WhatsApp" : "Email"}
                </label>
              ))}
            </div>
          </div>
          <SelectField label="Send to" name="audience" value="active">
            {Object.entries(audiences).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            <optgroup label="Batch">
              {batches.map((b) => <option key={b.id} value={`batch:${b.id}`}>{b.name}</option>)}
            </optgroup>
          </SelectField>
        </FormGrid>
      </FormGroup>
      <FormGroup title="Message">
        <FormGrid cols={1}>
          {channel === "email" && <TextField label="Subject" name="subject" required placeholder="e.g. Class schedule update" />}
          <TextAreaField label="Message" name="body" required rows={5} placeholder="Hi {name}, tomorrow's class starts at 7 PM." hint={<>Use {"{name}"} and {"{enrollment}"} to personalise.</>} />
        </FormGrid>
      </FormGroup>
      <FormActions>
        <button disabled={pending} className="btn-primary">{pending ? "Sending…" : "Send"}</button>
      </FormActions>
      {state && (
        <div className={`mt-3 rounded-md px-3 py-2 text-sm ${state.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
          {state.message}
          {state.links && state.links.length > 0 && (
            <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto">
              {state.links.map((l) => (
                <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer" className="text-emerald-700 underline">WhatsApp {l.name}</a></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}
