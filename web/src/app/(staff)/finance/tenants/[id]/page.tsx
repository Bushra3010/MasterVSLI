import { AlertTriangle, ArrowLeft, CalendarClock, FileText, IndianRupee, LogOut, Phone, Plug, User, Users, Wrench } from "lucide-react";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/finance-ui";
import { FIELD, RefSelect } from "@/components/finance-bits";
import { CheckField, FormActions, FormGrid, FormGroup, RecordHeader, SelectField } from "@/components/form-sections";
import { Badge, Card, Field, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { balanceSheet, dueBalance, dueTotal, monthOf, tenancyView } from "@/lib/finance";
import { fmtDate, inr, titleCase } from "@/lib/format";
import { getFinance } from "@/lib/server";
import { docFileName } from "@/lib/types";
import {
  exitTenancyAction,
  maintenanceAction,
  maintenanceStatusAction,
  noticeAction,
  saveFinanceRow,
  tenantPaymentAction,
  uploadTenantDocAction,
  utilityBillAction,
} from "../../actions";
import { monthBill, monthRange, plusMonths, rateHistory, reviewDates } from "../rental";
import { OpenEdit, RecordLinkStrip } from "./record-strip";

export const metadata = { title: "Tenant record" };

const TABS = [
  ["overview", "Overview"],
  ["agreement", "Agreement"],
  ["rent", "Rent & payments"],
  ["utilities", "Utilities"],
  ["maintenance", "Maintenance"],
  ["deposit", "Deposit & exit"],
  ["documents", "Documents"],
  ["history", "History"],
] as const;

export default async function TenantRecord({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = (typeof sp.tab === "string" && TABS.some(([k]) => k === sp.tab) ? sp.tab : "overview") as (typeof TABS)[number][0];
  const d = await (await getFinance()).load();
  const t = d.tenancies.find((x) => x.id === id);
  if (!t) notFound();
  const v = tenancyView(d, t);
  const tn = v.tenant;
  const bills = d.bills.filter((b) => b.tenancy_id === t.id || (b.unit_id === t.unit_id && !b.tenancy_id));
  const maint = d.maintenance.filter((m) => m.tenancy_id === t.id || m.unit_id === t.unit_id);
  const docs = d.tenantDocs.filter((x) => x.tenant_id === tn.id);
  const refs = balanceSheet(d);
  const propertyRefs = refs.filter((r) => r.entity === "property");
  const month = monthOf(d.today);
  const nextDue = v.dues.find((r) => dueBalance(r) > 0);
  const ended = t.status === "ended";
  const profile = [tn.full_name, tn.phone, tn.email, tn.id_proof_type, tn.id_proof_no, tn.occupation, tn.permanent_address, tn.emergency_name, tn.emergency_phone, tn.kyc_verified || null, tn.police_verified || null, docs.length || null];
  // Tenant financial summary 360: every month from joining to now (or exit); months without a raised due are shown, not assumed paid.
  const firstMonth = monthOf(t.start_date);
  const lastMonth = ended && t.exit_date ? monthOf(t.exit_date) : month;
  const ledger = monthRange(firstMonth, lastMonth < firstMonth ? firstMonth : lastMonth).map((m) => ({ m, b: monthBill(d, t, m) }));
  const billed = ledger.reduce((a, r) => a + (r.b.generated ? r.b.total : 0), 0);
  const verified = ledger.reduce((a, r) => a + r.b.paid, 0);
  const rates = rateHistory(t, v.dues);
  const reviews = reviewDates(t.start_date, ended && t.exit_date ? t.exit_date : d.today).filter((x) => !ended || !t.exit_date || x <= t.exit_date);
  const soon = plusMonths(d.today, 1);
  const previous = d.tenancies.filter((x) => x.unit_id === t.unit_id && x.id !== t.id && x.status === "ended").sort((a, b) => (b.exit_date ?? "").localeCompare(a.exit_date ?? ""));
  const completion = (100 * profile.filter((x) => x !== null && x !== undefined && x !== "").length) / profile.length;

  return (
    <>
      <PageHeader
        title="Tenant Management 360°"
        subtitle={`Tenant record — ${tn.full_name}${v.unit?.code ? `, ${v.unit.code}` : ""}: agreement, rent, utilities, maintenance, deposit and documents.`}
        actions={<Link href="/finance/tenants" className="btn-ghost"><ArrowLeft size={14} /> All tenants</Link>}
      />
      <RecordHeader
        name={tn.full_name}
        code={v.unit?.code}
        completion={completion}
        status={
          <span className="flex flex-wrap items-center gap-1">
            <Badge tone={t.status === "active" ? "green" : t.status === "notice" ? "amber" : "slate"}>{titleCase(t.status)}</Badge>
            {tn.kyc_verified ? <Badge tone="green">KYC verified</Badge> : <Badge tone="amber">KYC pending</Badge>}
          </span>
        }
      >
        <div className="text-right text-[12px] text-muted">
          <div className="flex flex-wrap items-center justify-end gap-2">
            {v.unit?.unit_type && <span>{v.unit.unit_type}</span>}
            <span className="flex items-center gap-1"><Phone size={12} /> {tn.phone ?? "—"}</span>
          </div>
          <div>Agreement {t.agreement_no ?? "—"} · {fmtDate(t.start_date)} → {fmtDate(t.end_date)}</div>
        </div>
      </RecordHeader>
      {/* The tenant's own sections, as the dark record tab strip (links, so ?tab= works without JS). */}
      <RecordLinkStrip label="Tenant record sections" items={TABS.map(([k, l]) => ({ href: `/finance/tenants/${t.id}?tab=${k}`, label: l, active: tab === k }))} />
      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Monthly rent" value={inr(Number(t.monthly_rent))} />
        <Stat label="Due day" value={`${t.due_day}th`} />
        <Stat label="Security deposit" value={inr(v.depositHeld)} />
        <Stat label="Outstanding" value={inr(v.outstanding)} tone={v.outstanding ? "red" : "navy"} />
      </div>


      {tab === "overview" && (
        <>
        <Card
          title="Tenant financial summary 360"
          icon={<IndianRupee size={15} />}
          className="mb-5"
          actions={
            <nav className="flex flex-wrap gap-1" aria-label="Tenant profile">
              <Link href={`/finance/tenants/${t.id}?tab=agreement`} className="btn-ghost py-0.5 text-xs">Edit profile</Link>
              <Link href="#rates" className="btn-ghost py-0.5 text-xs">Rate history</Link>
              <Link href={`/finance/tenants/${t.id}?tab=agreement`} className="btn-ghost py-0.5 text-xs">Agreement</Link>
            </nav>
          }
        >
          <p className="mb-3 text-sm text-[#475569]">
            Joining: <b>{fmtDate(t.start_date)}</b> · Deposit: <b>{inr(Number(t.security_deposit))}</b> (held {inr(v.depositHeld)}) · {ended ? <>Closed {fmtDate(t.exit_date)}</> : t.status === "notice" ? "Current tenancy (on notice)" : "Current tenancy"}
          </p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Stat label="Billed" value={inr(billed)} />
            <Stat label="Verified paid" value={inr(verified)} tone="green" />
            <Stat label="Outstanding" value={inr(v.outstanding)} tone={v.outstanding ? "red" : "navy"} />
            <Stat label="Months billed" value={v.dues.length} />
            <Stat label="Months missing" value={ledger.filter((r) => !r.b.generated).length} tone={ledger.some((r) => !r.b.generated) ? "amber" : "navy"} hint="Months since joining with no due raised" />
          </div>

          <h3 className="mt-4 mb-1 text-[14px] font-bold text-[#23354b]">Month-wise ledger</h3>
          <p className="mb-2 text-[11px] text-muted">Months with no due raised are not assumed paid or unpaid. Payments are posted when recorded (no separate proof verification is stored).</p>
          <div className="overflow-x-auto rounded-[6px] border border-[#dce4ed]">
            <table className="table">
              <thead><tr><th>Month</th><th>Rent</th><th>Maint.</th><th>EB</th><th>Water</th><th>Bill</th><th>Verified</th><th>Balance</th><th>Details</th></tr></thead>
              <tbody>
                {ledger.map(({ m, b }) => (
                  <tr key={m} className={m === month ? "bg-brand-soft/40" : ""}>
                    <td className="font-medium">{m}</td>
                    {b.generated ? (
                      <>
                        <td className="tabular-nums">{inr(b.rent)}</td><td className="tabular-nums">{inr(b.maint)}</td><td className="tabular-nums">{b.eb ? inr(b.eb) : "—"}</td><td className="tabular-nums">{b.waterAmount ? inr(b.waterAmount) : "—"}</td>
                        <td className="font-semibold tabular-nums">{inr(b.total)}</td><td className="tabular-nums text-emerald-700">{inr(b.paid)}</td>
                        <td className={`tabular-nums ${b.balance ? "text-red-600" : ""}`}>{inr(b.balance ?? 0)}</td>
                        <td><Link href={`/finance/tenants/${t.id}?tab=rent`} className="text-xs text-navy underline">{v.pays.filter((p) => p.rent_due_id === b.due?.id).length} payment(s)</Link></td>
                      </>
                    ) : (
                      <><td>—</td><td>—</td><td>—</td><td>—</td><td className="text-muted">Not generated</td><td>—</td><td>—</td><td>—</td></>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 grid gap-5 xl:grid-cols-3">
            <div id="rates" className="scroll-mt-4 xl:col-span-2">
              <h3 className="mb-1 text-[14px] font-bold text-[#23354b]">Actual rate history</h3>
              <p className="mb-2 text-[11px] text-muted">Read from the rent and maintenance on each raised due. Electricity and water are billed from actual bills, so they have no fixed rate here.</p>
              <div className="overflow-x-auto rounded-[6px] border border-[#dce4ed]">
                <table className="table">
                  <thead><tr><th>Effective</th><th>Rent</th><th>Rent change</th><th>Maint.</th><th>Source</th></tr></thead>
                  <tbody>
                    {rates.map((r) => (
                      <tr key={r.effective}><td className="whitespace-nowrap">{/^\d{4}-/.test(r.effective) ? fmtDate(r.effective) : r.effective}</td><td className="tabular-nums">{inr(r.rent)}</td><td className="tabular-nums">{r.change === null ? "Opening" : `${r.change >= 0 ? "+" : ""}${inr(r.change)}`}</td><td className="tabular-nums">{inr(r.maint)}</td><td className="text-xs text-muted">{r.source}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <h3 className="mb-1 flex items-center gap-1.5 text-[14px] font-bold text-[#23354b]"><CalendarClock size={14} className="text-brand" /> Scheduled 11-month reviews</h3>
              <p className="mb-2 text-[11px] text-muted">Every 11 months from the joining date{Number(t.escalation_pct) ? `; hike ${t.escalation_pct}% per review` : ""}.</p>
              <div className="overflow-x-auto rounded-[6px] border border-[#dce4ed]">
                <table className="table">
                  <thead><tr><th>Date</th><th>Status</th></tr></thead>
                  <tbody>
                    {reviews.map((x) => (
                      <tr key={x}><td className="whitespace-nowrap">{fmtDate(x)}</td><td><Badge tone={x <= d.today ? "amber" : x <= soon ? "blue" : "slate"}>{x <= d.today ? "Date passed" : x <= soon ? "Due soon" : "Upcoming"}</Badge></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <h3 className="mt-4 mb-1 flex items-center gap-1.5 text-[14px] font-bold text-[#23354b]"><Users size={14} className="text-brand" /> Previous tenants</h3>
          {previous.length ? (
            <div className="overflow-x-auto rounded-[6px] border border-[#dce4ed]">
              <table className="table">
                <thead><tr><th>Tenant</th><th>Joining</th><th>Left</th><th>Rent</th><th>Refund</th></tr></thead>
                <tbody>
                  {previous.map((x) => (
                    <tr key={x.id}>
                      <td><Link href={`/finance/tenants/${x.id}`} className="text-navy hover:text-brand">{d.tenants.find((p) => p.id === x.tenant_id)?.full_name ?? "Tenant"}</Link></td>
                      <td>{fmtDate(x.start_date)}</td><td>{fmtDate(x.exit_date)}</td><td className="tabular-nums">{inr(Number(x.monthly_rent))}</td><td className="tabular-nums">{inr(Number(x.refund_amount ?? 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-muted">No earlier tenants recorded for {v.unit?.code ?? "this home"}.</p>}
        </Card>
        <div className="grid gap-5 xl:grid-cols-3">
          <Card title="Tenant & property details" icon={<User size={15} />} actions={<OpenEdit href={`/finance/tenants/${t.id}?tab=agreement`} />}>
            <dl>
              <Field label="Tenant name" value={tn.full_name} />
              <Field label="Mobile" value={tn.phone} />
              <Field label="Email" value={tn.email} />
              <Field label="ID proof" value={tn.id_proof_type ? `${tn.id_proof_type} · ${tn.id_proof_no ?? ""}` : null} />
              <Field label="Occupation" value={tn.occupation} />
              <Field label="Family members" value={tn.family_members} />
              <Field label="Permanent address" value={tn.permanent_address} />
              <Field label="Emergency contact" value={tn.emergency_phone ? `${tn.emergency_name ?? ""} · ${tn.emergency_phone}` : null} />
              <Field label="Police verification" value={tn.police_verified ? "Done" : "Pending"} />
              <Field label="Home" value={`${v.unit?.code ?? ""} · ${v.unit?.unit_type ?? ""} · ${v.unit?.floor ?? ""} floor`} />
            </dl>
          </Card>
          <Card title="Agreement details" icon={<FileText size={15} />} actions={<OpenEdit href={`/finance/tenants/${t.id}?tab=agreement`} />}>
            <dl>
              <Field label="Agreement no." value={t.agreement_no} />
              <Field label="Joining date" value={fmtDate(t.start_date)} />
              <Field label="End date" value={fmtDate(t.end_date)} />
              <Field label="Confirmed base rent" value={inr(Number(t.monthly_rent))} />
              <Field label="Maintenance / month" value={inr(Number(t.maintenance_charge))} />
              <Field label="Hike every 11 months" value={`${t.escalation_pct}%`} />
              <Field label="Notice period" value={`${t.notice_days} days`} />
              <Field label="Advance / security deposit" value={inr(Number(t.security_deposit))} />
            </dl>
          </Card>
          <Card title="Financial summary" icon={<IndianRupee size={15} />} actions={<OpenEdit href={`/finance/tenants/${t.id}?tab=rent`} />}>
            <dl>
              <Field label="This month" value={v.current ? `${inr(dueTotal(v.current))} · ${dueBalance(v.current) ? "due" : "paid"}` : "—"} />
              <Field label="Total paid (till date)" value={inr(v.totalPaid)} />
              <Field label="Outstanding" value={<span className={v.outstanding ? "text-red-600" : ""}>{inr(v.outstanding)}</span>} />
              <Field label="Next due" value={nextDue ? `${fmtDate(nextDue.due_date)} · ${inr(dueBalance(nextDue))}` : "Nothing due"} />
              <Field label="Deposit held" value={inr(v.depositHeld)} />
            </dl>
            {v.overdue.length > 0 && <p className="mt-3 flex items-center gap-1.5 text-xs text-red-600"><AlertTriangle size={13} /> {v.overdue.length} overdue month(s)</p>}
          </Card>
          <Card title="Recurring bills (this home)" icon={<Plug size={15} />} actions={<OpenEdit href={`/finance/tenants/${t.id}?tab=utilities`} />} className="xl:col-span-2" bodyClass="p-0 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Bill</th><th>Month</th><th>Meter</th><th>Units</th><th>Amount</th><th>Paid by</th><th>Status</th></tr></thead>
              <tbody>
                {bills.slice(0, 6).map((b) => (
                  <tr key={b.id}><td className="capitalize">{b.utility}</td><td>{b.bill_month}</td><td className="text-xs">{b.meter_no ?? "—"}</td><td className="tabular-nums">{b.curr_reading != null && b.prev_reading != null ? Number(b.curr_reading) - Number(b.prev_reading) : "—"}</td><td className="tabular-nums">{inr(Number(b.amount))}</td><td className="capitalize">{b.payer}</td><td><StatusBadge status={b.status === "paid" ? "paid" : "pending"} /></td></tr>
                ))}
                {!bills.length && <tr><td colSpan={7} className="text-center text-muted">No bills yet</td></tr>}
              </tbody>
            </table>
          </Card>
          <Card title="Maintenance & service requests" icon={<Wrench size={15} />} actions={<OpenEdit href={`/finance/tenants/${t.id}?tab=maintenance`} />} bodyClass="p-0">
            <table className="table">
              <tbody>
                {maint.slice(0, 5).map((m) => <tr key={m.id}><td>{m.title}<div className="text-[11px] text-muted">{fmtDate(m.raised_on)}</div></td><td><Badge tone={m.status === "completed" ? "green" : m.status === "open" ? "amber" : "blue"}>{titleCase(m.status)}</Badge></td></tr>)}
                {!maint.length && <tr><td className="text-center text-muted">No requests</td></tr>}
              </tbody>
            </table>
          </Card>
        </div>
        </>
      )}

      {tab === "agreement" && (
        <div className="grid gap-5 xl:grid-cols-2">
          <Card title="Edit tenant & KYC">
            <form action={saveFinanceRow.bind(null, "tenants")}>
              <input type="hidden" name="id" value={tn.id} />
              <FormGroup title="Personal information" first>
                <FormGrid cols={2}>
                  <FIELD label="Main tenant name" name="full_name" defaultValue={tn.full_name} required />
                  <FIELD label="Email" name="email" type="email" defaultValue={tn.email} />
                  <FIELD label="Mobile" name="phone" defaultValue={tn.phone} />
                  <FIELD label="Alternate mobile" name="alt_phone" defaultValue={tn.alt_phone} />
                  <FIELD label="Occupation" name="occupation" defaultValue={tn.occupation} />
                  <FIELD label="Family members" name="family_members" type="number" defaultValue={tn.family_members} />
                  <FIELD label="Permanent address" name="permanent_address" defaultValue={tn.permanent_address} wide />
                </FormGrid>
              </FormGroup>
              <FormGroup title="KYC">
                <FormGrid cols={2}>
                  <FIELD label="ID proof type" name="id_proof_type" defaultValue={tn.id_proof_type} />
                  <FIELD label="ID proof number" name="id_proof_no" defaultValue={tn.id_proof_no} />
                  <CheckField label="KYC verified" name="kyc_verified" checked={tn.kyc_verified} inline />
                  <CheckField label="Police verification done" name="police_verified" checked={tn.police_verified} inline />
                </FormGrid>
              </FormGroup>
              <FormGroup title="Emergency contact & notes">
                <FormGrid cols={2}>
                  <FIELD label="Emergency contact name" name="emergency_name" defaultValue={tn.emergency_name} />
                  <FIELD label="Emergency mobile" name="emergency_phone" defaultValue={tn.emergency_phone} />
                  <FIELD label="Notes" name="notes" defaultValue={tn.notes} wide />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">Save tenant</button></FormActions>
            </form>
          </Card>
          <Card title="Edit agreement">
            <form action={saveFinanceRow.bind(null, "tenancies")}>
              <input type="hidden" name="id" value={t.id} />
              <FormGroup title="Agreement" first>
                <FormGrid cols={2}>
                  <FIELD label="Agreement no." name="agreement_no" defaultValue={t.agreement_no} />
                  <FIELD label="Notice period (days)" name="notice_days" type="number" defaultValue={t.notice_days} />
                  <FIELD label="Joining date (agreement commencement)" name="start_date" type="date" defaultValue={t.start_date} required />
                  <FIELD label="Agreement end date" name="end_date" type="date" defaultValue={t.end_date} />
                </FormGrid>
              </FormGroup>
              <FormGroup title="Rent & deposit">
                <FormGrid cols={2}>
                  <FIELD label="Confirmed base rent ₹" name="monthly_rent" type="number" defaultValue={t.monthly_rent} required />
                  <FIELD label="Due day" name="due_day" type="number" defaultValue={t.due_day} />
                  <FIELD label="Maintenance ₹" name="maintenance_charge" type="number" defaultValue={t.maintenance_charge} />
                  <FIELD label="Advance / security deposit ₹" name="security_deposit" type="number" defaultValue={t.security_deposit} />
                  <FIELD label="Hike % every 11 months" name="escalation_pct" type="number" step="0.5" defaultValue={t.escalation_pct} />
                </FormGrid>
              </FormGroup>
              <FormActions note="Rent changes apply to dues raised from now on; existing months keep their amounts."><button className="btn-primary">Save agreement</button></FormActions>
            </form>
          </Card>
        </div>
      )}

      {tab === "rent" && (
        <div className="grid gap-5 xl:grid-cols-3">
          <Card title="Monthly dues" className="xl:col-span-2" bodyClass="p-0 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Month</th><th>Due date</th><th>Rent</th><th>Maint.</th><th>Utilities</th><th>Other</th><th>Total</th><th>Paid</th><th>Status</th></tr></thead>
              <tbody>
                {[...v.dues].reverse().map((r) => (
                  <tr key={r.id} className={r.period === month ? "bg-brand-soft/40" : ""}>
                    <td className="font-medium">{r.period}</td><td>{fmtDate(r.due_date)}</td>
                    <td className="tabular-nums">{inr(Number(r.rent))}</td><td className="tabular-nums">{inr(Number(r.maintenance))}</td><td className="tabular-nums">{inr(Number(r.utilities))}</td><td className="tabular-nums">{inr(Number(r.other))}</td>
                    <td className="font-semibold tabular-nums">{inr(dueTotal(r))}</td><td className="tabular-nums">{inr(Number(r.paid))}</td>
                    <td><StatusBadge status={dueBalance(r) === 0 ? "paid" : r.due_date < d.today ? "overdue" : Number(r.paid) > 0 ? "partial" : "pending"} /></td>
                  </tr>
                ))}
                {!v.dues.length && <tr><td colSpan={9} className="text-center text-muted">No dues raised yet</td></tr>}
              </tbody>
            </table>
          </Card>
          <Card title="Record payment">
            {ended ? <p className="text-sm text-muted">This tenancy has ended.</p> : (
              <ActionForm action={tenantPaymentAction.bind(null, t.id)} submit="Record payment" className="">
                <FormGroup title="Payment" first>
                  <FormGrid cols={2}>
                    <SelectField id="kind" label="For" name="kind" wide options={[["rent", "Rent / monthly dues"], ["deposit", "Security deposit"], ["other", "Other"]]} />
                    <FIELD label="Amount (₹)" name="amount" type="number" required min={1} defaultValue={nextDue ? dueBalance(nextDue) : ""} />
                    <FIELD label="Date" name="paid_on" type="date" defaultValue={d.today} required />
                  </FormGrid>
                </FormGroup>
                <FormGroup title="Mode & account">
                  <FormGrid cols={2}>
                    <SelectField id="mode" label="Mode" name="mode"><option>UPI</option><option>Cash</option><option>Bank transfer</option><option>Cheque</option></SelectField>
                    <FIELD label="UTR / reference" name="reference" placeholder="UTR / receipt no." />
                    <SelectField id="account" label="Received into" name="account" wide>
                      <option value="">Cash in hand (rent collections, not yet banked)</option>
                      {propertyRefs.filter((r) => r.ref.startsWith("account:")).map((r) => <option key={r.ref} value={r.ref}>{r.label}</option>)}
                    </SelectField>
                  </FormGrid>
                </FormGroup>
              </ActionForm>
            )}
          </Card>
          <Card title="Payment history" className="xl:col-span-3" bodyClass="p-0 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Date</th><th>For</th><th>Amount</th><th>Mode</th><th>Reference</th><th>Received into</th></tr></thead>
              <tbody>
                {v.pays.map((p) => (
                  <tr key={p.id}><td>{fmtDate(p.paid_on)}</td><td className="capitalize">{p.kind}</td><td className={`tabular-nums ${p.kind === "refund" ? "text-red-600" : ""}`}>{p.kind === "refund" ? "−" : ""}{inr(Number(p.amount))}</td><td>{p.mode}</td><td className="text-xs">{p.reference ?? "—"}</td><td className="text-xs">{p.account_id ? refs.find((r) => r.ref === `account:${p.account_id}`)?.label : "Rent collections"}</td></tr>
                ))}
                {!v.pays.length && <tr><td colSpan={6} className="text-center text-muted">No payments yet</td></tr>}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {tab === "utilities" && (
        <div className="grid gap-5 xl:grid-cols-3">
          <Card title="Utility bills" className="xl:col-span-2" bodyClass="p-0 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Bill</th><th>Month</th><th>Meter</th><th>Previous</th><th>Current</th><th>Units</th><th>Amount</th><th>Paid by</th><th>Status</th></tr></thead>
              <tbody>
                {bills.map((b) => (
                  <tr key={b.id}><td className="capitalize">{b.utility}</td><td>{b.bill_month}</td><td className="text-xs">{b.meter_no ?? "—"}</td><td className="tabular-nums">{b.prev_reading ?? "—"}</td><td className="tabular-nums">{b.curr_reading ?? "—"}</td><td className="tabular-nums">{b.curr_reading != null && b.prev_reading != null ? Number(b.curr_reading) - Number(b.prev_reading) : "—"}</td><td className="tabular-nums">{inr(Number(b.amount))}</td><td className="capitalize">{b.payer}</td><td><StatusBadge status={b.status === "paid" ? "paid" : "pending"} /></td></tr>
                ))}
                {!bills.length && <tr><td colSpan={9} className="text-center text-muted">No bills yet</td></tr>}
              </tbody>
            </table>
          </Card>
          <Card title="Add utility bill">
            <ActionForm action={utilityBillAction.bind(null, ended ? "" : t.id, t.unit_id)} submit="Add bill" className="">
              <FormGroup title="Bill details" first>
                <FormGrid cols={2}>
                  <SelectField id="utility" label="Utility" name="utility" options={[["electricity", "Electricity"], ["water", "Water"], ["gas", "Gas"], ["internet", "Internet"], ["other", "Other"]]} />
                  <FIELD label="Bill month" name="bill_month" type="month" defaultValue={month} required />
                  <FIELD label="Amount (₹)" name="amount" type="number" required min={0} />
                  <SelectField id="payer" label="Who pays" name="payer" wide options={[["tenant", "Tenant — added to this month's rent due"], ["owner", "Owner — booked as a property expense"]]} />
                </FormGrid>
              </FormGroup>
              <FormGroup title="Meter readings">
                <FormGrid cols={2}>
                  <FIELD label="Meter no." name="meter_no" defaultValue={bills[0]?.meter_no} wide />
                  <FIELD label="Previous reading" name="prev_reading" type="number" step="0.01" defaultValue={bills[0]?.curr_reading ?? ""} />
                  <FIELD label="Current reading" name="curr_reading" type="number" step="0.01" />
                </FormGrid>
              </FormGroup>
            </ActionForm>
          </Card>
        </div>
      )}

      {tab === "maintenance" && (
        <div className="grid gap-5 xl:grid-cols-3">
          <Card title="Maintenance & service requests" className="xl:col-span-2" bodyClass="p-0 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Request</th><th>Raised</th><th>Priority</th><th>Status</th><th>Cost</th><th>Update</th></tr></thead>
              <tbody>
                {maint.map((m) => (
                  <tr key={m.id}>
                    <td className="font-medium">{m.title}<div className="text-[11px] text-muted">{m.category}</div></td>
                    <td>{fmtDate(m.raised_on)}</td>
                    <td><Badge tone={m.priority === "urgent" || m.priority === "high" ? "red" : "slate"}>{titleCase(m.priority)}</Badge></td>
                    <td><Badge tone={m.status === "completed" ? "green" : m.status === "open" ? "amber" : "blue"}>{titleCase(m.status)}</Badge></td>
                    <td className="tabular-nums">{Number(m.cost) ? `${inr(Number(m.cost))} · ${m.charge_to}` : "—"}</td>
                    <td>
                      {m.status !== "completed" && m.status !== "cancelled" && (
                        <form action={maintenanceStatusAction.bind(null, m.id)} className="flex flex-wrap items-center gap-1">
                          <select name="status" aria-label="Status" className="input w-auto py-1 text-xs" defaultValue={m.status === "open" ? "in_progress" : "completed"}><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>
                          <input name="cost" type="number" min={0} placeholder="Cost ₹" aria-label="Cost" className="input w-20 py-1 text-xs" />
                          <select name="charge_to" aria-label="Charge to" className="input w-auto py-1 text-xs"><option value="owner">Owner</option><option value="tenant">Tenant</option></select>
                          <button className="btn-navy py-1 text-xs">Save</button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
                {!maint.length && <tr><td colSpan={6} className="text-center text-muted">No requests</td></tr>}
              </tbody>
            </table>
          </Card>
          <Card title="Raise a request">
            <form action={maintenanceAction.bind(null, t.unit_id, ended ? "" : t.id)}>
              <FormGroup title="Request details" first>
                <FormGrid cols={2}>
                  <FIELD label="Issue *" name="title" required placeholder="e.g. Water leakage in kitchen" wide />
                  <SelectField id="category" label="Category" name="category"><option>Plumbing</option><option>Electrical</option><option>Painting</option><option>Carpentry</option><option>Appliance</option><option>Pest control</option><option>Other</option></SelectField>
                  <SelectField id="priority" label="Priority" name="priority" value="normal" options={[["low", "Low"], ["normal", "Normal"], ["high", "High"], ["urgent", "Urgent"]]} />
                  <SelectField id="vendor_id" label="Vendor (optional)" name="vendor_id" blank options={d.vendors.map((x) => [x.id, x.name] as const)} wide />
                </FormGrid>
              </FormGroup>
              <FormActions note={<>When completed, the cost is booked as a property expense (owner) or added to the tenant&apos;s current due (tenant).</>}>
                <button className="btn-primary">Raise request</button>
              </FormActions>
            </form>
          </Card>
        </div>
      )}

      {tab === "deposit" && (
        <div className="grid gap-5 xl:grid-cols-2">
          <Card title="Security deposit">
            <dl>
              <Field label="Agreed deposit" value={inr(Number(t.security_deposit))} />
              <Field label="Received" value={inr(v.pays.filter((p) => p.kind === "deposit").reduce((a, p) => a + Number(p.amount), 0))} />
              <Field label="Refunded" value={inr(v.pays.filter((p) => p.kind === "refund").reduce((a, p) => a + Number(p.amount), 0))} />
              <Field label="Held now" value={<b>{inr(v.depositHeld)}</b>} />
              <Field label="Unpaid dues" value={inr(v.outstanding)} />
            </dl>
            {t.status === "active" && (
              <form action={noticeAction.bind(null, t.id)} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                <FIELD label="Tenant gave notice — expected exit date" name="exit_date" type="date" />
                <button className="btn-ghost">Mark on notice</button>
              </form>
            )}
          </Card>
          <Card title="Close tenancy — exit & settlement" icon={<LogOut size={15} />}>
            {ended ? (
              <dl>
                <Field label="Actual leaving date" value={fmtDate(t.exit_date)} />
                <Field label="Deductions" value={inr(Number(t.deductions))} />
                <Field label="Refunded" value={inr(Number(t.refund_amount ?? 0))} />
                <Field label="Settled on" value={fmtDate(t.settled_on)} />
                <Field label="Note" value={t.settlement_note} />
              </dl>
            ) : (
              <ActionForm action={exitTenancyAction.bind(null, t.id)} submit="Close tenancy & settle" reset={false} className="">
                <FormGroup title="Exit & refund" first>
                  <FormGrid cols={2}>
                    <FIELD label="Actual leaving date" name="exit_date" type="date" defaultValue={t.exit_date ?? d.today} required />
                    <FIELD label="Deposit deductions ₹" name="deductions" type="number" defaultValue={0} min={0} />
                    <RefSelect name="refund_ref" label="Refund paid from" options={propertyRefs} defaultValue={propertyRefs[0]?.ref} wide />
                    <FIELD label="Settlement / handover reference" name="note" placeholder="Keys returned, meter reading noted…" wide />
                  </FormGrid>
                  <p className="mt-2 text-xs text-muted">Refund = deposit held ({inr(v.depositHeld)}) − deductions − unpaid dues ({inr(v.outstanding)}). The home becomes vacant.</p>
                </FormGroup>
              </ActionForm>
            )}
          </Card>
        </div>
      )}

      {tab === "documents" && (
        <Card title="Documents" className="max-w-2xl">
          <ul className="space-y-2 text-sm">
            {docs.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-2">
                <a href={`/api/tenant-documents/${x.id}`} target="_blank" className="font-medium text-navy hover:text-brand">{titleCase(x.kind)} <span className="text-xs font-normal text-muted">· {docFileName(x.storage_path)}</span></a>
                <Badge tone={x.verified ? "green" : "amber"}>{x.verified ? "Verified" : "Pending"}</Badge>
              </li>
            ))}
            {!docs.length && <li className="text-muted">No documents yet — add the agreement, ID proof, police verification and photos.</li>}
          </ul>
          <div className="mt-3 border-t border-line pt-3">
            <ActionForm action={uploadTenantDocAction.bind(null, tn.id)} submit="Upload">
              <div className="flex flex-wrap gap-2">
                <select name="kind" aria-label="Document type" className="input w-auto"><option value="agreement">Rental agreement</option><option value="id_proof">ID proof</option><option value="police_verification">Police verification</option><option value="photo">Photo</option><option value="other">Other</option></select>
                <input name="file" type="file" required aria-label="File" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx" className="min-w-0 flex-1 text-xs" />
              </div>
            </ActionForm>
          </div>
        </Card>
      )}

      {tab === "history" && (
        <Card title="History" bodyClass="p-0">
          <table className="table">
            <thead><tr><th>Date</th><th>Event</th></tr></thead>
            <tbody>
              {[
                ...v.pays.map((p) => ({ date: p.paid_on, text: `${titleCase(p.kind)} ${p.kind === "refund" ? "paid out" : "received"}: ${inr(Number(p.amount))} (${p.mode})` })),
                ...v.dues.map((r) => ({ date: r.due_date, text: `Rent due raised for ${r.period}: ${inr(dueTotal(r))}` })),
                ...maint.map((m) => ({ date: m.raised_on, text: `Maintenance request: ${m.title} (${m.status})` })),
                ...bills.map((b) => ({ date: `${b.bill_month}-01`, text: `${titleCase(b.utility)} bill ${b.bill_month}: ${inr(Number(b.amount))} (${b.payer})` })),
                { date: t.start_date, text: `Tenancy started (${t.agreement_no ?? "agreement"})` },
                ...(t.exit_date && ended ? [{ date: t.exit_date, text: `Tenancy ended; refund ${inr(Number(t.refund_amount ?? 0))}` }] : []),
              ]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((e, i) => <tr key={i}><td className="whitespace-nowrap">{fmtDate(e.date)}</td><td>{e.text}</td></tr>)}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
