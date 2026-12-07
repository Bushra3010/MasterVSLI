import { Building2, Network } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, FormSection, RecordEditor, TextField } from "@/components/form-sections";
import { Card, PageHeader, Stat } from "@/components/ui";
import { inr } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { saveVendorAction } from "../actions";

export const metadata = { title: "Vendors & sub-vendors" };

export default async function VendorsPage() {
  const repo = await getRepo();
  const [{ vendors, allocations, installments, payments }, entries] = await Promise.all([repo.ledger(), repo.financeEntries()]);
  const parents = vendors.filter((v) => !v.parent_id);
  const allocVendor = new Map(allocations.map((a) => [a.id, a.vendor_id]));
  const instById = new Map(installments.map((i) => [i.id, i]));

  const rows = parents.map((v) => {
    const inst = installments.filter((i) => allocVendor.get(i.allocation_id) === v.id);
    const allocated = allocations.filter((a) => a.vendor_id === v.id).reduce((a, x) => a + Number(x.amount), 0);
    const received = inst.reduce((a, i) => a + Number(i.paid_amount), 0);
    const settled = entries.filter((e) => e.kind === "settlement" && e.vendor_id === v.id).reduce((a, e) => a + Number(e.amount), 0);
    const subs = vendors
      .filter((s) => s.parent_id === v.id)
      .map((s) => {
        const si = inst.filter((i) => i.sub_vendor_id === s.id);
        const ids = new Set(si.map((i) => i.id));
        return {
          s,
          due: si.reduce((a, i) => a + Number(i.amount), 0),
          paid: si.reduce((a, i) => a + Number(i.paid_amount), 0),
          students: new Set(si.map((i) => i.student_id)).size,
          payments: payments.filter((p) => ids.has(p.installment_id)).length,
        };
      });
    return { v, allocated, received, settled, students: new Set(inst.map((i) => i.student_id)).size, subs };
  });
  const tot = (k: "allocated" | "received" | "settled") => rows.reduce((a, r) => a + r[k], 0);
  const lastPaid = (vendorId: string) =>
    payments.find((p) => allocVendor.get(instById.get(p.installment_id)?.allocation_id ?? "") === vendorId)?.paid_at;

  return (
    <>
      <PageHeader
        title="Vendor & Sub-vendor Management 360°"
        subtitle="Vendors & sub-vendors — create vendors and the sub-vendors under them, and see what each has been allocated, collected and settled."
        actions={<Link href="/accounts" className="btn-ghost">Record a settlement →</Link>}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Vendors / sub-vendors" value={`${parents.length} / ${vendors.length - parents.length}`} />
        <Stat label="Allocated to vendors" value={inr(tot("allocated"))} tone="blue" />
        <Stat label="Collected via vendors" value={inr(tot("received"))} tone="green" />
        <Stat label="Settled with vendors" value={inr(tot("settled"))} tone="amber" hint={`${inr(tot("received") - tot("settled"))} collected but not settled`} />
      </div>

      <Card title="Vendor payments summary" icon={<Network size={15} />} className="mt-5">
        <DataGrid
          fileName="vendor-payments"
          minWidth="min-w-[60rem]"
          empty="No vendors yet."
          footer={<>Allocated {inr(tot("allocated"))} · Collected {inr(tot("received"))} · Settled {inr(tot("settled"))}</>}
          columns={[
            { key: "vendor", label: "Vendor → sub-vendor" }, { key: "level", label: "Level" }, { key: "students", label: "Students", align: "right" },
            { key: "alloc", label: "Allocated / due", align: "right" }, { key: "collected", label: "Collected", align: "right" }, { key: "pending", label: "Pending", align: "right" },
            { key: "settled", label: "Settled", align: "right" }, { key: "payments", label: "Payments" },
          ]}
          rows={rows.flatMap(({ v, allocated, received, settled, students, subs }) => {
            const last = lastPaid(v.id);
            return [
              {
                key: v.id,
                className: "font-semibold text-[#23354b]",
                values: [v.name, "Vendor", students, allocated, received, allocated - received, settled, last ? `last ${new Date(last).toLocaleDateString("en-IN")}` : ""],
                cells: [
                  <Link key="n" href={`/vendors/${v.id}`} className="text-navy hover:text-brand">{v.name}</Link>,
                  "Vendor", students, inr(allocated),
                  <span key="c" className="text-emerald-700">{inr(received)}</span>,
                  <span key="p" className="text-amber-700">{inr(allocated - received)}</span>,
                  inr(settled),
                  <span key="l" className="text-xs font-normal text-muted">{last ? `last ${new Date(last).toLocaleDateString("en-IN")}` : "—"}</span>,
                ],
              },
              ...subs.map(({ s, due, paid, students: n, payments: p }) => ({
                key: s.id,
                values: [`${v.name} → ${s.name}`, "Sub-vendor", n, due, paid, due - paid, "", p],
                cells: [
                  <Link key="n" href={`/vendors/${s.id}`} className="pl-4 text-sm text-[#475569] hover:text-brand">↳ {s.name}</Link>,
                  "Sub-vendor", n, inr(due), inr(paid), inr(due - paid),
                  <span key="s" className="text-muted">—</span>,
                  p,
                ],
              })),
            ];
          })}
        />
      </Card>

      <Card title="Create vendor → sub-vendor" icon={<Building2 size={15} />} className="mt-5" actions={<a href="#add-vendor" className="text-xs text-brand">+ Add vendor</a>}>
        {parents.map((v) => {
          const subs = vendors.filter((s) => s.parent_id === v.id);
          return (
            <RecordEditor key={v.id} title={<Link href={`/vendors/${v.id}`} className="hover:text-brand">{v.name}</Link>} meta={[v.contact_person, v.phone, `${subs.length} sub-vendor${subs.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}>
              <form action={saveVendorAction}>
                <input type="hidden" name="id" value={v.id} />
                <FormGroup title="Vendor details" first>
                  <FormGrid cols={4}>
                    <TextField label="Vendor name" name="name" value={v.name} required />
                    <TextField label="Contact person" name="contact_person" value={v.contact_person} />
                    <TextField label="Phone" name="phone" value={v.phone} />
                    <TextField label="Email" name="email" type="email" value={v.email} />
                  </FormGrid>
                </FormGroup>
                <FormActions><button className="btn-primary">Save</button></FormActions>
              </form>
              <FormGroup title={`Sub-vendors under ${v.name}`}>
                {subs.map((s) => (
                  <RecordEditor key={s.id} title={<Link href={`/vendors/${s.id}`} className="hover:text-brand">{s.name}</Link>} meta={[s.contact_person, s.phone].filter(Boolean).join(" · ")}>
                    <form action={saveVendorAction}>
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="parent_id" value={v.id} />
                      <FormGrid cols={3}>
                        <TextField label="Sub-vendor name" name="name" value={s.name} required />
                        <TextField label="Contact person" name="contact_person" value={s.contact_person} />
                        <TextField label="Phone" name="phone" value={s.phone} />
                      </FormGrid>
                      <FormActions><button className="btn-primary">Save</button></FormActions>
                    </form>
                  </RecordEditor>
                ))}
                {!subs.length && <p className="text-xs text-muted">No sub-vendors yet.</p>}
              </FormGroup>
              <form action={saveVendorAction}>
                <input type="hidden" name="parent_id" value={v.id} />
                <FormGroup title="Add sub-vendor">
                  <FormGrid cols={3}>
                    <TextField label="Sub-vendor name" name="name" required placeholder={`New sub-vendor under ${v.name}`} />
                    <TextField label="Contact person" name="contact_person" />
                    <TextField label="Phone" name="phone" />
                  </FormGrid>
                </FormGroup>
                <FormActions><button className="btn-primary">+ Add</button></FormActions>
              </form>
            </RecordEditor>
          );
        })}
        {!parents.length && <p className="text-sm text-muted">No vendors yet. Add one below.</p>}
      </Card>

      <form action={saveVendorAction}>
        <FormSection id="add-vendor" title="Add vendor" note="Add its sub-vendors afterwards from the vendor's record above" className="mt-5">
          <FormGroup title="Vendor details" first>
            <FormGrid cols={4}>
              <TextField label="Vendor name" name="name" required />
              <TextField label="Contact person" name="contact_person" />
              <TextField label="Phone" name="phone" />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">+ Add vendor</button></FormActions>
        </FormSection>
      </form>
    </>
  );
}
