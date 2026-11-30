import { Building2, History, Link2, Mail, MapPin, Phone } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { FormActions, FormGrid, FormGroup, FormSection, RecordHeader, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { Kpi } from "@/components/student360";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, Empty, Field, Stat } from "@/components/ui";
import { hrReminders, REMINDER_GROUPS, staffRelationships } from "@/lib/hr";
import { fmtDate, istDateTime } from "@/lib/format";
import {
  CONTACT_MODES,
  HR_SOURCES,
  HR_STAGES,
  hiringLabel,
  hrStageLabel,
  RELATIONSHIP_STATUSES,
  relationshipTone,
  REQUIREMENT_STATUSES,
  requirementTone,
  type Drive,
  type DriveResponse,
  type HrActivity,
  type HrCall,
  type HrContact,
  type HrDriveTask,
  type HrFeedback,
  type HrHistory,
  type HrRequirement,
  type HrSubmission,
  type Staff,
  type StudentApplication,
  type StudentListItem,
} from "@/lib/types";
import { deleteRowAction, saveRowAction } from "../crm-actions";
import { NoEnterSubmit } from "./no-enter";
import { addRequirementAction, allocateHrAction, changeCompanyAction, logContactAction, moveHrStageAction, setRequirementStatusAction } from "./actions";

export interface HCtx {
  sp: Record<string, string | string[] | undefined>;
  admin: boolean;
  me: string;
  now: number;
  today: string;
  contacts: HrContact[];
  history: HrHistory[];
  calls: HrCall[];
  acts: HrActivity[];
  reqs: HrRequirement[];
  drives: Drive[];
  staff: Staff[];
  // Phase 2
  tasks: HrDriveTask[];
  subs: HrSubmission[];
  feedback: HrFeedback[];
  responses: DriveResponse[];
  apps: StudentApplication[];
  students: StudentListItem[];
}

const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
/** Every HR name opens that HR's record page. */
const hLink = (id: string) => `/hr-contacts/${id}`;
const stageOf = (h: HrContact) => h.stage ?? "new_hr";
const outcomeTone = (o?: string | null) =>
  (o === "Interested" ? "green" : o === "Connected" ? "blue" : o === "Not interested" ? "red" : "amber") as "green" | "blue" | "red" | "amber";

function duration(from?: string | null, to?: string | null) {
  if (!from) return "—";
  const end = to ? new Date(to) : new Date();
  const months = Math.max(0, (end.getFullYear() - new Date(from).getFullYear()) * 12 + end.getMonth() - new Date(from).getMonth());
  return `${Math.floor(months / 12)} yr ${months % 12} mo`;
}

const hrNameOf = (c: HCtx, id?: string | null) => c.contacts.find((h) => h.id === id)?.full_name ?? "";
const relLabel = (k?: string | null) => RELATIONSHIP_STATUSES.find(([x]) => x === k)?.[1] ?? "New";

function HrName({ c, id }: { c: HCtx; id: string }) {
  const x = c.contacts.find((h) => h.id === id);
  return x ? <Link href={hLink(id)} className="font-medium text-navy hover:text-brand">{x.full_name}</Link> : <span className="text-muted">—</span>;
}

/** A filter / stage chip in the ERP 360 palette: navy when selected, light blue otherwise. */
export const chip = (on: boolean, extra = "") =>
  `rounded-[6px] px-2.5 py-1.5 whitespace-nowrap ${extra} ${on ? "bg-[#20354b] font-medium text-white" : "bg-[#eef5fc] text-[#20354b] hover:bg-[#e1ebf5]"}`;

const staffFilter = (c: HCtx) => (typeof c.sp.staff === "string" ? c.sp.staff : "");
const hrSelect = (c: HCtx, name = "hr_id") => (
  <SelectField label="HR" name={name} required value={typeof c.sp.id === "string" ? c.sp.id : ""} blank="HR…">
    {c.contacts.map((h) => <option key={h.id} value={h.id}>{h.full_name}{h.current_company ? ` — ${h.current_company}` : ""}</option>)}
  </SelectField>
);

/* -------------------------------------------------------------------------- */

