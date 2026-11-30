import { dueBalance, dueTotal, monthOf, type FinanceData } from "@/lib/finance";
import type { RentDue, Tenancy, UtilityBill } from "@/lib/types-finance";

/** Agreements run for 11 months; the rent is reviewed at every 11-month step from the start date. */
export const REVIEW_MONTHS = 11;

/** `iso` + `months`, keeping the day but never spilling into the next month (31 Jan + 1 → 28/29 Feb). */
export function plusMonths(iso: string, months: number) {
  const [y, m, day] = iso.slice(0, 10).split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(day, last));
  return first.toISOString().slice(0, 10);
}

/** Every month (YYYY-MM) from `from` to `to`, inclusive. */
export function monthRange(from: string, to: string) {
  const out: string[] = [];
  for (let x = from; x <= to && out.length < 600; x = plusMonths(`${x}-01`, 1).slice(0, 7)) out.push(x);
  return out;
}

/** 11-month review dates from the agreement start: all that have passed (up to `today`) plus the next upcoming one. */
export function reviewDates(start: string, today: string) {
  const out: string[] = [];
  for (let k = 1; k < 120; k++) {
    const dt = plusMonths(start, REVIEW_MONTHS * k);
    out.push(dt);
    if (dt > today) break;
  }
  return out;
}

export const nextReview = (start: string, today: string) => reviewDates(start, today).at(-1)!;

/** Utility bills charged to the tenant of this tenancy for one month (bills raised against the home without a tenancy count too). */
export function tenantBills(d: FinanceData, t: Tenancy, month: string): UtilityBill[] {
  return d.bills.filter((b) => b.bill_month === month && b.payer === "tenant" && (b.tenancy_id === t.id || (!b.tenancy_id && b.unit_id === t.unit_id)));
}

const sum = (xs: UtilityBill[]) => xs.reduce((a, b) => a + Number(b.amount), 0);

/** One tenancy's bill for one month: the raised rent due when it exists (Generated), else the agreement rates plus that month's bills (Draft). */
export function monthBill(d: FinanceData, t: Tenancy, month: string) {
  const due: RentDue | undefined = d.dues.find((r) => r.tenancy_id === t.id && r.period === month);
  const bills = tenantBills(d, t, month);
  const eb = sum(bills.filter((b) => b.utility === "electricity"));
  const waterBills = bills.filter((b) => b.utility === "water");
  const water = waterBills[0];
  const rent = due ? Number(due.rent) : Number(t.monthly_rent);
  const maint = due ? Number(due.maintenance) : Number(t.maintenance_charge);
  const total = due ? dueTotal(due) : rent + maint + sum(bills);
  return {
    due,
    rent,
    maint,
    eb,
    waterAmount: sum(waterBills),
    prev: water?.prev_reading ?? null,
    curr: water?.curr_reading ?? null,
    used: water && water.prev_reading != null && water.curr_reading != null ? Number(water.curr_reading) - Number(water.prev_reading) : null,
    total,
    paid: due ? Number(due.paid) : 0,
    balance: due ? dueBalance(due) : null,
    generated: !!due,
  };
}

/** The months a tenancy is billable in: from its start (or the month it was added to the ERP) to this month or its exit. */
export const billableFrom = (t: Tenancy) => [monthOf(t.start_date), monthOf(t.created_at ?? t.start_date)].sort().at(-1)!;

/**
 * The rates actually charged, read from the raised monthly dues: a new row each time the rent or maintenance changed.
 * Falls back to the agreement's current rates when nothing has been raised yet.
 */
export function rateHistory(t: Tenancy, dues: RentDue[]) {
  const rows: { effective: string; rent: number; maint: number; change: number | null; source: string }[] = [];
  for (const r of [...dues].sort((a, b) => a.period.localeCompare(b.period))) {
    const last = rows.at(-1);
    if (last && last.rent === Number(r.rent) && last.maint === Number(r.maintenance)) continue;
    rows.push({ effective: `${r.period}-01`, rent: Number(r.rent), maint: Number(r.maintenance), change: last ? Number(r.rent) - last.rent : null, source: last ? "Rate change in raised dues" : "Opening (first raised due)" });
  }
  const last = rows.at(-1);
  if (!last) rows.push({ effective: t.start_date, rent: Number(t.monthly_rent), maint: Number(t.maintenance_charge), change: null, source: "Agreement (no dues raised yet)" });
  else if (t.status !== "ended" && (last.rent !== Number(t.monthly_rent) || last.maint !== Number(t.maintenance_charge)))
    rows.push({ effective: "Next due", rent: Number(t.monthly_rent), maint: Number(t.maintenance_charge), change: Number(t.monthly_rent) - last.rent, source: "Agreement edited — applies to dues raised from now on" });
  return rows;
}
