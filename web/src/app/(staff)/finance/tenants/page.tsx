import { CalendarClock, ClipboardList, Droplets, FileText, History, Home, IndianRupee, Plus, Settings } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { ActionForm } from "@/components/finance-ui";
import { FIELD, Kpi, RefSelect } from "@/components/finance-bits";
import { CheckField, FormActions, FormGrid, FormGroup, RecordEditor, SelectField, TextField } from "@/components/form-sections";
import { FormTabs } from "@/components/form-tabs";
import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { balanceSheet, lastMonths, monthOf, tenancyView } from "@/lib/finance";
import { fmtDate, inr } from "@/lib/format";
import { getFinance } from "@/lib/server";
import { addTenantAction, raiseDuesAction, saveFinanceRow, utilityBillAction } from "../actions";
import { billableFrom, monthBill, nextReview, plusMonths, reviewDates } from "./rental";

export const metadata = { title: "Tenant Management 360 — monthly control center" };

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const tenantHref = (id: string, tab?: string) => `/finance/tenants/${id}${tab ? `?tab=${tab}` : ""}`;

export default async function TenantsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, d] = await Promise.all([searchParams, getFinance().then((f) => f.load())]);
  const thisMonth = monthOf(d.today);
  const month = typeof sp.month === "string" && MONTH.test(sp.month) ? sp.month : thisMonth;
  const editing = sp.edit === "1" && month <= thisMonth;
  const q = (extra = "") => `/finance/tenants?month=${month}${extra}`;

  const occupied = d.tenancies.filter((t) => t.status !== "ended");
  const views = occupied.map((t) => tenancyView(d, t));
  const byUnit = new Map(views.map((v) => [v.t.unit_id, v]));
  const vacant = d.units.filter((u) => !byUnit.has(u.id));
  const unitOf = (id: string) => d.units.find((u) => u.id === id);
  const tenantOf = (id: string) => d.tenants.find((x) => x.id === id);
  const refs = balanceSheet(d).filter((r) => r.entity === "property");
  const unitOrder = (id: string) => d.units.findIndex((u) => u.id === id);

  // The month's billing rows: every tenancy with a raised due that month, plus live tenancies that had started by then.
  const rows = d.tenancies
    .filter((t) => d.dues.some((r) => r.tenancy_id === t.id && r.period === month) || (t.status !== "ended" && monthOf(t.start_date) <= month))
    .sort((a, b) => unitOrder(a.unit_id) - unitOrder(b.unit_id))
    .map((t) => ({ t, unit: unitOf(t.unit_id), tenant: tenantOf(t.tenant_id), b: monthBill(d, t, month) }));
  const billing = rows.reduce((a, r) => a + r.b.total, 0);
  const paid = rows.reduce((a, r) => a + r.b.paid, 0);
  const allGenerated = rows.length > 0 && rows.every((r) => r.b.generated);
  const balance = rows.reduce((a, r) => a + (r.b.balance ?? 0), 0);
  // raiseDues fills months from when a tenancy was added to the ERP, at most 12 months back, up to this month.
  const oldest = lastMonths(d.today, 12)[0];
  const canGenerate = rows.some((r) => !r.b.generated && r.t.status !== "ended" && month <= thisMonth && month >= oldest && month >= billableFrom(r.t));

  const payments = d.tenantPayments.filter((p) => monthOf(p.paid_on) === month);
  const accountName = (id?: string | null) => (id ? d.accounts.find((a) => a.id === id)?.name ?? "Account" : "Rent collections (cash in hand)");

  const reviews = views.map((v) => ({ v, next: nextReview(v.t.start_date, d.today) })).sort((a, b) => a.next.localeCompare(b.next));
  const soon = plusMonths(d.today, 1);
  const activities = [
    ...d.maintenance
      .filter((m) => m.status === "open" || m.status === "in_progress")
      .map((m) => ({ date: m.raised_on, text: `${unitOf(m.unit_id)?.code ?? "Home"} · ${m.title} (${m.status === "open" ? "open" : "in progress"})`, who: d.vendors.find((x) => x.id === m.vendor_id)?.name ?? "—", href: m.tenancy_id ? tenantHref(m.tenancy_id, "maintenance") : undefined })),
    ...reviews.filter((r) => r.next <= soon).map((r) => ({ date: r.next, text: `11-month rent review · ${r.v.unit?.code ?? ""} ${r.v.tenant.full_name}`, who: "—", href: tenantHref(r.v.t.id, "agreement") })),
    ...views.filter((v) => v.t.status === "notice").map((v) => ({ date: v.t.exit_date ?? d.today, text: `Exit on notice · ${v.unit?.code ?? ""} ${v.tenant.full_name}`, who: "—", href: tenantHref(v.t.id, "deposit") })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const ebTenants = rows.filter((r) => r.b.eb > 0).length;
  const lastWater = (tenancyId: string) => d.bills.find((b) => b.utility === "water" && b.tenancy_id === tenancyId && b.bill_month < month && b.curr_reading != null)?.curr_reading;

  return (
    <>
      <PageHeader
        title="Tenant Management 360°"
        subtitle="Tenant Management 360 — monthly control center: each home's rent, maintenance, electricity and water, bills generated, payments collected and the 11-month rent reviews."
        actions={
          <form action={async () => { "use server"; await raiseDuesAction(); }}>
            <button className="btn-ghost">Raise this month&apos;s rent dues</button>
          </form>
        }
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[16px] font-bold text-[#23354b]">Monthly control center</h2>
        <form method="get" action="/finance/tenants" className="flex items-center gap-1" aria-label="Choose month">
          <Link href={`/finance/tenants?month=${plusMonths(`${month}-01`, -1).slice(0, 7)}`} className="btn-ghost px-2" aria-label="Previous month">‹</Link>
          <input type="month" name="month" defaultValue={month} aria-label="Month" className="input w-40 py-1" />
          <button className="btn-ghost">Show</button>
          <Link href={`/finance/tenants?month=${plusMonths(`${month}-01`, 1).slice(0, 7)}`} className="btn-ghost px-2" aria-label="Next month">›</Link>
        </form>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Properties" value={d.units.length} hint={`${occupied.length} occupied · ${vacant.length} vacant`} />
        <Kpi label="Fixed rent" value={occupied.reduce((a, t) => a + Number(t.monthly_rent), 0)} hint="Agreed monthly rent, occupied homes" />
        <Kpi label="Deposits" value={views.reduce((a, v) => a + v.depositHeld, 0)} tone="violet" hint="Security deposits held" />
        <Kpi label="Monthly billing" value={billing} tone="blue" hint={allGenerated ? `${month} · all bills generated` : `${month} · includes draft bills`} />
        <Kpi label="Verified paid" value={paid} tone="green" hint="Payments applied to this month's bills" />
        <Stat label="Balance" value={allGenerated ? inr(balance) : "Draft"} tone={allGenerated && balance ? "red" : "navy"} hint={allGenerated ? undefined : `${rows.filter((r) => !r.b.generated).length} bill(s) not generated`} />
      </div>

      <nav aria-label="Tenant management" className="mt-3 flex flex-wrap items-start gap-2 rounded-[9px] border border-[#dce4ed] bg-white p-3">
        <Link href="#houses" className="btn-primary"><Home size={14} /> Houses &amp; tenant registration</Link>
        <details className="group">
          <summary className="btn-ghost cursor-pointer list-none"><Settings size={14} /> Administration <span className="group-open:rotate-90 inline-block transition">▸</span></summary>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link href="#properties" className="btn-ghost">Rental settings</Link>
            <Link href="#revisions" className="btn-ghost">11-month hike calendar</Link>
            <Link href="/finance/vendors" className="btn-ghost">Main ERP vendor master</Link>
            <Link href="/finance" className="btn-ghost">Central finance</Link>
            <Link href="#activities" className="btn-ghost">Reminders / maintenance</Link>
            <a href="/finance/backup" className="btn-ghost">Export backup</a>
          </div>
        </details>
      </nav>

      <div className="mt-3 space-y-3">
        <Card
          title="1 · Water consumption & rent generation"
          icon={<Droplets size={15} />}
          bodyClass="p-3"
          actions={
            <div className="flex flex-wrap items-center gap-2" id="billing">
              {month <= thisMonth && (editing ? <Link href={q()} className="btn-ghost">Done editing</Link> : <Link href={q("&edit=1#billing")} className="btn-ghost">✎ Edit billing grid</Link>)}
              {canGenerate ? (
                <form action={async () => { "use server"; await raiseDuesAction(); }}>
                  <button className="btn-primary">Generate all bills</button>
                </form>
              ) : (
                <button className="btn-primary" disabled title={allGenerated ? "Every bill for this month is generated" : "Bills are raised only from the month a tenancy was added to the ERP, up to this month"}>
                  {allGenerated ? "Bills generated" : "Generate all bills"}
                </button>
              )}
            </div>
          }
        >
          <p className="mb-2 text-xs text-muted">
            Rent and maintenance come from each tenant&apos;s agreement ({ebTenants} of {rows.length} homes have an electricity bill this month). EB and water are the bills entered for {month} —
            readings come from the water bill; there is no fixed EB default or paise-per-litre rate stored, so the water charge is the billed amount. Click a tenant to open the full record.
          </p>
          <DataGrid
            fileName={`rent-generation-${month}`}
            minWidth="min-w-[72rem]"
            empty="No tenancies running in this month."
            footer={<>Billing {inr(billing)} · Rent {inr(rows.reduce((a, r) => a + r.b.rent, 0))}</>}
            columns={[
              { key: "house", label: "House" }, { key: "tenant", label: "Tenant" }, { key: "rent", label: "Rent", align: "right" }, { key: "eb", label: "EB", align: "right" },
              { key: "maint", label: "Maintenance", align: "right" }, { key: "prev", label: "Previous reading", align: "right" }, { key: "curr", label: "Current reading", align: "right" },
              { key: "used", label: "Used L", align: "right" }, { key: "water", label: "Water charge", align: "right" }, { key: "total", label: "Total", align: "right" },
              { key: "inv", label: "Invoice" }, { key: "rates", label: "Rates" },
            ]}
            rows={rows.map(({ t, unit, tenant, b }) => ({
              key: t.id,
              values: [unit?.code, tenant?.full_name, b.rent, b.eb, b.maint, b.prev, b.curr, b.used, b.waterAmount, b.total, b.generated ? "Generated" : "Draft", "History"],
              cells: [
                <span key="h" className="font-medium">{unit?.code ?? "—"}</span>,
                <Link key="t" href={tenantHref(t.id)} className="font-medium text-navy hover:text-brand">{tenant?.full_name ?? "Tenant"}</Link>,
                inr(b.rent), b.eb ? inr(b.eb) : "—", inr(b.maint), b.prev ?? "—", b.curr ?? "—", b.used ?? "—", b.waterAmount ? inr(b.waterAmount) : "—",
                <b key="x">{inr(b.total)}</b>,
                <Badge key="i" tone={b.generated ? "green" : "amber"}>{b.generated ? "Generated" : "Draft"}</Badge>,
                <Link key="r" href={`${tenantHref(t.id)}#rates`} className="text-xs text-navy underline">History</Link>,
              ],
            }))}
          />
          {editing && (
            <div className="mt-3 overflow-x-auto rounded-[6px] border border-[#c6d5e2]">
              <table className="table">
                <thead><tr><th>House · tenant</th><th>Add a bill for {month} (charged to the tenant&apos;s rent due for that month)</th></tr></thead>
                <tbody>
                  {rows.filter((r) => r.t.status !== "ended").map(({ t, unit, tenant }) => (
                    <tr key={t.id}>
                      <td className="whitespace-nowrap font-medium">{unit?.code} · {tenant?.full_name}</td>
                      <td>
                        <ActionForm action={utilityBillAction.bind(null, t.id, t.unit_id)} submit="Add bill" className="flex flex-wrap items-end gap-1">
                          <input type="hidden" name="bill_month" value={month} />
                          <input type="hidden" name="payer" value="tenant" />
                          <select name="utility" aria-label="Utility" className="input w-auto py-1 text-xs" defaultValue="water">
                            <option value="water">Water</option><option value="electricity">Electricity (EB)</option><option value="other">Other</option>
                          </select>
                          <input name="prev_reading" type="number" step="0.01" placeholder="Previous reading" aria-label="Previous reading" defaultValue={lastWater(t.id) ?? ""} className="input w-32 py-1 text-xs" />
                          <input name="curr_reading" type="number" step="0.01" placeholder="Current reading" aria-label="Current reading" className="input w-32 py-1 text-xs" />
                          <input name="amount" type="number" min={0} required placeholder="Amount ₹" aria-label="Amount" className="input w-28 py-1 text-xs" />
                        </ActionForm>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="2 · Payment instructions & collections" icon={<IndianRupee size={15} />} bodyClass="p-3">
          <DataGrid
            fileName={`collections-${month}`}
            minWidth="min-w-[44rem]"
            empty="No bills this month."
            footer={<>Bill {inr(billing)} · Verified {inr(paid)} · Balance {inr(balance)}</>}
            columns={[{ key: "tenant", label: "Tenant" }, { key: "bill", label: "Bill", align: "right" }, { key: "ver", label: "Verified", align: "right" }, { key: "bal", label: "Balance", align: "right" }, { key: "act", label: "Actions" }]}
            rows={rows.map(({ t, unit, tenant, b }) => ({
              key: t.id,
              values: [`${unit?.code ?? ""} ${tenant?.full_name ?? ""}`, b.total, b.paid, b.balance ?? "Draft", ""],
              cells: [
                <span key="t"><Link href={tenantHref(t.id)} className="font-medium text-navy hover:text-brand">{tenant?.full_name}</Link><span className="block text-[11px] text-muted">{unit?.code}</span></span>,
                inr(b.total),
                <span key="v" className="text-emerald-700">{inr(b.paid)}</span>,
                b.balance === null ? <Badge key="b" tone="amber">Draft</Badge> : <span key="b" className={b.balance ? "text-red-600" : ""}>{inr(b.balance)}</span>,
                t.status === "ended" ? <span key="a" className="text-xs text-muted">Tenancy closed</span> : <Link key="a" href={tenantHref(t.id, "rent")} className="btn-ghost py-0.5 text-xs">Record payment</Link>,
              ],
            }))}
          />
          <p className="mt-2 text-[11px] text-muted">Payments are applied to the oldest open month first. Payment recipients and proof screenshots are not stored, so there is no pending-proof column.</p>
        </Card>

        <Card title="3 · Payment history & proof verification" icon={<History size={15} />} bodyClass="p-3">
          <DataGrid
            fileName={`tenant-payments-${month}`}
            minWidth="min-w-[52rem]"
            empty={`No payments recorded in ${month}.`}
            footer={<>Received {inr(payments.filter((p) => p.kind !== "refund").reduce((a, p) => a + Number(p.amount), 0))}</>}
            columns={[
              { key: "id", label: "ID" }, { key: "date", label: "Date" }, { key: "house", label: "House" }, { key: "amt", label: "Amount", align: "right" }, { key: "mode", label: "Method" },
              { key: "rec", label: "Recipient" }, { key: "utr", label: "UTR" }, { key: "for", label: "For" },
            ]}
            rows={payments.map((p) => {
              const t = d.tenancies.find((x) => x.id === p.tenancy_id);
              const house = unitOf(t?.unit_id ?? "")?.code ?? "—";
              return {
                key: p.id,
                values: [p.id, p.paid_on, house, p.kind === "refund" ? -Number(p.amount) : Number(p.amount), p.mode, accountName(p.account_id), p.reference, p.kind],
                cells: [
                  <span key="i" className="font-mono text-[11px]">{p.id.slice(0, 10)}</span>,
                  fmtDate(p.paid_on),
                  t ? <Link key="h" href={tenantHref(t.id, "rent")} className="text-navy hover:text-brand">{house}</Link> : house,
                  <span key="a" className={p.kind === "refund" ? "text-red-600" : ""}>{p.kind === "refund" ? "−" : ""}{inr(Number(p.amount))}</span>,
                  p.mode, accountName(p.account_id), p.reference ?? "—",
                  <span key="f" className="capitalize">{p.kind}</span>,
                ],
              };
            })}
          />
          <p className="mt-2 text-[11px] text-muted">Recipient is the account the money was received into. Payments are posted when recorded; proof screenshots and a separate verification step are not stored.</p>
        </Card>

        <div className="grid gap-3 xl:grid-cols-2">
          <Card title="Agreement & revision" icon={<FileText size={15} />} bodyClass="p-0">
            <ul className="divide-y divide-line text-sm">
              {reviews.map(({ v, next }) => (
                <li key={v.t.id} className="flex items-center justify-between gap-2 px-4 py-2">
                  <span><b>{v.unit?.code}</b> · {v.tenant.full_name} — <span className={next <= soon ? "text-amber-700" : "text-muted"}>{fmtDate(next)}</span></span>
                  <Link href={tenantHref(v.t.id, "agreement")} className="btn-ghost py-0.5 text-xs">Agreement</Link>
                </li>
              ))}
              {!reviews.length && <li className="px-4 py-3 text-muted">No running tenancies.</li>}
            </ul>
          </Card>
          <Card title="Pending activities" icon={<ClipboardList size={15} />} bodyClass="p-0 overflow-x-auto">
            <div id="activities" />
            <table className="table">
              <thead><tr><th>Due date</th><th>Activity</th><th>Assigned to</th></tr></thead>
              <tbody>
                {activities.map((a, i) => (
                  <tr key={i}><td className="whitespace-nowrap">{fmtDate(a.date)}</td><td>{a.href ? <Link href={a.href} className="text-navy hover:text-brand">{a.text}</Link> : a.text}</td><td>{a.who}</td></tr>
                ))}
                {!activities.length && <tr><td colSpan={3} className="text-center text-muted">Nothing pending</td></tr>}
              </tbody>
            </table>
          </Card>
        </div>
      </div>

      <h2 id="houses" className="mt-6 mb-3 scroll-mt-4 text-[16px] font-bold text-[#23354b]">Houses &amp; tenant registration</h2>
      <div className="grid gap-5 xl:grid-cols-3">
        <Card title={`House register (${d.units.length} homes)`} icon={<Home size={15} />} className="xl:col-span-2" bodyClass="p-3">
          <DataGrid
            fileName="house-register"
            minWidth="min-w-[40rem]"
            empty="Add a property and its homes below to start."
            toolbar={<Link href="#properties" className="btn-primary py-1 text-[12px]"><Plus size={13} /> Add rented home</Link>}
            columns={[{ key: "home", label: "Home" }, { key: "tenant", label: "Tenant" }, { key: "status", label: "Status" }, { key: "act", label: "Actions" }]}
            rows={d.units.map((u) => {
              const v = byUnit.get(u.id);
              if (!v)
                return {
                  key: u.id,
                  className: "text-muted",
                  values: [u.code, "", "Vacant", ""],
                  cells: [<span key="h" className="font-medium text-ink">{u.code}</span>, <span key="t" className="italic">— Vacant —</span>, <Badge key="s">Vacant</Badge>, <Link key="a" href="#add-tenant" className="btn-ghost py-0.5 text-xs">Occupy / configure</Link>],
                };
              return {
                key: u.id,
                values: [`${u.code} ${u.unit_type ?? ""}`, `${v.tenant.full_name} ${v.tenant.phone ?? ""}`, v.t.status === "notice" ? "Occupied · notice" : "Occupied", ""],
                cells: [
                  <span key="h" className="font-medium">{u.code}<span className="block text-[11px] font-normal text-muted">{u.unit_type}</span></span>,
                  <span key="t"><Link href={tenantHref(v.t.id)} className="font-medium text-navy hover:text-brand">{v.tenant.full_name}</Link><span className="block text-[11px] text-muted">{v.tenant.phone}</span></span>,
                  <span key="s" className="flex flex-wrap gap-1"><Badge tone="green">Occupied</Badge>{v.t.status === "notice" && <Badge tone="amber">Notice</Badge>}</span>,
                  <span key="a" className="flex flex-wrap gap-1 whitespace-nowrap">
                    <Link href={tenantHref(v.t.id, "agreement")} className="btn-ghost py-0.5 text-xs">Full profile</Link>
                    <Link href={tenantHref(v.t.id)} className="btn-ghost py-0.5 text-xs">Financial summary</Link>
                    <Link href={tenantHref(v.t.id, "deposit")} className="btn-ghost py-0.5 text-xs">Close tenancy</Link>
                  </span>,
                ],
              };
            })}
          />
        </Card>

        <Card title="11-month rent revision calendar" icon={<CalendarClock size={15} />} bodyClass="p-0 overflow-x-auto">
          <div id="revisions" className="scroll-mt-4" />
          <table className="table">
            <thead><tr><th>House</th><th>Scheduled date</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {views
                .flatMap((v) => reviewDates(v.t.start_date, d.today).slice(-2).map((dt) => ({ v, dt })))
                .sort((a, b) => a.dt.localeCompare(b.dt))
                .map(({ v, dt }) => (
                  <tr key={`${v.t.id}-${dt}`}>
                    <td className="whitespace-nowrap">{v.unit?.code} <span className="text-[11px] text-muted">{v.tenant.full_name}</span></td>
                    <td className="whitespace-nowrap">{fmtDate(dt)}</td>
                    <td><Badge tone={dt <= d.today ? "amber" : dt <= soon ? "blue" : "slate"}>{dt <= d.today ? "Date passed" : dt <= soon ? "Due soon" : "Upcoming"}</Badge></td>
                    <td><Link href={tenantHref(v.t.id, "agreement")} className="text-xs text-navy underline">Review</Link></td>
                  </tr>
                ))}
              {!views.length && <tr><td colSpan={4} className="text-center text-muted">No running tenancies</td></tr>}
            </tbody>
          </table>
        </Card>

        <div id="add-tenant" className="scroll-mt-4 xl:col-span-2">
          <Card title="House & tenant profile — Add tenant" icon={<Plus size={15} />}>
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
                          <FIELD label="Main tenant name *" name="full_name" required />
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
                          <FIELD label="Joining date (agreement commencement) *" name="start_date" type="date" required defaultValue={d.today} />
                          <FIELD label="Agreement end date" name="end_date" type="date" hint="Agreements run 11 months" />
                          <FIELD label="Confirmed base rent ₹ *" name="monthly_rent" type="number" required min={1} />
                          <FIELD label="Due day (1–28)" name="due_day" type="number" defaultValue={5} min={1} />
                          <FIELD label="Maintenance ₹" name="maintenance_charge" type="number" defaultValue={0} min={0} />
                          <FIELD label="Advance / security deposit ₹" name="security_deposit" type="number" defaultValue={0} min={0} />
                          <FIELD label="Hike % every 11 months" name="escalation_pct" type="number" step="0.5" defaultValue={5} />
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
        </div>

        <div id="properties" className="scroll-mt-4">
          <Card title="Rental settings — properties & homes">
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
                    <FormGroup title="Add rented home">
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
      </div>
    </>
  );
}