/** §1 Control centre: the numbers a super admin opens the module to see. */
function dashboard(c: HCtx) {
  const companies = new Set(c.contacts.map((h) => h.current_company).filter(Boolean));
  const openStint = new Set(c.history.filter((h) => !h.to_date).map((h) => h.hr_id));
  const hasHistory = new Set(c.history.map((h) => h.hr_id));
  const currentIds = new Set(c.contacts.filter((h) => openStint.has(h.id) || (!hasHistory.has(h.id) && h.current_company)).map((h) => h.id));
  const previousOnly = c.contacts.filter((h) => !currentIds.has(h.id) && hasHistory.has(h.id));
  const strong = c.contacts.filter((h) => h.relationship_status === "strong");
  const future = c.contacts.filter((h) => h.hiring_status === "future_hiring");
  const active = c.contacts.filter((h) => h.hiring_status === "active_hiring");
  const rem = hrReminders({ contacts: c.contacts, calls: c.calls, history: c.history, drives: c.drives, reqs: c.reqs, subs: c.subs, feedback: c.feedback, apps: c.apps, today: c.today, nowMs: c.now });
  const overdue = rem.filter((r) => r.tone === "red");
  const noEmail = c.contacts.filter((h) => !(h.email ?? "").includes("@"));
  const vacancies = c.reqs.reduce((a, r) => a + Number(r.vacancies), 0);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Kpi label="HR contacts" value={c.contacts.length} />
        <Kpi label="Companies" value={companies.size} />
        <Kpi label="Current HRs" value={currentIds.size} />
        <Kpi label="Previous HRs" value={previousOnly.length} />
        <Kpi label="Strong relationships" value={strong.length} tone="green" />
        <Kpi label="Active hiring" value={active.length} tone="green" />
        <Kpi label="Future hiring" value={future.length} />
        <Kpi label="Hiring requirements" value={c.reqs.length} />
        <Kpi label="Expected vacancies" value={vacancies} />
        <Kpi label="Email missing" value={noEmail.length} tone={noEmail.length ? "red" : undefined} />
        <Kpi label="Overdue activities" value={overdue.length} tone={overdue.length ? "red" : undefined} />
        <Kpi label="Follow-ups due" value={rem.filter((r) => r.tone === "amber").length} tone="amber" />
      </div>

      <Card title="HR relationship pipeline" bodyClass="p-3">
        <div className="grid gap-2 sm:grid-cols-4 xl:grid-cols-8">
          {HR_STAGES.map((s) => {
            const n = c.contacts.filter((h) => stageOf(h) === s.key).length;
            return (
              <Link key={s.key} href={`/hr-contacts?tab=pipeline#${s.key}`} className={`rounded-[5px] border border-t-4 border-line bg-white px-3 py-2 hover:bg-slate-50 ${s.bar}`}>
                <div className="text-[11px] text-muted">{s.label}</div>
                <div className="text-lg font-semibold tabular-nums text-navy">{n}</div>
              </Link>
            );
          })}
        </div>
      </Card>

      <Card title={`Priority reminders (${rem.length})`} bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName="hr-priority-reminders"
            empty="Nothing pending. Every HR has been contacted and has a follow-up set."
            columns={[{ key: "t", label: "HR / activity" }, { key: "o", label: "Owner" }, { key: "w", label: "When" }]}
            rows={rem.slice(0, 12).map((r) => ({
              key: r.key,
              values: [r.title, r.owner ?? "Unassigned", r.when?.slice(0, 10)],
              cells: [
                <Link key="t" href={hLink(r.hr_id)} className="text-navy hover:text-brand">{r.title}</Link>,
                <span key="o" className="text-xs">{r.owner ?? "Unassigned"}</span>,
                <Badge key="w" tone={r.tone === "red" ? "red" : r.tone === "amber" ? "amber" : "blue"}>{fmtDate(r.when)}</Badge>,
              ],
            }))}
          />
        </div>
      </Card>
    </div>
  );
}

