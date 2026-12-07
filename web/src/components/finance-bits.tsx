import clsx from "clsx";
import Link from "@/components/link";
import type { ReactNode } from "react";
import { SelectField, TextField } from "@/components/form-sections";
import { inr } from "@/lib/format";
import { ENTITY_SHORT, type Entity } from "@/lib/types-finance";

const ENTITY_TONE: Record<Entity, string> = {
  mastervlsi: "bg-blue-50 text-blue-700 ring-blue-200",
  enrich: "bg-violet-50 text-violet-700 ring-violet-200",
  property: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

export function EntityBadge({ entity }: { entity: Entity }) {
  return <span className={clsx("inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset whitespace-nowrap", ENTITY_TONE[entity])}>{ENTITY_SHORT[entity]}</span>;
}

/** Compact KPI tile for rupee figures; same look as the ERP 360 `Stat` tile. */
export function Kpi({ label, value, hint, tone = "navy", icon }: { label: string; value: number; hint?: string; tone?: "navy" | "green" | "violet" | "red" | "amber" | "blue"; icon?: ReactNode }) {
  const c = { navy: "text-[#17243b]", green: "text-emerald-600", violet: "text-violet-600", red: "text-red-600", amber: "text-amber-600", blue: "text-sky-600" }[tone];
  return (
    <div className="rounded-[9px] border border-[#dce4ed] bg-white px-3 py-2 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex items-center justify-between gap-2 text-[12px] text-[#475569]">
        <span>{label}</span>
        {icon && <span className={tone === "navy" ? "text-brand" : c}>{icon}</span>}
      </div>
      <div className={clsx("mt-0.5 text-[19px] leading-tight font-bold tabular-nums", c)}>{inr(value)}</div>
      {hint && <div className="mt-1 text-[11px] text-muted">{hint}</div>}
    </div>
  );
}

/**
 * A row of filter / section links inside a finance page (entity, view, month …).
 * `dark` is the ERP 360 record-section strip (as FormTabs); the default is a light segmented strip.
 */
export function SubTabs({ label, items, dark = false, className }: { label: string; items: { href: string; label: ReactNode; active?: boolean }[]; dark?: boolean; className?: string }) {
  return (
    <nav aria-label={label} className={clsx("flex flex-wrap gap-1 rounded-[9px] p-1 text-[12px]", dark ? "bg-[#182a40] p-1.5" : "border border-[#dce4ed] bg-[#eef3f8]", className)}>
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={clsx(
            "rounded-[6px] px-2.5 py-1 whitespace-nowrap",
            dark ? (t.active ? "bg-[#e1ebf5] font-medium text-[#20354b]" : "text-white hover:bg-white/10") : t.active ? "bg-[#20354b] font-medium text-white" : "text-[#20354b] hover:bg-white",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** Horizontal bar used for category splits and budget vs actual (0–100% of max). */
export function Bar({ value, max, tone = "bg-navy" }: { value: number; max: number; tone?: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={clsx("h-full rounded-full", tone)} style={{ width: `${max > 0 ? Math.min(100, (100 * value) / max) : 0}%` }} />
    </div>
  );
}

/** Account / pool picker used by payment, transfer and refund forms. Same look as the form kit's SelectField. */
export function RefSelect({ name, options, label, required, defaultValue, wide, hint }: { name: string; label: string; required?: boolean; defaultValue?: string; wide?: boolean | "full"; hint?: ReactNode; options: { ref: string; label: string; balance: number; entity: Entity }[] }) {
  return (
    <SelectField id={name} name={name} label={label} required={required} value={defaultValue ?? ""} blank="Select…" wide={wide} hint={hint}>
      {options.map((o) => (
        <option key={o.ref} value={o.ref}>
          {o.label} — {inr(o.balance)} ({ENTITY_SHORT[o.entity]})
        </option>
      ))}
    </SelectField>
  );
}

/** A labelled input; the form kit's TextField with the field name as its id. */
export const FIELD = ({ label, name, type = "text", defaultValue, required, placeholder, step, min, wide, hint }: { label: string; name: string; type?: string; defaultValue?: string | number | null; required?: boolean; placeholder?: string; step?: string; min?: number; wide?: boolean | "full"; hint?: ReactNode }) => (
  <TextField id={name} label={label} name={name} type={type} value={defaultValue} required={required} placeholder={placeholder} step={step} min={min} wide={wide} hint={hint} />
);
