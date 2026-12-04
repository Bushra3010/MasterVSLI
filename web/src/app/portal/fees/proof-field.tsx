"use client";

import { useEffect, useState } from "react";

/** Payment screenshot: required for every mode except Cash (follows the form's "mode" dropdown). */
export function ProofField({ modeId = "mode", id = "proof" }: { modeId?: string; id?: string }) {
  const [mode, setMode] = useState("UPI");
  useEffect(() => {
    const el = document.getElementById(modeId) as HTMLSelectElement | null;
    if (!el) return;
    const on = () => setMode(el.value);
    on();
    el.addEventListener("change", on);
    return () => el.removeEventListener("change", on);
  }, [modeId]);
  const need = mode !== "Cash";
  return (
    <div className="sm:col-span-2">
      <label className="label" htmlFor={id}>Payment screenshot{need ? <span className="text-red-600"> *</span> : " (optional for cash)"}</label>
      <input id={id} name="proof" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="input" required={need} />
      {need && <p className="mt-1 text-[11px] text-muted">Upload the screenshot or receipt of your {mode} payment showing the amount and transaction number.</p>}
    </div>
  );
}