/** §3 Stage-wise board with the owner and hiring signal on each card. */
function pipeline(c: HCtx) {
  const only = staffFilter(c);
  const shown = only ? c.contacts.filter((h) => (h.assigned_to ?? "") === only) : c.contacts;
  const owners = [...new Set(c.contacts.map((h) => h.assigned_to).filter(Boolean))] as string[];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Link href="/hr-contacts?tab=pipeline" className={chip(!only)}>All staff</Link>
        {owners.map((o) => (
          <Link key={o} href={`/hr-contacts?tab=pipeline&staff=${encodeURIComponent(o)}`} className={chip(only === o)}>{o}</Link>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {HR_STAGES.map((s) => {
          const rows = shown.filter((h) => stageOf(h) === s.key);
          return (
            <section key={s.key} id={s.key} className={`rounded-[5px] border border-t-4 border-line bg-slate-50/60 ${s.bar}`}>
              <header className="flex items-center justify-between px-3 py-2">
                <span className="text-[13px] font-medium text-navy">{s.label}</span>
                <span className="text-xs tabular-nums text-muted">{rows.length}</span>
              </header>
              <ul className="space-y-2 p-2">
                {rows.map((h) => (
                  <li key={h.id} className="rounded-[5px] border border-line bg-white p-2.5">
                    <Link href={hLink(h.id)} className="text-[13px] font-medium text-navy hover:text-brand">{h.full_name}</Link>
                    <div className="truncate text-[11px] text-muted">{h.current_company ?? "—"}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <Badge tone={relationshipTone(h.relationship_status)}>{RELATIONSHIP_STATUSES.find(([k]) => k === h.relationship_status)?.[1] ?? "New"}</Badge>
                      <span className="text-muted">{h.assigned_to ?? "Unassigned"}</span>
                    </div>
                  </li>
                ))}
                {!rows.length && <li className="px-1 py-2 text-[11px] text-muted">None</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** §8 Upcoming hiring requirements across every HR. */
function requirements(c: HCtx) {
  const total = c.reqs.reduce((a, r) => a + Number(r.vacancies), 0);
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi label="Requirements" value={c.reqs.length} />
        <Kpi label="Expected vacancies" value={total} />
        <Kpi label="Confirmed" value={c.reqs.filter((r) => r.status === "confirmed").length} tone="green" />
        <Kpi label="Pending" value={c.reqs.filter((r) => r.status === "pending").length} tone="amber" />
      </div>
      <Card title={`Upcoming hiring requirements (${c.reqs.length})`} bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName="hr-requirements"
            minWidth="min-w-[52rem]"
            empty="No hiring requirements recorded yet."
            footer={<>Vacancies {total}</>}
            columns={[
              { key: "c", label: "Company / HR" }, { key: "r", label: "Role" }, { key: "v", label: "Vacancies", align: "right" }, { key: "e", label: "Expected" },
              { key: "o", label: "Owner" }, { key: "s", label: "Status" }, { key: "a", label: "" },
            ]}
            rows={c.reqs.map((r) => {
              const st = REQUIREMENT_STATUSES.find(([k]) => k === r.status)?.[1] ?? r.status;
              return {
                key: r.id,
                values: [`${r.company} ${hrNameOf(c, r.hr_id)}`, r.role, Number(r.vacancies), r.expected_period ?? r.expected_date, r.assigned_to, st, ""],
                cells: [
                  <span key="c"><div className="text-[13px] font-medium text-navy">{r.company}</div><div className="text-[11px] text-muted"><HrName c={c} id={r.hr_id} /></div></span>,
                  <span key="r" className="text-xs">{r.role}</span>,
                  r.vacancies,
                  <span key="e" className="text-xs">{r.expected_period ?? fmtDate(r.expected_date)}</span>,
                  <span key="o" className="text-xs">{r.assigned_to ?? "—"}</span>,
                  <Badge key="s" tone={requirementTone(r.status)}>{st}</Badge>,
                  <form key="a" action={setRequirementStatusAction.bind(null, r.id, "confirmed")}>
                    <input type="hidden" name="back" value="/hr-contacts?tab=requirements" />
                    {r.status !== "confirmed" && <button className="text-xs text-muted hover:text-brand">Confirm</button>}
                  </form>,
                ],
              };
            })}
          />
        </div>
      </Card>
      <form action={addRequirementAction}>
        <FormSection title="Add a hiring requirement">
          <FormGroup title="Requirement" first>
            <FormGrid cols={4}>
              {hrSelect(c)}
              <TextField label="Role" name="role" required />
              <TextField label="Vacancies" name="vacancies" type="number" />
              <SelectField label="Status" name="status" options={REQUIREMENT_STATUSES} />
              <SelectField label="Owner" name="assigned_to" blank="Owner…">{c.staff.filter((s) => s.active !== false).map((s) => <option key={s.id}>{s.full_name}</option>)}</SelectField>
              <TextField label="Expected period" name="expected_period" placeholder="e.g. December" />
              <TextField label="Expected date" name="expected_date" type="date" />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Candidate profile">
            <FormGrid cols={4}>
              <TextField label="Qualification" name="qualification" />
              <TextField label="Branches" name="branches" />
              <TextField label="Package" name="package" />
              <TextField label="Experience" name="experience" />
              <TextField label="Location" name="location" />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">Add requirement</button></FormActions>
        </FormSection>
      </form>
    </div>
  );
}

/** §19 Reminder centre, grouped exactly as the spec lists them. */
function reminders(c: HCtx) {
  const rem = hrReminders({ contacts: c.contacts, calls: c.calls, history: c.history, drives: c.drives, reqs: c.reqs, subs: c.subs, feedback: c.feedback, apps: c.apps, today: c.today, nowMs: c.now });
  const groups = REMINDER_GROUPS.map((g) => [g, rem.filter((r) => r.group === g)] as const);
  const total = rem.length;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi label="Total reminders" value={total} />
        <Kpi label="Urgent" value={rem.filter((r) => r.tone === "red").length} tone="red" />
        <Kpi label="Due soon" value={rem.filter((r) => r.tone === "amber").length} tone="amber" />
        <Kpi label="Groups active" value={groups.filter(([, rows]) => rows.length).length} />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {groups.map(([label, rows]) => (
          <Card key={label} title={`${label} (${rows.length})`} bodyClass="p-0">
            <ul className="divide-y divide-line">
              {rows.slice(0, 8).map((r) => (
                <li key={r.key} className="flex items-center justify-between gap-2 px-3 py-2">
                  {r.hr_id
                    ? <Link href={hLink(r.hr_id)} className="text-[13px] text-navy hover:text-brand">{r.title}</Link>
                    : <span className="text-[13px] text-navy">{r.title}</span>}
                  <span className={`shrink-0 text-[11px] ${r.tone === "red" ? "text-red-600" : "text-muted"}`}>{r.owner ?? fmtDate(r.when)}</span>
                </li>
              ))}
              {rows.length > 8 && <li className="px-3 py-1.5 text-[11px] text-muted">+{rows.length - 8} more</li>}
              {!rows.length && <li className="px-3 py-3 text-xs text-muted">Nothing pending.</li>}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}

/** §7 Every staff member who has worked this relationship, kept after they leave. */
export function Relationships({ c, hr }: { c: HCtx; hr: HrContact }) {
  const rows = staffRelationships(c.calls, hr.id);
  const active = new Set(c.staff.filter((s) => s.active !== false).map((s) => s.full_name));
  return (
    <Card title="MasterVLSI staff relationship" bodyClass="p-3">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {rows.map((r) => (
          <div key={r.staff} className="rounded-[5px] border border-line bg-white p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-navy">{r.staff}</span>
              <Badge tone={relationshipTone(r.strength)}>{RELATIONSHIP_STATUSES.find(([k]) => k === r.strength)?.[1]}</Badge>
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-navy">{r.interactions}</div>
            <div className="text-[11px] text-muted">interactions · {r.connected} connected</div>
            <div className="text-[11px] text-muted">Last contacted {fmtDate(r.last_contacted)}</div>
            {!active.has(r.staff) && <div className="mt-1 text-[10px] text-amber-700">Former staff — history retained</div>}
          </div>
        ))}
        {!rows.length && <div className="sm:col-span-4"><Empty>No one has logged a conversation with this HR yet.</Empty></div>}
      </div>
      <dl className="mt-4 grid gap-x-6 sm:grid-cols-2">
        <Field label="First introduced by" value={hr.introduced_by} />
        <Field label="Primary relationship owner" value={hr.assigned_to} />
        <Field label="Alternative owner" value={hr.alt_assigned_to} />
        <Field label="Last successful contact" value={fmtDate(rows[0]?.last_contacted)} />
        <Field label="Next follow-up" value={istDateTime(hr.next_follow_up)} />
        <Field label="Next action" value={hr.follow_up_note} />
      </dl>
    </Card>
  );
}

/** §5 Employment history: one row per stint, each keeping its own email. */
export function Employment({ c, hr }: { c: HCtx; hr: HrContact }) {
  const mine = c.history.filter((h) => h.hr_id === hr.id).sort((a, b) => (b.from_date ?? "").localeCompare(a.from_date ?? ""));
  return (
    <Card title="Employment & email history" icon={<History size={15} />} bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
        <DataGrid
          fileName="hr-employment-history"
          minWidth="min-w-[52rem]"
          empty="No employment history recorded."
          columns={[
            { key: "n", label: "#", align: "right" }, { key: "c", label: "Company" }, { key: "d", label: "Designation" }, { key: "e", label: "Official email" },
            { key: "f", label: "From" }, { key: "t", label: "To" }, { key: "du", label: "Duration" }, { key: "s", label: "Status" }, { key: "x", label: "" },
          ]}
          rows={mine.map((h, k) => ({
            key: h.id,
            values: [k + 1, h.company, h.designation, h.official_email, h.from_date, h.to_date ?? "Present", duration(h.from_date, h.to_date), h.to_date ? "Previous" : "Current", ""],
            cells: [
              k + 1,
              <span key="c" className="font-medium">{h.company}</span>,
              <span key="d" className="text-xs">{h.designation ?? "—"}</span>,
              <span key="e" className="text-xs">{h.official_email ?? "—"}</span>,
              <span key="f" className="text-xs">{fmtDate(h.from_date)}</span>,
              <span key="t" className="text-xs">{h.to_date ? fmtDate(h.to_date) : "Present"}</span>,
              <span key="du" className="text-xs">{duration(h.from_date, h.to_date)}</span>,
              <Badge key="s" tone={h.to_date ? "slate" : "green"}>{h.to_date ? "Previous" : "Current"}</Badge>,
              <form key="x" action={deleteRowAction.bind(null, "hr_company_history", h.id)}><button className="text-xs text-muted hover:text-brand">Delete</button></form>,
            ],
          }))}
        />
      </div>
      <form action={changeCompanyAction.bind(null, hr.id)} className="border-t border-line p-4">
        <input type="hidden" name="back" value={`/hr-contacts?tab=database&id=${hr.id}`} />
        <FormGroup title="Record a company change" first>
          <p className="mb-2 text-[11px] text-muted">The current stint is closed with this date and keeps its own email and designation. Nothing already recorded is overwritten.</p>
          <FormGrid cols={3}>
            <TextField label="New company" name="company" required />
            <TextField label="New designation" name="designation" />
            <TextField label="New official email" name="email" />
            <TextField label="Joined on" name="from_date" type="date" required />
            <TextField label="Location" name="location" />
            <SelectField label="Replacement HR at the old company" name="replacement_hr_id" blank="Replacement HR at old company…">
              {c.contacts.filter((x) => x.id !== hr.id).map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
            </SelectField>
          </FormGrid>
        </FormGroup>
        <FormActions><button className="btn-primary">Record company change</button></FormActions>
      </form>
    </Card>
  );
}

/** §7 Communication log plus the single form that logs a contact and sets the next step. */
export function Communication({ c, hr }: { c: HCtx; hr: HrContact }) {
  const mine = c.calls.filter((x) => x.hr_id === hr.id);
  return (
    <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
      <Card title={`Communication history (${mine.length})`} icon={<Phone size={15} />} bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName="hr-communication"
            empty="No conversations logged yet."
            columns={[{ key: "d", label: "Date" }, { key: "s", label: "Staff" }, { key: "m", label: "Mode" }, { key: "o", label: "Outcome" }, { key: "r", label: "Discussion" }]}
            rows={mine.map((x) => ({
              key: x.id,
              values: [x.call_date, x.by_name, x.mode ?? "call", x.outcome, x.remarks],
              cells: [
                <span key="d" className="whitespace-nowrap text-xs">{fmtDate(x.call_date)}</span>,
                <span key="s" className="text-xs">{x.by_name ?? "—"}</span>,
                <span key="m" className="text-xs capitalize">{x.mode ?? "call"}</span>,
                <Badge key="o" tone={outcomeTone(x.outcome)}>{x.outcome ?? "—"}</Badge>,
                <span key="r" className="text-xs">{x.remarks}</span>,
              ],
            }))}
          />
        </div>
      </Card>
      <form action={logContactAction.bind(null, hr.id)}>
        <input type="hidden" name="back" value={`/hr-contacts?tab=database&id=${hr.id}`} />
        <FormSection title="Log a conversation">
          <FormGroup title="Conversation" first>
            <FormGrid cols={2}>
              <SelectField label="Mode" name="mode" options={CONTACT_MODES} />
              <SelectField label="Outcome" name="outcome" options={["Connected", "Interested", "Replied", "To follow up", "Not connected", "Not interested"]} />
              <SelectField label="Activity" name="activity" wide="full" options={["Introduction call", "Placement discussion", "Follow-up", "Profiles shared", "Interview scheduling", "Drive confirmation"]} />
              <TextAreaField label="Discussion" name="remarks" required rows={3} placeholder="What was discussed" />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Next step">
            <FormGrid cols={2}>
              <SelectField label="Move to stage" name="stage" wide="full" blank="Keep current stage" options={HR_STAGES.map((s) => [s.key, s.label] as const)} />
              <TextField label="Next follow-up" name="next_date" type="date" />
              <TextField label="Time" name="next_time" type="time" />
              <TextField label="Next action" name="next_note" wide="full" />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">Save conversation</button></FormActions>
        </FormSection>
      </form>
    </div>
  );
}

/** Drives already running at any company this HR has worked for. */
export function Opportunities({ c, hr }: { c: HCtx; hr: HrContact }) {
  const key = (v?: string | null) => (v ?? "").toLowerCase().split(" ")[0];
  const theirs = new Set([hr.current_company, ...c.history.filter((h) => h.hr_id === hr.id).map((h) => h.company)].map(key).filter(Boolean));
  const rows = c.drives.filter((d) => theirs.has(key(d.company)));
  return (
    <Card title={`Placement opportunities (${rows.length})`} bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
        <DataGrid
          fileName="hr-opportunities"
          empty={<>No drives yet at this HR&apos;s companies. <Link href="/placements" className="text-brand hover:underline">Create a drive</Link>.</>}
          columns={[{ key: "c", label: "Company" }, { key: "r", label: "Role" }, { key: "d", label: "Date" }, { key: "s", label: "Status" }]}
          rows={rows.map((d) => ({
            key: d.id,
            values: [d.company, d.job_role, d.drive_date, d.status],
            cells: [<span key="c" className="font-medium">{d.company}</span>, <span key="r" className="text-xs">{d.job_role}</span>, <span key="d" className="text-xs">{fmtDate(d.drive_date)}</span>, <span key="s" className="text-xs capitalize">{d.status}</span>],
          }))}
        />
      </div>
    </Card>
  );
}

/** Free-text reference note. Hidden fields keep the rest of the row intact on save. */
export function ReferenceNote({ hr }: { hr: HrContact }) {
  const keep = ["id", "full_name", "designation", "department", "phone", "email", "linkedin", "city", "current_company", "company_type", "joined_on", "hr_code", "stage", "relationship_status", "hiring_status", "assigned_to", "alt_assigned_to", "introduced_by", "source", "personal_email", "previous_company", "preferred_contact"] as const;
  return (
    <form action={saveRowAction.bind(null, "hr_contacts")}>
      {keep.map((k) => <input key={k} type="hidden" name={k} value={(hr[k] as string) ?? ""} />)}
      <FormSection title="Reference / hiring insight">
        <FormGrid cols={1}>
          <TextAreaField label="Reference note" name="reference_note" value={hr.reference_note} rows={4} placeholder="How do we know this HR? Past hiring, batches, references…" />
        </FormGrid>
        <FormActions><button className="btn-primary">Save</button></FormActions>
      </FormSection>
    </form>
  );
}

/** The HR profile: identity, pipeline position and the stage control. */
export function HrProfile({ c, hr }: { c: HCtx; hr: HrContact }) {
  const acts = c.acts.filter((a) => a.hr_id === hr.id);
  return (
    <div className="space-y-5">
      <section>
        <RecordHeader
          name={<Link href={hLink(hr.id)} className="hover:text-brand">{hr.full_name}</Link>}
          code={hr.hr_code ?? "—"}
          photo={initials(hr.full_name)}
          status={
            <span className="flex flex-wrap items-center gap-1.5">
              <Badge tone={relationshipTone(hr.relationship_status)}>{RELATIONSHIP_STATUSES.find(([k]) => k === hr.relationship_status)?.[1] ?? "New"}</Badge>
              <Badge tone={hr.hiring_status === "active_hiring" ? "green" : hr.hiring_status === "future_hiring" ? "amber" : "slate"}>{hiringLabel(hr.hiring_status)}</Badge>
            </span>
          }
        />
        <div className="rounded-[9px] border border-[#dce4ed] bg-white p-4 shadow-sm">
          <div className="min-w-0">
            <div className="text-sm text-muted">{hr.designation}{hr.current_company ? ` · ${hr.current_company}` : ""}</div>
            <div className="mt-2 flex flex-wrap gap-4 text-[13px] text-[#515b73]">
              {hr.phone && <a href={`tel:${hr.phone}`} className="flex items-center gap-1 hover:text-brand"><Phone size={13} /> {hr.phone}</a>}
              {hr.email && <a href={`mailto:${hr.email}`} className="flex items-center gap-1 hover:text-brand"><Mail size={13} /> {hr.email}</a>}
              {hr.linkedin && <a href={`https://${hr.linkedin.replace(/^https?:\/\//, "")}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-brand"><Link2 size={13} /> LinkedIn</a>}
              {hr.city && <span className="flex items-center gap-1"><MapPin size={13} /> {hr.city}</span>}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#dce4ed] pt-3">
            {HR_STAGES.map((s) => (
              <form key={s.key} action={moveHrStageAction.bind(null, hr.id, s.key)}>
                <input type="hidden" name="back" value={`/hr-contacts?tab=database&id=${hr.id}`} />
                <button className={chip(stageOf(hr) === s.key, "text-[11px]")}>{s.label}</button>
              </form>
            ))}
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="HR details">
          <dl>
            <Field label="Permanent HR ID" value={hr.hr_code} />
            <Field label="Department" value={hr.department} />
            <Field label="Personal email" value={hr.personal_email} />
            <Field label="Preferred contact" value={hr.preferred_contact} />
            <Field label="Source" value={hr.source ? HR_SOURCES[hr.source] ?? hr.source : null} />
            <Field label="Introduced by" value={hr.introduced_by} />
            <Field label="Last verified" value={fmtDate(hr.last_verified)} />
          </dl>
        </Card>
        <Card title="Current organization" className="bg-navy-soft">
          <div className="mb-2 flex items-center gap-2 text-base font-medium text-navy"><Building2 size={18} className="text-brand" /> {hr.current_company ?? "—"}</div>
          <dl>
            <Field label="Joined on" value={fmtDate(hr.joined_on)} />
            <Field label="Previous company" value={hr.previous_company} />
            <Field label="Company type" value={hr.company_type} />
            <Field label="Stage" value={hrStageLabel(hr.stage)} />
          </dl>
        </Card>
      </div>

      <Relationships c={c} hr={hr} />
      <Employment c={c} hr={hr} />
      <Communication c={c} hr={hr} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Opportunities c={c} hr={hr} />
        <ReferenceNote hr={hr} />
      </div>

      <Card title={`Activity log (${acts.length})`} bodyClass="p-0">
        <ul className="divide-y divide-line">
          {acts.slice(0, 15).map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
              <span className="text-navy">{a.summary}</span>
              <span className="shrink-0 text-muted">{a.by_name} · {fmtDate(a.created_at)}</span>
            </li>
          ))}
          {!acts.length && <li className="px-3 py-3 text-xs text-muted">Nothing logged yet.</li>}
        </ul>
      </Card>
    </div>
  );
}

/** §4 The HR database: searchable list, allocation, and the registration form. */
export function Database({ c }: { c: HCtx }) {
  const q = typeof c.sp.q === "string" ? c.sp.q.trim().toLowerCase() : "";
  const shown = c.contacts.filter((h) => !q || [h.full_name, h.current_company, h.phone, h.email, h.hr_code].some((v) => v?.toLowerCase().includes(q)));
  return (
    <>
    <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      <Stat label="HR contacts" value={c.contacts.length} />
      <Stat label="Companies" value={new Set(c.contacts.map((h) => h.current_company).filter(Boolean)).size} tone="blue" />
      <Stat label="Strong relationships" value={c.contacts.filter((h) => h.relationship_status === "strong").length} tone="green" />
      <Stat label="Active hiring" value={c.contacts.filter((h) => h.hiring_status === "active_hiring").length} tone="green" />
      <Stat label="Unassigned" value={c.contacts.filter((h) => !h.assigned_to).length} tone="amber" />
      <Stat label="Email missing" value={c.contacts.filter((h) => !(h.email ?? "").includes("@")).length} tone="red" />
    </div>
    <Card title={`HR database (${shown.length} of ${c.contacts.length})`} bodyClass="p-0">
      <form className="border-b border-line p-3">
        <input type="hidden" name="tab" value="database" />
        <input name="q" defaultValue={q} placeholder="Search by name, HR ID, company, phone or email" aria-label="Search HR" className="input" />
      </form>
      <form action={allocateHrAction} className="overflow-x-auto">
        <input type="hidden" name="back" value="/hr-contacts?tab=database" />
        <div className="p-3">
          <NoEnterSubmit>
            <DataGrid
              fileName="hr-database"
              minWidth="min-w-[60rem]"
              empty="No HR matches that search."
              columns={[
                { key: "sel", label: "" }, { key: "hr", label: "HR" }, { key: "co", label: "Company" }, { key: "st", label: "Stage" }, { key: "rel", label: "Relationship" },
                { key: "hi", label: "Hiring" }, { key: "o", label: "Owner" }, { key: "n", label: "Next follow-up" },
              ]}
              rows={shown.map((h) => ({
                key: h.id,
                values: ["", `${h.full_name} ${h.hr_code ?? ""} ${h.designation ?? ""}`, h.current_company, hrStageLabel(h.stage), relLabel(h.relationship_status), hiringLabel(h.hiring_status), h.assigned_to ?? "Unassigned", h.next_follow_up],
                cells: [
                  <input key="sel" type="checkbox" name="ids" value={h.id} aria-label={`Select ${h.full_name}`} />,
                  <span key="hr"><Link href={hLink(h.id)} className="font-medium text-navy hover:text-brand">{h.full_name}</Link><div className="text-[11px] text-muted">{h.hr_code} · {h.designation ?? "—"}</div></span>,
                  <span key="co" className="text-xs">{h.current_company ?? "—"}</span>,
                  <span key="st" className="text-xs">{hrStageLabel(h.stage)}</span>,
                  <Badge key="rel" tone={relationshipTone(h.relationship_status)}>{relLabel(h.relationship_status)}</Badge>,
                  <span key="hi" className="text-xs">{hiringLabel(h.hiring_status)}</span>,
                  <span key="o" className="text-xs">{h.assigned_to ?? "Unassigned"}</span>,
                  <span key="n" className="text-xs">{h.next_follow_up ? istDateTime(h.next_follow_up) : "—"}</span>,
                ],
              }))}
            />
          </NoEnterSubmit>
        </div>
        {c.admin && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line p-3 text-xs">
            <span className="text-muted">Allocate selected to</span>
            <select name="to" aria-label="Allocate to" className="input w-auto py-1.5">
              {c.staff.filter((s) => s.active !== false).map((s) => <option key={s.id}>{s.full_name}</option>)}
            </select>
            <button className="btn-primary py-1.5 text-xs whitespace-nowrap">Allocate</button>
          </div>
        )}
      </form>
    </Card>
    </>
  );
}

export const HR_TABS: Record<string, (c: HCtx) => ReactNode> = {
  dashboard, pipeline, requirements, reminders,
};
