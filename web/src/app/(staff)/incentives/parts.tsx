import type { ReactNode } from "react";
import { FormActions, FormGrid, FormGroup, SelectField, TextField } from "@/components/form-sections";
import { ModuleTabs } from "@/components/ui";
import { inr, todayISO } from "@/lib/format";
import type { CommissionRule } from "@/lib/types-incentives";
import { logActivityAction } from "./actions";

export const money = (n: number) => inr(Math.round(n));
export const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

/** The HR incentives module's section tabs, shared by its three pages. Pass to PageHeader's `tabs`. */
export function IncentiveTabs({ active, admin, query = "" }: { active: "dashboard" | "earnings" | "admin"; admin: boolean; query?: string }) {
  const tabs: [string, string, string][] = [
    ["dashboard", "HR Dashboard", "/incentives"],
    ["earnings", "Commission & Earnings", "/incentives/earnings"],
    ...(admin ? ([["admin", "Admin Panel", "/incentives/admin"]] as [string, string, string][]) : []),
  ];
  return <ModuleTabs label="HR incentives" items={tabs.map(([k, l, href]) => ({ href: href + query, label: l, active: k === active }))} />;
}

export function Kpi({ label, value, sub, icon, tint }: { label: string; value: ReactNode; sub?: ReactNode; icon: ReactNode; tint: string }) {
  return (
    <div className={`flex items-center gap-3 rounded-[5px] border p-4 shadow-sm ${tint}`}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white/80">{icon}</span>
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-navy">{label}</div>
        <div className="text-xl font-semibold text-navy tabular-nums">{value}</div>
        {sub && <div className="truncate text-[11px] text-muted">{sub}</div>}
      </div>
    </div>
  );
}

/** Donut from a CSS conic gradient. */
export function Donut({ parts, children }: { parts: { value: number; color: string }[]; children: ReactNode }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  let acc = 0;
  const stops = total
    ? parts.filter((p) => p.value > 0).map((p) => {
        const from = (acc / total) * 360;
        acc += p.value;
        return `${p.color} ${from}deg ${(acc / total) * 360}deg`;
      })
    : ["#e9edf4 0deg 360deg"];
  return (
    <div className="relative grid size-40 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${stops.join(", ")})` }}>
      <div className="grid size-[68%] place-items-center rounded-full bg-white text-center">{children}</div>
    </div>
  );
}

export function LogActivityForm({ rules, back, staff, cols = 2 }: { rules: CommissionRule[]; back: string; staff?: { id: string; full_name: string }[]; cols?: 2 | 4 }) {
  const loggable = rules.filter((r) => r.loggable && r.active);
  return (
    <form action={logActivityAction}>
      <input type="hidden" name="back" value={back} />
      <FormGroup title="Activity" first>
        <FormGrid cols={cols}>
          {staff && <SelectField id="la-staff" label="For staff member" name="staff_id" blank="Me" options={staff.map((s) => [s.id, s.full_name] as const)} wide="full" />}
          <SelectField id="la-rule" label="Activity" name="rule_key" required wide="full" options={loggable.map((r) => [r.key, `${r.label} — ${r.unit === "admin configurable" ? "amount set by admin" : `${money(r.amount)} ${r.unit}`}`] as const)} />
          <TextField id="la-qty" label="Quantity" name="quantity" type="number" min={1} step={1} value={1} required />
          <TextField id="la-date" label="Date" name="occurred_on" type="date" required min="2000-01-01" max="2100-12-31" value={todayISO()} />
        </FormGrid>
      </FormGroup>
      <FormGroup title="Details">
        <FormGrid cols={cols}>
          <SelectField id="la-cat" label="Student type (admissions)" name="category" blank options={[["normal", "Normal"], ["college", "College"], ["corporate", "Corporate"]]} />
          <TextField id="la-amount" label="Proposed amount (tie-ups)" name="amount" type="number" min={0} placeholder="Only for admin-configurable items" />
          <TextField id="la-ref" label="Student / company / details" name="ref_label" placeholder="e.g. Arjun Patel review, ABC College MoU, Wipro interview" wide="full" />
          <TextField id="la-proof" label="Proof link" name="proof_url" type="url" placeholder="Review / video / document link (optional)" wide="full" />
        </FormGrid>
      </FormGroup>
      <FormActions><button className="btn-primary">Submit for approval</button></FormActions>
    </form>
  );
}
