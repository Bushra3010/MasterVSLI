import "server-only";
import { POOLS, refLabel, type FinanceData } from "@/lib/finance";
import { inr } from "@/lib/format";
import { getFinance } from "@/lib/server";
import { getStore } from "@/lib/session";
import type { Allocation } from "@/lib/types";
import type { Entity } from "@/lib/types-finance";

/** What kind of money movement a ledger row is (drives the Income / Rental advance / vendor filters). */
export type LedgerKind = "fee" | "rent" | "deposit" | "refund" | "invoice" | "income" | "expense" | "settlement" | "vendor-payment" | "payroll";

export type LedgerRow = {
  key: string;
  date: string;
  type: "Receipt" | "Payment";
  kind: LedgerKind;
  source: string;
  href: string;
  entity: Entity;
  party: string;
  category: string;
  vendor: string;
  vendorId: string;
  sub: string;
  subId: string;
  mode: string;
  account: string;
  amount: number;
  reference: string;
  /** A document we can open for this row (fee receipt, invoice); none for the rest. */
  proof?: { href: string; label: string };
};

/** The finance data plus the fee allocations (which vendor collected a student's fee). Loaded in parallel. */
export async function loadFinance() {
  const [fin, store] = await Promise.all([getFinance(), getStore()]);
  const [d, allocations] = await Promise.all([fin.load(), store.select<Allocation>("fee_allocations").catch(() => [] as Allocation[])]);
  return { d, allocations };
}

