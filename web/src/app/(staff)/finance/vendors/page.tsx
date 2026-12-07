import { Building2, History, Network } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { Kpi } from "@/components/finance-bits";
import { FormActions, FormGrid, FormSection, SelectField, TextField } from "@/components/form-sections";
import { Card, PageHeader } from "@/components/ui";
import { inr } from "@/lib/format";
import { saveVendorAction } from "../../actions";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";
import { loadFinance, unifiedLedger } from "../ledger";
import { PaymentsGrid } from "../payments-grid";

export const metadata = { title: "Vendor Management" };

/**
 * Vendors and sub-vendors with what each collected (student fees) and was paid (settlements and bill payments).
 * Uses the /vendors data and its save action; UPI, bank, IFSC, tax, address and active/removal aren't stored, so they aren't shown.
 */
export default async function FinanceVendorsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { d, allocations } = await loadFinance();
  const ledger = unifiedLedger(d, allocations);
  const parents = d.vendors.filter((v) => !v.parent_id);
  const subsOf = (id: string) => d.vendors.filter((s) => s.parent_id === id);
  const collected = (id: string, sub: boolean) => ledger.filter((r) => r.type === "Receipt" && (sub ? r.subId === id : r.vendorId === id)).reduce((a, r) => a + r.amount, 0);
  const paid = (id: string, sub: boolean) => ledger.filter((r) => r.type === "Payment" && (sub ? r.subId === id : r.vendorId === id)).reduce((a, r) => a + r.amount, 0);
  const history = typeof sp.history === "string" ? d.vendors.find((v) => v.id === sp.history) : undefined;
  const addUnder = typeof sp.add === "string" && parents.some((p) => p.id === sp.add) ? sp.add : "";

  const rows = parents.flatMap((v) => [
    { v, sub: false, subs: subsOf(v.id).length },
    ...subsOf(v.id).map((s) => ({ v: s, sub: true, subs: 0 })),
  ]);
  const totals = { c: parents.reduce((a, v) => a + collected(v.id, false), 0), p: parents.reduce((a, v) => a + paid(v.id, false), 0) };

  return (
    <>
      <PageHeader
        title={FINANCE_TITLE}
        subtitle="Vendor Management — vendors and the sub-vendors under them, what each collected from students and what they were paid. Open a vendor for allocations, installments and settlements."
        tabs={<FinanceTabs active="/finance/vendors" />}
        actions={<a href="#add-vendor" className="btn-primary">+ Add Vendor / Sub-vendor</a>}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-[9px] border border-[#dce4ed] bg-white px-3 py-2 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="text-[12px] text-[#475569]">Vendors / sub-vendors</div>
          <div className="mt-0.5 text-[19px] leading-tight font-bold text-[#17243b] tabular-nums">{parents.length} / {d.vendors.length - parents.length}</div>
        </div>
        <Kpi label="Collected via vendors" value={totals.c} tone="green" hint="student fees, all time" />
        <Kpi label="Paid to vendors" value={totals.p} tone="red" hint="settlements and bill payments" />
        <Kpi label="Collected, not yet paid out" value={totals.c - totals.p} tone="amber" />
      </div>

      <Card title="Vendors & sub-vendors" icon={<Network size={15} />} className="mt-5" bodyClass="p-3">
        <DataGrid
          fileName="vendors"
          minWidth="min-w-[60rem]"
          empty="No vendors yet."
          footer={<>Collected {inr(totals.c)} · Paid {inr(totals.p)}</>}
          columns={[
            { key: "vendor", label: "Vendor / Sub-vendor" }, { key: "subs", label: "Sub-vendors", align: "right" }, { key: "contact", label: "Contact person" },
            { key: "phone", label: "Phone" }, { key: "email", label: "Email" }, { key: "collected", label: "Collected", align: "right" }, { key: "paid", label: "Paid", align: "right" },
            { key: "act", label: "Action" },
          ]}
          rows={rows.map(({ v, sub, subs }) => {
            const c = collected(v.id, sub);
            const p = paid(v.id, sub);
            const parent = sub ? d.vendors.find((x) => x.id === v.parent_id) : undefined;
            return {
              key: v.id,
              className: sub ? "" : "font-semibold text-[#23354b]",
              values: [parent ? `${parent.name} → ${v.name}` : v.name, sub ? "" : subs, v.contact_person, v.phone, v.email, c, p, ""],
              cells: [
                sub ? <Link key="n" href={`/vendors/${v.id}`} className="pl-4 text-sm font-normal text-[#475569] hover:text-brand">↳ {v.name}</Link> : <Link key="n" href={`/vendors/${v.id}`} className="text-navy hover:text-brand">{v.name}</Link>,
                sub ? "" : subs,
                <span key="cp" className="font-normal">{v.contact_person ?? ""}</span>,
                <span key="ph" className="font-normal">{v.phone ?? ""}</span>,
                <span key="em" className="font-normal">{v.email ?? ""}</span>,
                <span key="c" className="text-emerald-700">{inr(c)}</span>,
                <span key="p" className="text-red-600">{inr(p)}</span>,
                <span key="a" className="flex flex-wrap gap-2 text-xs font-normal whitespace-nowrap">
                  {!sub && <Link href={`/finance/vendors?add=${v.id}#add-vendor`} className="text-navy underline hover:text-brand">+ Sub</Link>}
                  <Link href={`/finance/vendors?history=${v.id}#history`} className="text-navy underline hover:text-brand">History</Link>
                  <Link href={`/vendors/${v.id}`} className="text-navy underline hover:text-brand">Edit</Link>
                </span>,
              ],
            };
          })}
        />
        <p className="mt-2 text-[11px] text-muted">UPI, bank, IFSC, tax and address details aren&apos;t kept for vendors, and vendors can&apos;t be deactivated or removed here, so those columns are left out.</p>
      </Card>

      {history && (
        <Card title={`History — ${history.name}`} icon={<History size={15} />} className="mt-5" bodyClass="p-3" actions={<Link href="/finance/vendors" className="text-xs text-navy underline">Close</Link>}>
          <div id="history" />
          <PaymentsGrid rows={ledger.filter((r) => r.vendorId === history.id || r.subId === history.id)} fileName={`vendor-history-${history.name}`} empty="No payments for this vendor yet" />
        </Card>
      )}

      <form action={saveVendorAction}>
        <FormSection id="add-vendor" title="+ Add Vendor / Sub-vendor" note="Leave “Under vendor” empty to add a vendor; pick one to add a sub-vendor under it" className="mt-5">
          <FormGrid cols={4}>
            <SelectField id="parent_id" label="Under vendor" name="parent_id" value={addUnder} blank="— none (new vendor)" options={parents.map((p) => [p.id, p.name] as const)} />
            <TextField label="Name" name="name" required />
            <TextField label="Contact person" name="contact_person" />
            <TextField label="Phone" name="phone" />
            <TextField label="Email" name="email" type="email" />
          </FormGrid>
          <FormActions><button className="btn-primary"><Building2 size={14} /> Save vendor</button></FormActions>
        </FormSection>
      </form>
    </>
  );
}
