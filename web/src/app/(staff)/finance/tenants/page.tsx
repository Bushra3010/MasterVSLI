import { CheckCircle2, Home, Plus } from "lucide-react";
import Link from "next/link";
import { DataGrid } from "@/components/data-grid";
import { ActionForm } from "@/components/finance-ui";
import { FIELD, Kpi, RefSelect } from "@/components/finance-bits";
import { CheckField, FormActions, FormGrid, FormGroup, RecordEditor, SelectField, TextField } from "@/components/form-sections";
import { FormTabs } from "@/components/form-tabs";
import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { balanceSheet, dueBalance, monthOf, tenancyView } from "@/lib/finance";
import { inr } from "@/lib/format";
import { getFinance } from "@/lib/server";
import { addTenantAction, raiseDuesAction, saveFinanceRow } from "../actions";
import { FINANCE_TITLE, FinanceTabs } from "../finance-tabs";

export const metadata = { title: "Rental income — tenants" };

const MAINTAIN = [
  "Tenant basic details & KYC",
  "Property / unit details",
  "Rental agreement details",
  "Monthly rent & due date",
  "Security deposit (advance)",
  "Utility details (electricity, water)",
  "Maintenance / repair requests",
  "Payments & receipts history",
  "Outstanding / dues",
  "Exit & settlement / refund",
  "All related documents",
];