/** One row per receipt or payment across every finance source, newest first. */
export function unifiedLedger(d: FinanceData, allocations: Allocation[] = []): LedgerRow[] {
  const out: LedgerRow[] = [];
  const vendorById = new Map(d.vendors.map((v) => [v.id, v]));
  const allocVendor = new Map(allocations.map((a) => [a.id, a.vendor_id]));
  /** A vendor id may be a sub-vendor: split it into vendor + sub-vendor. */
  const party = (id?: string | null) => {
    const v = id ? vendorById.get(id) : undefined;
    if (!v) return { vendor: "", vendorId: "", sub: "", subId: "" };
    const parent = v.parent_id ? vendorById.get(v.parent_id) : undefined;
    return parent ? { vendor: parent.name, vendorId: parent.id, sub: v.name, subId: v.id } : { vendor: v.name, vendorId: v.id, sub: "", subId: "" };
  };
  const account = (id?: string | null, fallback = "") => (id ? refLabel(`account:${id}`, d.accounts) : fallback);
  const blank = { vendor: "", vendorId: "", sub: "", subId: "", mode: "", account: "", reference: "" };

  for (const p of d.feePayments) {
    const inst = d.installments.find((i) => i.id === p.installment_id);
    const viaSub = party(inst?.sub_vendor_id);
    const viaAlloc = party(inst ? allocVendor.get(inst.allocation_id) : null);
    const v = viaSub.vendorId ? viaSub : viaAlloc;
    out.push({
      ...blank, ...v, key: `fee-${p.id}`, kind: "fee", date: p.paid_at.slice(0, 10), type: "Receipt", source: "Student fees", href: `/students/${p.student_id}`, entity: "mastervlsi",
      party: d.students.find((s) => s.id === p.student_id)?.full_name ?? "Student", category: "Student fees", mode: p.mode,
      account: account((p as typeof p & { account_id?: string | null }).account_id, refLabel(POOLS.fees, d.accounts)), amount: Number(p.amount), reference: p.reference ?? "",
      proof: { href: `/fees/receipt/${p.id}`, label: "View" },
    });
  }
  for (const p of d.tenantPayments) {
    const t = d.tenancies.find((x) => x.id === p.tenancy_id);
    const unit = d.units.find((u) => u.id === t?.unit_id)?.code ?? "";
    const tenant = d.tenants.find((x) => x.id === t?.tenant_id)?.full_name ?? "Tenant";
    const label = { rent: "Rent", deposit: "Rental advance (security deposit)", utility: "Utilities recovered", maintenance: "Maintenance recovered", other: "Other", refund: "Rental advance refund" }[p.kind];
    out.push({
      ...blank, key: `rent-${p.id}`, kind: p.kind === "deposit" ? "deposit" : p.kind === "refund" ? "refund" : "rent", date: p.paid_on, type: p.kind === "refund" ? "Payment" : "Receipt", source: "Rental",
      href: `/finance/tenants/${p.tenancy_id}`, entity: "property", party: unit ? `${tenant} · ${unit}` : tenant, category: label, mode: p.mode,
      account: account(p.account_id, refLabel(POOLS.rent, d.accounts)), amount: Number(p.amount), reference: p.reference ?? "",
    });
  }
  for (const i of d.invoices)
    if (i.status === "paid") {
      const entity: Entity = i.company === "mastervlsi" ? "mastervlsi" : "enrich";
      out.push({
        ...blank, key: `inv-${i.id}`, kind: "invoice", date: i.paid_on ?? i.issue_date, type: "Receipt", source: "Invoice", href: `/finance/income?entity=${entity}`, entity,
        party: i.description ?? `Invoice ${i.invoice_no}`, category: "Projects & services", amount: Number(i.amount), reference: i.invoice_no, proof: { href: `/enrich/invoice/${i.id}`, label: "View" },
      });
    }
  for (const e of d.entries) {
    const entity: Entity = e.company === "enrich" ? "enrich" : "mastervlsi";
    const v = party(e.vendor_id);
    out.push({
      ...blank, ...v, key: `entry-${e.id}`, kind: e.kind === "income" ? "income" : e.kind === "settlement" ? "settlement" : "expense", date: e.entry_date, type: e.kind === "income" ? "Receipt" : "Payment",
      source: e.kind === "income" ? "Other income" : e.kind === "settlement" ? "Vendor settlement" : "Cash book", href: `/accounts?company=${entity}`, entity,
      party: e.note || v.sub || v.vendor || e.category, category: e.kind === "settlement" ? "Vendor / training partner" : e.category, account: account(e.account_id), amount: Number(e.amount), reference: e.reference ?? "",
    });
  }
  for (const p of d.fundPayments) {
    const exp = d.expenses.find((e) => e.id === p.expense_id);
    const src = d.sources.filter((s) => s.payment_id === p.id);
    out.push({
      ...blank, ...party(p.vendor_id ?? exp?.vendor_id), key: `pay-${p.id}`, kind: "vendor-payment", date: p.paid_on, type: "Payment", source: "Vendor payment", href: "/finance/pay",
      entity: exp?.entity ?? src[0]?.entity ?? "mastervlsi", party: p.payee, category: exp?.category ?? "", mode: src.length > 1 ? "Multi-source" : "",
      account: src.map((s) => `${refLabel(s.source_ref, d.accounts)} ${inr(Number(s.amount))}`).join(" + "), amount: Number(p.total), reference: p.reference ?? "",
    });
  }
  for (const p of d.payroll)
    if (p.status === "paid") {
      const s = d.staff.find((x) => x.id === p.staff_id);
      out.push({
        ...blank, key: `payroll-${p.id}`, kind: "payroll", date: (p.paid_at ?? `${p.month}-28`).slice(0, 10), type: "Payment", source: "Payroll", href: "/hr",
        entity: (s as typeof s & { company?: string })?.company === "enrich" ? "enrich" : "mastervlsi", party: s?.full_name ?? "Staff", category: "Staff salary", amount: Number(p.net), reference: `Payroll ${p.month}`,
      });
    }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Receipts that count as income (deposits are held, not earned). */
export const isIncome = (r: LedgerRow) => r.type === "Receipt" && r.kind !== "deposit";
/** Signed amount: + for money in, − for money out. */
export const signed = (r: LedgerRow) => (r.type === "Receipt" ? r.amount : -r.amount);
