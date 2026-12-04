"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";

const BTN = "grid size-9 shrink-0 place-items-center rounded-[5px] border border-[#cdd8e4] bg-white text-[#23354b] hover:bg-[#eef5fc] disabled:opacity-40";

/** A whole number with − / + buttons (e.g. number of installments); it can also be typed. Controlled when `value` and `onChange` are given. */
export function Counter({ name, id, label, value, defaultValue = 1, onChange, min = 1, max = 36, unit, required }: {
  name: string; id?: string; label: string; value?: number; defaultValue?: number; onChange?: (n: number) => void; min?: number; max?: number; unit?: (n: number) => string; required?: boolean;
}) {
  const [own, setOwn] = useState(defaultValue);
  const n = value ?? own;
  const set = (v: number) => {
    const c = Math.min(max, Math.max(min, Math.round(v) || min));
    setOwn(c);
    onChange?.(c);
  };
  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => set(n - 1)} disabled={n <= min} aria-label={`Fewer ${label.toLowerCase()}`} className={BTN}><Minus size={14} /></button>
      <input id={id} name={name} type="number" inputMode="numeric" min={min} max={max} value={n} required={required} aria-label={label}
        onChange={(e) => set(Number(e.target.value))} className="input w-16 text-center tabular-nums" />
      <button type="button" onClick={() => set(n + 1)} disabled={n >= max} aria-label={`More ${label.toLowerCase()}`} className={BTN}><Plus size={14} /></button>
      {unit && <span className="ml-1 text-[12px] text-muted">{unit(n)}</span>}
    </div>
  );
}
