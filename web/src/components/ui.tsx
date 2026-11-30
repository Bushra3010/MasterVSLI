import clsx from "clsx";
import type { ReactNode } from "react";

/**
 * The ERP 360 module header: a dark band with the module name in orange, actions on the right,
 * and (optionally) the module's section tabs as a strip along its bottom edge.
 */
export function PageHeader({ title, subtitle, actions, tabs }: { title: string; subtitle?: string; actions?: ReactNode; tabs?: ReactNode }) {
  return (
    <div className="mb-4 overflow-hidden rounded-[9px] bg-[linear-gradient(110deg,#17283e,#28445e)] text-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <h1 className="text-[18px] font-bold text-[#ffac72]">
            <span className="text-white/90">MASTERVLSI</span> <span className="text-white/50">·</span> {title}
          </h1>
          {subtitle && <p className="mt-0.5 max-w-3xl text-[12px] text-slate-300">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2 text-ink">{actions}</div>}
      </div>
      {tabs && <div className="border-t border-white/10 bg-[#182a40] px-2 py-1.5">{tabs}</div>}
    </div>
  );
}

/** The section tabs of a module (Overview, Personal Information, Education …), as links. Pass to PageHeader's `tabs`. */
export function ModuleTabs({ items, label }: { items: { href: string; label: ReactNode; active?: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1">
      {items.map((t) => (
        <a
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={clsx("rounded-[6px] px-2.5 py-1 text-[12px] whitespace-nowrap", t.active ? "bg-[#e1ebf5] font-medium text-[#20354b]" : "text-white hover:bg-white/10")}
        >
          {t.label}
        </a>
      ))}
    </nav>
  );
}

export function Card({ title, icon, actions, children, className, bodyClass }: {
  title?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <section className={clsx("overflow-hidden rounded-[9px] border border-[#dce4ed] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]", className)}>
      {title && (
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3 text-navy">
          <h2 className="flex items-center gap-2 text-[15px] font-bold text-[#23354b] [&_svg]:text-brand">
            {icon}
            {title}
          </h2>
          {actions}
        </header>
      )}
      <div className={clsx("p-4", bodyClass)}>{children}</div>
    </section>
  );
}

const tones = {
  slate: "bg-slate-100 text-slate-700",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  blue: "bg-blue-50 text-blue-700 ring-blue-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
} as const;
export type Tone = keyof typeof tones;

export function Badge({ tone = "slate", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ring-transparent", tones[tone])}>
      {children}
    </span>
  );
}

const statusTone: Record<string, Tone> = {
  active: "green",
  on_hold: "amber",
  expired: "red",
  completed: "blue",
  dropped: "slate",
  paid: "green",
  partial: "amber",
  pending: "slate",
  overdue: "red",
  open: "green",
  upcoming: "blue",
  closed: "slate",
  yes: "green",
  no: "red",
};
export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={statusTone[status] ?? "slate"}>{status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())}</Badge>;
}

/** Compact KPI tile, as on the ERP 360 overview strips: label on top, figure below. */
export function Stat({ label, value, hint, tone = "navy", icon }: { label: string; value: ReactNode; hint?: string; tone?: "navy" | "green" | "amber" | "red" | "blue"; icon?: ReactNode }) {
  const color = { navy: "text-brand", green: "text-emerald-600", amber: "text-amber-600", red: "text-red-600", blue: "text-sky-600" }[tone];
  return (
    <div className="rounded-[9px] border border-[#dce4ed] bg-white px-3 py-2 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex items-center justify-between gap-2 text-[12px] text-[#475569]">
        <span>{label}</span>
        {icon && <span className={color}>{icon}</span>}
      </div>
      <div className={clsx("mt-0.5 text-[19px] leading-tight font-bold tabular-nums", tone === "navy" ? "text-[#17243b]" : color)}>{value}</div>
      {hint && <div className="mt-1 text-[11px] text-muted">{hint}</div>}
    </div>
  );
}

export function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(110px,40%)_1fr] gap-2 py-1 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium break-words">{value || <span className="text-slate-300">—</span>}</dd>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-muted">{children}</div>;
}

export function Progress({ value, tone }: { value: number; tone?: "green" | "amber" | "red" }) {
  const t = tone ?? (value >= 75 ? "green" : value >= 60 ? "amber" : "red");
  const bg = { green: "bg-emerald-500", amber: "bg-amber-500", red: "bg-red-500" }[t];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={clsx("h-full rounded-full", bg)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}