export default async function TenantsPage() {
  const d = await (await getFinance()).load();
  const month = monthOf(d.today);
  const occupied = d.tenancies.filter((t) => t.status !== "ended");
  const views = occupied.map((t) => tenancyView(d, t));
  const byUnit = new Map(views.map((v) => [v.t.unit_id, v]));
  const dueThisMonth = views.reduce((a, v) => a + (v.current ? dueBalance(v.current) + Number(v.current.paid) : 0), 0);
  const collectedThisMonth = d.tenantPayments.filter((p) => p.kind !== "deposit" && p.kind !== "refund" && monthOf(p.paid_on) === month).reduce((a, p) => a + Number(p.amount), 0);
  const outstanding = views.reduce((a, v) => a + v.outstanding, 0);
  const deposits = views.reduce((a, v) => a + v.depositHeld, 0);
  const vacant = d.units.filter((u) => !byUnit.has(u.id));
  const refs = balanceSheet(d).filter((r) => r.entity === "property");

  return (
    <>
      <PageHeader
        title={FINANCE_TITLE}
        subtitle="Rental income — tenants: every home, its tenant, agreement, monthly rent, deposit, utilities, maintenance, payments and exit settlement."
        tabs={<FinanceTabs active="/finance/tenants" />}
        actions={
          <form action={async () => { "use server"; await raiseDuesAction(); }}>
            <button className="btn-ghost">Raise this month&apos;s rent dues</button>
          </form>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Homes" value={d.units.length} hint={`${occupied.length} occupied · ${vacant.length} vacant`} />
        <Kpi label="Rent billed this month" value={dueThisMonth} tone="blue" />
        <Kpi label="Collected this month" value={collectedThisMonth} tone="green" />
        <Kpi label="Outstanding" value={outstanding} tone="red" />
        <Kpi label="Security deposits held" value={deposits} tone="violet" />
        <Stat label="Tenants with overdue rent" value={views.filter((v) => v.overdue.length).length} tone="amber" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title={`Rental income — tenants (${d.units.length} homes)`} icon={<Home size={15} />} className="xl:col-span-2" bodyClass="p-3">
          <DataGrid
            fileName="tenants"
            minWidth="min-w-[48rem]"
            empty="Add a property and its homes below to start."
            footer={<>Rent {inr(views.reduce((t, v) => t + Number(v.t.monthly_rent), 0))} · Outstanding {inr(outstanding)}</>}
            columns={[
              { key: "n", label: "#", align: "right" }, { key: "home", label: "Home" }, { key: "tenant", label: "Tenant" }, { key: "rent", label: "Monthly rent", align: "right" },
              { key: "due", label: "Due day" }, { key: "month", label: "This month" }, { key: "out", label: "Outstanding", align: "right" }, { key: "open", label: "" },
            ]}
            rows={d.units.map((u, i) => {
              const v = byUnit.get(u.id);
              if (!v)
                return {
                  key: u.id,
                  className: "text-muted",
                  values: [i + 1, u.code, "Vacant", "", "", "", "", ""],
                  cells: [i + 1, <span key="h" className="font-medium text-ink">{u.code}</span>, <span key="t" className="italic">— Vacant —</span>, "", "", "", "", ""],
                };
              const cur = v.current;
              const state = !cur ? "—" : dueBalance(cur) === 0 ? "Paid" : cur.due_date < d.today ? "Overdue" : Number(cur.paid) > 0 ? "Partial" : "Due";
              return {
                key: u.id,
                values: [i + 1, `${u.code} ${u.unit_type ?? ""}`, `${v.tenant.full_name} ${v.tenant.phone ?? ""}`, Number(v.t.monthly_rent), v.t.due_day, state, v.outstanding, v.t.status === "notice" ? "Notice" : ""],
                cells: [
                  i + 1,
                  <span key="h" className="font-medium">{u.code}<span className="block text-[11px] font-normal text-muted">{u.unit_type}</span></span>,
                  <span key="t"><Link href={`/finance/tenants/${v.t.id}`} className="font-medium text-navy hover:text-brand">{v.tenant.full_name}</Link><span className="block text-[11px] text-muted">{v.tenant.phone}</span></span>,
                  inr(Number(v.t.monthly_rent)),
                  `${v.t.due_day}th`,
                  <Badge key="s" tone={state === "Paid" ? "green" : state === "Overdue" ? "red" : state === "Partial" ? "amber" : "slate"}>{state}</Badge>,
                  <span key="o" className={v.outstanding ? "text-red-600" : ""}>{inr(v.outstanding)}</span>,
                  <span key="l" className="whitespace-nowrap"><Link href={`/finance/tenants/${v.t.id}`} className="text-xs text-navy underline">Open record</Link>{v.t.status === "notice" && <Badge tone="amber">Notice</Badge>}</span>,
                ],
              };
            })}
          />
        </Card>

        <Card title="What to maintain against each tenant" icon={<CheckCircle2 size={15} />}>
          <ul className="space-y-1.5 text-sm">
            {MAINTAIN.map((m) => <li key={m} className="flex gap-2"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" />{m}</li>)}
          </ul>
          <p className="mt-3 text-xs text-muted">One-time setup per tenant, then monthly tracking of rent, bills, maintenance, payments and documents.</p>
        </Card>

        <Card title="Add tenant" icon={<Plus size={15} />} className="xl:col-span-2">
          <ActionForm action={addTenantAction} submit="Add tenant" className="">
            <FormTabs
              tabs={[
                {
                  id: "tenant-home",
                  label: "Tenant & Home",
                  content: (
                    <FormGroup title="Tenant & home" first>
                      <FormGrid cols={4}>
                        <SelectField id="unit_id" label="Home / unit *" name="unit_id" value={vacant[0]?.id ?? "__new"}>
                          {vacant.map((u) => <option key={u.id} value={u.id}>{u.code}{u.unit_type ? ` · ${u.unit_type}` : ""}</option>)}
                          <option value="__new">+ New home (fill in below)</option>
                        </SelectField>
                        <FIELD label="Tenant full name *" name="full_name" required />
                        <FIELD label="Mobile" name="phone" />
                        <FIELD label="Email" name="email" type="email" />
                      </FormGrid>
                    </FormGroup>
                  ),
                },
                {
                  id: "tenant-kyc",
                  label: "KYC & Emergency Contact",
                  content: (
                    <FormGroup title="KYC & emergency contact" first>
                      <FormGrid cols={4}>
                        <SelectField id="id_proof_type" label="ID proof" name="id_proof_type"><option>Aadhaar</option><option>PAN</option><option>Passport</option><option>Driving licence</option><option>Voter ID</option></SelectField>
                        <FIELD label="ID proof number" name="id_proof_no" />
                        <FIELD label="Occupation" name="occupation" />
                        <FIELD label="Family members" name="family_members" type="number" min={1} />
                        <FIELD label="Permanent address" name="permanent_address" wide />
                        <FIELD label="Emergency contact name" name="emergency_name" />
                        <FIELD label="Emergency contact mobile" name="emergency_phone" />
                        <CheckField label="KYC verified" name="kyc_verified" />
                        <CheckField label="Police verified" name="police_verified" />
                      </FormGrid>
                    </FormGroup>
                  ),
                },
                {
                  id: "tenant-new-home",
                  label: "New Home",
                  content: (
                    <FormGroup title={`New home ${vacant.length ? "(only when “+ New home” is chosen above)" : "— no vacant homes yet, add it here"}`} first>
                      <FormGrid cols={3}>
                        <SelectField id="new_property_id" label="Property" name="new_property_id" value={d.properties[0]?.id ?? "__new"}>
                          {d.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          <option value="__new">+ New property</option>
                        </SelectField>
                        <FIELD label="New property name" name="new_property_name" placeholder="e.g. Vijayanagar Homes" />
                        <FIELD label="City" name="new_property_city" placeholder="Mysuru" />
                        <FIELD label="Home name / no. *" name="new_unit_code" placeholder="Home 01" />
                        <FIELD label="Type" name="new_unit_type" placeholder="2BHK" />
                      </FormGrid>
                    </FormGroup>
                  ),
                },
                {
                  id: "tenant-agreement",
                  label: "Agreement & Rent",
                  content: (
                    <FormGroup title="Agreement & rent" first>
                      <FormGrid cols={4}>
                        <FIELD label="Agreement no." name="agreement_no" placeholder="RENT-007" />
                        <FIELD label="Start date *" name="start_date" type="date" required defaultValue={d.today} />
                        <FIELD label="End date" name="end_date" type="date" />
                        <FIELD label="Monthly rent (₹) *" name="monthly_rent" type="number" required min={1} />
                        <FIELD label="Rent due day (1–28)" name="due_day" type="number" defaultValue={5} min={1} />
                        <FIELD label="Maintenance / month (₹)" name="maintenance_charge" type="number" defaultValue={0} min={0} />
                        <FIELD label="Security deposit (₹)" name="security_deposit" type="number" defaultValue={0} min={0} />
                        <FIELD label="Yearly escalation %" name="escalation_pct" type="number" step="0.5" defaultValue={5} />
                        <FIELD label="Notice period (days)" name="notice_days" type="number" defaultValue={30} />
                      </FormGrid>
                    </FormGroup>
                  ),
                },
                {
                  id: "tenant-deposit",
                  label: "Deposit Received",
                  content: (
                    <FormGroup title="Deposit received" first>
                      <FormGrid cols={4}>
                        <FIELD label="Deposit received now (₹)" name="deposit_received" type="number" defaultValue={0} min={0} />
                        <SelectField id="deposit_mode" label="Deposit mode" name="deposit_mode"><option>Bank transfer</option><option>UPI</option><option>Cash</option><option>Cheque</option></SelectField>
                        <RefSelect name="deposit_account" label="Deposit received into" options={refs.filter((r) => r.ref.startsWith("account:"))} wide />
                      </FormGrid>
                    </FormGroup>
                  ),
                },
              ]}
            />
          </ActionForm>
        </Card>

        <Card title="Properties & homes">
          {d.properties.map((p) => {
            const homes = d.units.filter((u) => u.property_id === p.id);
            return (
              <RecordEditor key={p.id} title={p.name} meta={[p.city, `${homes.length} home${homes.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}>
                <form action={saveFinanceRow.bind(null, "properties")}>
                  <input type="hidden" name="id" value={p.id} />
                  <FormGroup title="Property" first>
                    <FormGrid cols={2}>
                      <TextField label="Property name" name="name" value={p.name} required />
                      <TextField label="City" name="city" value={p.city} />
                    </FormGrid>
                  </FormGroup>
                  <FormActions><button className="btn-primary">Save</button></FormActions>
                </form>
                <FormGroup title="Homes">
                  {homes.map((u) => (
                    <RecordEditor key={u.id} title={u.code} meta={[u.unit_type, u.floor && `floor ${u.floor}`].filter(Boolean).join(" · ")}>
                      <form action={saveFinanceRow.bind(null, "property_units")}>
                        <input type="hidden" name="id" value={u.id} />
                        <FormGrid cols={2}>
                          <TextField label="Home code" name="code" value={u.code} required />
                          <TextField label="Type" name="unit_type" value={u.unit_type} />
                          <TextField label="Floor" name="floor" value={u.floor} />
                        </FormGrid>
                        <FormActions><button className="btn-primary">Save</button></FormActions>
                      </form>
                    </RecordEditor>
                  ))}
                  {!homes.length && <p className="text-xs text-muted">No homes yet.</p>}
                </FormGroup>
                <form action={saveFinanceRow.bind(null, "property_units")}>
                  <input type="hidden" name="property_id" value={p.id} />
                  <input type="hidden" name="status" value="vacant" />
                  <FormGroup title="Add a home">
                    <FormGrid cols={2}>
                      <TextField label="Home code" name="code" required placeholder="e.g. Home 07" />
                      <TextField label="Type" name="unit_type" placeholder="e.g. 2BHK" />
                      <TextField label="Floor" name="floor" />
                    </FormGrid>
                  </FormGroup>
                  <FormActions><button className="btn-primary">+ Home</button></FormActions>
                </form>
              </RecordEditor>
            );
          })}
          <form action={saveFinanceRow.bind(null, "properties")}>
            <FormGroup title="Add a property" first={!d.properties.length}>
              <FormGrid cols={2}>
                <TextField label="Property name" name="name" required />
                <TextField label="City" name="city" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">+ Property</button></FormActions>
          </form>
        </Card>
      </div>
    </>
  );
}
