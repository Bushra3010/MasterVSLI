import { Link2, Mail, MessageCircle, Phone } from "lucide-react";
import Link from "@/components/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { FormActions, FormGrid, FormGroup, ReadField, RecordHeader, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { RecordForm, RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Flash } from "@/components/student360";
import { Badge, PageHeader } from "@/components/ui";
import { nowMs } from "@/lib/calendar";
import { fmtDate, istDateTime, istTime, todayISO } from "@/lib/format";
import { RequirementForm } from "../requirement-form";
import { createHrRepo, hrLabel, hrReminders, staffRelationships } from "@/lib/hr";
import { contributionFor, createHrDriveRepo } from "@/lib/hr-drives";
import { getRepo } from "@/lib/server";
import { getStore, requireStaff } from "@/lib/session";
import {
  CONFIRMATIONS,
  confirmationTone,
  CONTACT_MODES,
  HIRING_STATUSES,
  hiringLabel,
  HR_SOURCES,
  HR_STAGES,
  hrStageLabel,
  RELATIONSHIP_STATUSES,
  relationshipTone,
  REQUIREMENT_STATUSES,
  requirementTone,
  SENTIMENTS,
  sentimentTone,
  SUBMISSION_STATUSES,
  submissionTone,
  type Drive,
  type DriveResponse,
  type HrCall,
  type HrContact,
  type HrHistory,
  type HrRequirement,
  type Staff,
  type StudentApplication,
} from "@/lib/types";
import { deleteRowAction, saveRowAction } from "../../crm-actions";
import {
  addFeedbackAction, changeCompanyAction, closeFeedbackAction, completeTaskAction,
  logContactAction, moveHrStageAction, setRequirementStatusAction,
} from "../actions";
import { chip, ReferenceNote } from "../tabs";

/** One HR contact, laid out like ERP 360's record pages: one tab per part of the relationship. */
export const HR_RECORD_TABS = [
  { id: "overview", label: "Overview" },
  { id: "personal", label: "Personal Information" },
  { id: "company", label: "Company Information" },
  { id: "contact", label: "Contact Details" },
  { id: "relationship", label: "Relationship & Ownership" },
  { id: "employment", label: "Employment History" },
  { id: "requirements", label: "Hiring Requirements" },
  { id: "conversations", label: "Conversations" },
  { id: "drives", label: "Drives & Students" },
  { id: "feedback", label: "Feedback" },
  { id: "history", label: "History" },
];

const dash = <span className="text-slate-300">—</span>;
const v = (x: ReactNode) => (x === null || x === undefined || x === "" ? dash : x);
const dateOf = (iso?: string | null) => (iso ? iso.slice(0, 10) : null);
const outcomeTone = (o?: string | null) =>
  (o === "Interested" ? "green" : o === "Connected" ? "blue" : o === "Not interested" ? "red" : "amber") as "green" | "blue" | "red" | "amber";

function duration(from?: string | null, to?: string | null) {
  if (!from) return null;
  const end = to ? new Date(to) : new Date();
  const months = Math.max(0, (end.getFullYear() - new Date(from).getFullYear()) * 12 + end.getMonth() - new Date(from).getMonth());
  return `${Math.floor(months / 12)} yr ${months % 12} mo`;
}

/** "Field | Details | Field | Details" table, as on the ERP 360 overview. */
function FieldTable({ rows }: { rows: [string, ReactNode][] }) {
  const pairs: [string, ReactNode][][] = [];
  for (let i = 0; i < rows.length; i += 2) pairs.push(rows.slice(i, i + 2));
  return (
    <div className="overflow-x-auto">
      <table className="grid-edit min-w-[40rem] text-[13px]">
        <thead><tr><th className="w-[18%]">Field</th><th>Details</th><th className="w-[18%]">Field</th><th>Details</th></tr></thead>
        <tbody>
          {pairs.map((p, i) => (
            <tr key={i}>
              {p.map(([k, val]) => [<td key={`${k}-k`} className="px-2 py-1.5 text-[#475569]">{k}</td>, <td key={`${k}-v`} className="px-2 py-1.5 text-[#17243b]">{v(val)}</td>])}
              {p.length === 1 && <><td className="px-2 py-1.5">{dash}</td><td className="px-2 py-1.5">{dash}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One overview block with its "Open / edit" jump to the tab. */
function Block({ title, to, children }: { title: string; to?: string; children: ReactNode }) {
  return (
    <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
      <header className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold text-[#23354b]">{title}</h3>
        {to && <TabLink to={to}>Open / edit</TabLink>}
      </header>
      {children}
    </section>
  );
}

/** A plain register table (Excel-style), with an empty-state row. */
function Register({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="grid-edit min-w-[40rem] text-[13px]">
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="px-2 py-1.5">{v(c)}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={head.length} className="px-2 py-2 text-muted">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="rounded-[9px] border border-[#dce4ed] bg-white p-4 shadow-sm">
    <h2 className="mb-3 text-[15px] font-bold text-[#23354b]">{title}</h2>
    {children}
  </section>
);

const SummaryCard = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
    <h3 className="text-[15px] font-bold text-[#23354b]">{title}</h3>
    {children}
  </section>
);

export async function HrRecord({ id, sp, initial }: { id: string; sp: Record<string, string | string[] | undefined>; initial?: string }) {
  await requireStaff();
  const repo = await getRepo();
  const db = await getStore();
  const [contacts, history, calls, allDrives, staffRows] = await Promise.all([
    repo.list<HrContact>("hr_contacts", { order: { column: "full_name" } }),
    repo.list<HrHistory>("hr_company_history", { order: { column: "from_date", ascending: false } }),
    repo.list<HrCall>("hr_calls", { order: { column: "call_date", ascending: false } }),
    repo.drives(),
    repo.staff(),
  ]);
  const hr = contacts.find((h) => h.id === id);
  if (!hr) notFound();
  const drives = allDrives as Drive[];
  const staff = (staffRows as Staff[]).filter((s) => s.active !== false);
  const dr = createHrDriveRepo(db);
  const [acts, reqs, tasks, subs, feedback, responses, apps] = await Promise.all([
    createHrRepo(db).activities(id),
    db.select<HrRequirement>("hr_requirements", { order: { column: "created_at", ascending: false } }),
    dr.tasks(),
    dr.submissions(),
    dr.feedback(),
    db.select<DriveResponse>("drive_responses"),
    db.select<StudentApplication>("student_applications"),
  ]);
  const today = todayISO();

  const self = `/hr-contacts/${id}`;
  const backTo = (tab: string) => <input type="hidden" name="back" value={`${self}?tab=${tab}`} />;
  const f = (k: keyof HrContact) => (hr[k] as string) ?? "";
  const staffOpts = staff.map((s) => <option key={s.id}>{s.full_name}</option>);
  const relLabel = RELATIONSHIP_STATUSES.find(([k]) => k === hr.relationship_status)?.[1] ?? "New";
  const stage = hr.stage ?? "new_hr";

  const stints = history.filter((h) => h.hr_id === id).sort((a, b) => (b.from_date ?? "").localeCompare(a.from_date ?? ""));
  // Newest first: several entries on the same day are ordered by when they were recorded.
  const newestFirst = <T extends { created_at?: string | null }>(a: T, b: T, day: (x: T) => string | null | undefined) =>
    (day(b) ?? "").localeCompare(day(a) ?? "") || (b.created_at ?? "").localeCompare(a.created_at ?? "");
  const myCalls = calls.filter((x) => x.hr_id === id).sort((a, b) => newestFirst(a, b, (x) => x.call_date));
  const myReqs = reqs.filter((r) => r.hr_id === id);
  const myFeedback = feedback.filter((x) => x.hr_id === id).sort((a, b) => newestFirst(a, b, (x) => x.created_at?.slice(0, 10)));
  const mySubs = subs.filter((s) => s.hr_id === id);
  // Drives this HR runs, and drives at any company they have worked for.
  const key = (x?: string | null) => (x ?? "").toLowerCase().split(" ")[0];
  const theirs = new Set([hr.current_company, ...stints.map((h) => h.company)].map(key).filter(Boolean));
  const myDrives = drives.filter((d) => d.hr_id === id || theirs.has(key(d.company))).sort((a, b) => (b.drive_date ?? "").localeCompare(a.drive_date ?? ""));
  const driveIds = new Set(myDrives.map((d) => d.id));
  const myTasks = tasks.filter((t) => t.hr_id === id || (t.drive_id && driveIds.has(t.drive_id))).sort((a, b) => a.due_on.localeCompare(b.due_on));
  const k = contributionFor(id, drives, responses, apps);
  const interested = (driveId: string) => responses.filter((r) => r.drive_id === driveId && r.response === "yes").length;
  const rels = staffRelationships(calls, id);
  const rem = hrReminders({ contacts, calls, history, drives, reqs, subs, feedback, apps, today, nowMs: nowMs() }).filter((r) => r.hr_id === id);
  const profile = [hr.full_name, hr.designation, hr.department, hr.city, hr.current_company, hr.company_type, hr.phone, hr.email, hr.linkedin, hr.preferred_contact, hr.source, hr.assigned_to];
  const completion = (100 * profile.filter(Boolean).length) / profile.length;
  const wa = hr.phone ? `https://wa.me/${hr.phone.replace(/\D/g, "").replace(/^(\d{10})$/, "91$1")}` : null;
  const timeline = [
    ...acts.map((a) => ({ at: a.created_at, text: a.summary, by: a.by_name })),
    ...myCalls.map((x) => ({ at: x.call_date, text: `${x.activity || "Conversation"} (${x.mode ?? "call"}) — ${x.outcome ?? "—"}${x.remarks ? `: ${x.remarks}` : ""}`, by: x.by_name })),
    ...stints.map((h) => ({ at: h.from_date ?? h.created_at ?? "", text: `Joined ${h.company}${h.designation ? ` as ${h.designation}` : ""}`, by: null })),
    ...(hr.created_at ? [{ at: hr.created_at, text: `Added to the HR database as ${hr.hr_code ?? "—"}`, by: null }] : []),
  ].filter((e) => e.at).sort((a, b) => b.at.localeCompare(a.at));

  const header = (
    <>
      {hr.phone && <a href={`tel:${hr.phone}`} className="btn-ghost py-1 text-xs"><Phone size={13} /> Call</a>}
      {hr.email && <a href={`mailto:${hr.email}`} className="btn-ghost py-1 text-xs"><Mail size={13} /> Email</a>}
      {wa && <a href={wa} target="_blank" rel="noreferrer" className="btn-ghost py-1 text-xs"><MessageCircle size={13} /> WhatsApp</a>}
      {hr.linkedin && <a href={`https://${hr.linkedin.replace(/^https?:\/\//, "")}`} target="_blank" rel="noreferrer" className="btn-ghost py-1 text-xs"><Link2 size={13} /> LinkedIn</a>}
    </>
  );

  const requirementRows = (withAction: boolean) => myReqs.map((r) => [
    r.role, r.company, r.package,
    [fmtDate(r.expected_date), r.interview_to && r.interview_to !== r.expected_date ? fmtDate(r.interview_to) : null].filter(Boolean).join(" – ") || r.expected_period,
    r.interview_mode, [r.qualification, r.branches, r.domain].filter(Boolean).join(" · "),
    r.passout_from ? `${r.passout_from}–${r.passout_to ?? ""}` : null, r.experience, r.assigned_to,
    <Badge key="s" tone={requirementTone(r.status)}>{REQUIREMENT_STATUSES.find(([x]) => x === r.status)?.[1] ?? r.status}</Badge>,
    ...(withAction ? [r.status !== "confirmed" ? (
      <form key="c" action={setRequirementStatusAction.bind(null, r.id, "confirmed")}>
        {backTo("requirements")}
        <button className="text-xs text-muted underline hover:text-brand">Confirm</button>
      </form>
    ) : null] : []),
  ]);
  const driveRows = (withLink: boolean) => myDrives.map((d) => [
    d.company, d.job_role, fmtDate(d.drive_date), d.coordinator,
    <Badge key="c" tone={confirmationTone(d.confirmation)}>{CONFIRMATIONS.find(([x]) => x === d.confirmation)?.[1] ?? "Pending"}</Badge>,
    interested(d.id), d.hr_id === id ? "This HR" : "Company drive",
    ...(withLink ? [<Link key="l" href={`/hr-contacts?tab=drives&drive=${d.id}`} className="text-xs text-brand underline">Configure</Link>] : []),
  ]);
  const feedbackRows = (withAction: boolean) => myFeedback.map((x) => [
    <span key="d">{fmtDate(x.created_at)}{x.created_at ? <span className="block text-[11px] text-muted">{istTime(x.created_at)}</span> : null}</span>, x.drive_id ? drives.find((d) => d.id === x.drive_id)?.company : null,
    <Badge key="s" tone={sentimentTone(x.sentiment)}>{SENTIMENTS.find(([s]) => s === x.sentiment)?.[1]}</Badge>,
    x.feedback, x.action, x.assigned_to, fmtDate(x.due_on),
    <Badge key="st" tone={x.status === "closed" ? "green" : x.status === "in_progress" ? "blue" : "amber"}>{x.status === "in_progress" ? "In progress" : x.status === "closed" ? "Closed" : "Open"}</Badge>,
    ...(withAction ? [x.status !== "closed" ? (
      <form key="c" action={closeFeedbackAction.bind(null, x.id)}>
        {backTo("feedback")}
        <button className="text-xs text-muted underline hover:text-brand">Close</button>
      </form>
    ) : null] : []),
  ]);

  return (
    <RecordTabs tabs={HR_RECORD_TABS} initial={initial}>
      <PageHeader
        title="HR Management 360°"
        subtitle={`${hr.full_name} · ${hr.hr_code ?? "—"}${hr.designation ? ` · ${hr.designation}` : ""}${hr.current_company ? ` · ${hr.current_company}` : ""}`}
        actions={<><Link href="/hr-contacts?tab=database" className="btn-ghost">HR database</Link><Link href="/hr-contacts?tab=database&add=1" className="btn-save">+ Add HR</Link></>}
        tabs={<RecordTabStrip label="HR contact sections" />}
      />
      <RecordHeader
        name={hr.full_name}
        code={hr.hr_code ?? "—"}
        completion={completion}
        status={
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-[#475569]">{[hr.designation, hr.current_company].filter(Boolean).join(" · ") || "—"}</span>
            <Badge tone={relationshipTone(hr.relationship_status)}>{relLabel}</Badge>
            <Badge tone={hr.hiring_status === "active_hiring" ? "green" : hr.hiring_status === "future_hiring" ? "amber" : "slate"}>{hiringLabel(hr.hiring_status)}</Badge>
            <span className="text-[#475569]">Owner: <b>{hr.assigned_to ?? "Unassigned"}</b></span>
          </span>
        }
      >
        {header}
        <TabLink to="employment" className="btn-ghost py-1 text-xs">Update company / email</TabLink>
        <TabLink to="conversations" className="btn-ghost py-1 text-xs">Log interaction</TabLink>
        <TabLink to="relationship" className="btn-ghost py-1 text-xs">Manage staff</TabLink>
      </RecordHeader>
      <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-[9px] border border-[#dce4ed] bg-white px-3 py-2 shadow-sm">
        <span className="mr-1 text-[12px] font-medium text-[#475569]">Pipeline stage</span>
        {HR_STAGES.map((s) => (
          <form key={s.key} action={moveHrStageAction.bind(null, hr.id, s.key)}>
            <input type="hidden" name="back" value={self} />
            <button className={chip(stage === s.key, "text-[11px]")}>{s.label}</button>
          </form>
        ))}
      </div>
      <Flash sp={sp} />

      {/* Personal, Company, Contact and Relationship are one form: the save rebuilds the whole HR row. */}
      <RecordForm action={saveRowAction.bind(null, "hr_contacts")}>
        <input type="hidden" name="id" value={hr.id} />
        <input type="hidden" name="hr_code" value={f("hr_code")} />
        <input type="hidden" name="stage" value={f("stage")} />
        <input type="hidden" name="reference_note" value={f("reference_note")} />
        <TabPanel id="personal">
          <Panel title="Personal information">
            <FormGrid cols={4}>
              <TextField label="Full name" name="full_name" value={f("full_name")} required />
              <TextField label="Designation" name="designation" value={f("designation")} />
              <TextField label="Department" name="department" value={f("department")} />
              <TextField label="Location" name="city" value={f("city")} />
              <TextField label="Joining date" name="joined_on" type="date" value={f("joined_on")} max={todayISO()} />
              <ReadField label="Permanent HR ID">{hr.hr_code ?? "—"}</ReadField>
            </FormGrid>
          </Panel>
        </TabPanel>
        <TabPanel id="company">
          <Panel title="Company information">
            <FormGrid cols={4}>
              <TextField label="Current company" name="current_company" value={f("current_company")} />
              <TextField label="Previous company" name="previous_company" value={f("previous_company")} />
              <TextField label="Company type" name="company_type" value={f("company_type")} />
            </FormGrid>
            <p className="mt-2 text-[12px] text-muted">Changing the current company here does not create a history entry — use “Record a company change” in Employment History for that.</p>
          </Panel>
        </TabPanel>
        <TabPanel id="contact">
          <Panel title="Contact details">
            <FormGrid cols={4}>
              <TextField label="Mobile number" name="phone" value={f("phone")} />
              <TextField label="Official email" name="email" value={f("email")} />
              <TextField label="Personal email" name="personal_email" value={f("personal_email")} />
              <TextField label="LinkedIn profile" name="linkedin" value={f("linkedin")} />
              <SelectField label="Preferred contact" name="preferred_contact" value={f("preferred_contact")} blank>
                {CONTACT_MODES.map(([, l]) => <option key={l}>{l}</option>)}
              </SelectField>
            </FormGrid>
          </Panel>
        </TabPanel>
        <TabPanel id="relationship">
          <Panel title="Relationship & ownership">
            <FormGrid cols={4}>
              <SelectField label="Contact source" name="source" value={f("source")} blank options={Object.entries(HR_SOURCES)} />
              <TextField label="Introduced by" name="introduced_by" value={f("introduced_by")} />
              <SelectField label="Assigned staff" name="assigned_to" value={f("assigned_to")} blank="Unassigned">{staffOpts}</SelectField>
              <SelectField label="Alternative staff" name="alt_assigned_to" value={f("alt_assigned_to")} blank>{staffOpts}</SelectField>
              <SelectField label="Relationship status" name="relationship_status" value={f("relationship_status")} options={RELATIONSHIP_STATUSES} />
              <SelectField label="Hiring status" name="hiring_status" value={f("hiring_status")} options={HIRING_STATUSES} />
            </FormGrid>
          </Panel>
        </TabPanel>
        <TabPanel id="personal" also={["company", "contact", "relationship"]}>
          <FormActions note={`${hr.hr_code ?? ""} · the permanent HR ID and employment history are not edited here.`}>
            <Link href={self} className="btn-ghost">Cancel</Link>
            <button className="btn-primary">Save changes</button>
          </FormActions>
        </TabPanel>
      </RecordForm>

      <TabPanel id="relationship" className="mt-3 space-y-3">
        <Panel title="MasterVLSI staff relationship">
          <Register
            head={["Staff", "Interactions", "Connected", "Last contacted", "Strength", ""]}
            rows={rels.map((r) => [
              r.staff, r.interactions, r.connected, fmtDate(r.last_contacted),
              <Badge key="s" tone={relationshipTone(r.strength)}>{RELATIONSHIP_STATUSES.find(([x]) => x === r.strength)?.[1]}</Badge>,
              staff.some((s) => s.full_name === r.staff) ? null : <span key="f" className="text-[11px] text-amber-700">Former staff — history retained</span>,
            ])}
            empty="No one has logged a conversation with this HR yet."
          />
          <div className="mt-2">
            <FieldTable rows={[
              ["First introduced by", hr.introduced_by], ["Primary relationship owner", hr.assigned_to],
              ["Alternative owner", hr.alt_assigned_to], ["Last successful contact", fmtDate(rels[0]?.last_contacted)],
              ["Next follow-up", hr.next_follow_up ? istDateTime(hr.next_follow_up) : null], ["Next action", hr.follow_up_note],
            ]} />
          </div>
        </Panel>
      </TabPanel>

      <TabPanel id="overview" className="space-y-3">
        {/* ERP 360 HR Profile: key facts, staff relationships and the lifetime placement contribution. */}
        <h2 className="text-[16px] font-bold text-[#23354b]">{hr.full_name} — {hr.hr_code ?? "HR"}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([
            ["Current company", hr.current_company], ["Official email", hr.email], ["Mobile", hr.phone], ["Owner", hr.assigned_to ?? "Unassigned"],
            ["Last spoken by", myCalls[0] ? `${myCalls[0].by_name ?? "—"} · ${fmtDate(myCalls[0].call_date)}` : "—"],
            ["Strong connections", rels.filter((r) => r.strength === "strong").map((r) => r.staff).join(", ") || "—"],
            ["Next follow-up", hr.next_follow_up ? istDateTime(hr.next_follow_up) : "—"],
            ["Completed drives", myDrives.filter((d) => d.hr_id === id && d.drive_date && d.drive_date < today).length],
          ] as [string, ReactNode][]).map(([label, v]) => (
            <div key={label} className="rounded-[9px] border border-[#dce4ed] bg-white px-2.5 py-1.5 shadow-sm">
              <span className="block text-[11px] text-[#475569]">{label}</span>
              <b className="block truncate text-[14px] text-[#23354b]">{v || "—"}</b>
            </div>
          ))}
        </div>
        <Panel title="Staff relationships">
          <Register
            head={["Staff", "Relationship", "Interactions"]}
            rows={rels.map((r) => [r.staff, RELATIONSHIP_STATUSES.find(([x]) => x === r.strength)?.[1] ?? r.strength, r.interactions])}
            empty="No staff has logged an interaction yet."
          />
        </Panel>
        <Panel title="Lifetime placement contribution">
          <div className="grid grid-cols-4 gap-2 lg:grid-cols-7">
            {([["Interested", k.interested], ["Shared", k.shared], ["Shortlisted", k.shortlisted], ["Attended", k.attended], ["Selected", k.selected], ["Offered", k.offers], ["Joined", k.joined]] as [string, number][]).map(([label, n]) => (
              <div key={label} className="rounded-[9px] border border-[#dce4ed] bg-white px-2.5 py-1.5 text-center">
                <span className="block text-[11px] text-[#475569]">{label}</span>
                <b className="text-[18px] text-[#23354b]">{n}</b>
              </div>
            ))}
          </div>
        </Panel>
        <h2 className="text-[16px] font-bold text-[#23354b]">Complete HR overview</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          <SummaryCard title={`HR reminders (${rem.length})`}>
            <ul className="mt-1 space-y-1 text-[13px]">
              {rem.slice(0, 6).map((r) => <li key={r.key} className={r.tone === "red" ? "text-red-700" : r.tone === "amber" ? "text-amber-800" : "text-sky-800"}>{r.title} <span className="text-muted">· {fmtDate(r.when)}</span></li>)}
              {!rem.length && <li className="text-emerald-700">Nothing pending</li>}
            </ul>
          </SummaryCard>
          <SummaryCard title={`Recent activity (${timeline.length})`}>
            <ul className="mt-1 space-y-1 text-[13px]">
              {timeline.slice(0, 5).map((e, i) => <li key={i}>{e.text} <span className="text-muted">· {fmtDate(e.at)}</span></li>)}
              {!timeline.length && <li className="text-muted">Nothing logged yet.</li>}
            </ul>
          </SummaryCard>
          <SummaryCard title={`Profile completion · ${Math.round(completion)}%`}>
            <div className="my-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-[#c65d25]" style={{ width: `${completion}%` }} /></div>
            <p className="text-[13px]">Conversations <b>{myCalls.length}</b> · Requirements <b>{myReqs.length}</b> · Drives <b>{k.drives}</b></p>
            <p className="text-[13px]">Students interested <b>{k.interested}</b> · Selected <b>{k.selected}</b> · Joined <b>{k.joined}</b></p>
            <p className="text-[13px]">Stage: <b>{hrStageLabel(hr.stage)}</b> · Next follow-up: <b>{hr.next_follow_up ? istDateTime(hr.next_follow_up) : "—"}</b></p>
          </SummaryCard>
        </div>

        <Block title="Personal information" to="personal">
          <FieldTable rows={[
            ["Full name", hr.full_name], ["Permanent HR ID", hr.hr_code],
            ["Designation", hr.designation], ["Department", hr.department],
            ["Location", hr.city], ["Joining date", fmtDate(hr.joined_on)],
          ]} />
        </Block>
        <Block title="Company information" to="company">
          <FieldTable rows={[
            ["Current company", hr.current_company], ["Company type", hr.company_type],
            ["Previous company", hr.previous_company], ["Last verified", fmtDate(hr.last_verified)],
          ]} />
        </Block>
        <Block title="Contact details" to="contact">
          <FieldTable rows={[
            ["Mobile number", hr.phone], ["Official email", hr.email],
            ["Personal email", hr.personal_email], ["LinkedIn profile", hr.linkedin],
            ["Preferred contact", hr.preferred_contact],
          ]} />
        </Block>
        <Block title="Relationship & ownership" to="relationship">
          <FieldTable rows={[
            ["Contact source", hr.source ? HR_SOURCES[hr.source] ?? hr.source : null], ["Introduced by", hr.introduced_by],
            ["Assigned staff", hr.assigned_to], ["Alternative staff", hr.alt_assigned_to],
            ["Relationship status", relLabel], ["Hiring status", hiringLabel(hr.hiring_status)],
            ["Pipeline stage", hrStageLabel(hr.stage)], ["Next action", hr.follow_up_note],
            ["Reference / hiring insight", hr.reference_note],
          ]} />
        </Block>
        <Block title="Employment history" to="employment">
          <Register
            head={["Company", "Location", "Designation", "Official email", "From", "To", "Status"]}
            rows={stints.map((h) => [h.company, h.location || (h.to_date ? null : hr.city), h.designation, h.official_email, fmtDate(h.from_date), h.to_date ? fmtDate(h.to_date) : "Present", h.to_date ? "Previous" : "Current"])}
            empty="No employment history recorded."
          />
        </Block>
        <Block title="Hiring requirements" to="requirements">
          <Register head={["Role", "Company", "CTC", "Interview", "Mode", "Qualification · branches · domain", "Passout", "Category", "Staff", "Status"]} rows={requirementRows(false)} empty="No hiring requirements recorded." />
        </Block>
        <Block title="Recent conversations" to="conversations">
          <Register head={["Date", "Staff", "Mode", "Outcome", "Discussion"]} rows={myCalls.slice(0, 5).map((x) => [fmtDate(x.call_date), x.by_name, x.mode ?? "call", x.outcome, x.remarks])} empty="No conversations logged yet." />
        </Block>
        <Block title="Drives & students" to="drives">
          <Register head={["Company", "Role", "Interview", "Coordinator", "Status", "Interested", "Linked as"]} rows={driveRows(false)} empty="No drives at this HR's companies yet." />
        </Block>
        <Block title="Feedback" to="feedback">
          <Register head={["Date", "Drive", "Sentiment", "Feedback", "Action", "Owner", "Due", "Status"]} rows={feedbackRows(false)} empty="No feedback recorded." />
        </Block>
      </TabPanel>

      <TabPanel id="employment" className="space-y-3">
        <Panel title="Employment & email history">
          <Register
            head={["#", "Company", "Location", "Designation", "Official email", "From", "To", "Duration", "Status", ""]}
            rows={stints.map((h, i) => [
              i + 1, h.company, h.location || (h.to_date ? null : hr.city), h.designation, h.official_email, fmtDate(h.from_date), h.to_date ? fmtDate(h.to_date) : "Present", duration(h.from_date, h.to_date),
              <Badge key="s" tone={h.to_date ? "slate" : "green"}>{h.to_date ? "Previous" : "Current"}</Badge>,
              <form key="d" action={deleteRowAction.bind(null, "hr_company_history", h.id)}><button className="text-xs text-muted underline hover:text-brand">Delete</button></form>,
            ])}
            empty="No employment history recorded."
          />
          <form action={changeCompanyAction.bind(null, hr.id)} className="mt-3 border-t border-[#dce4ed] pt-3">
            {backTo("employment")}
            <FormGroup title="Preserve employment history" first>
              <p className="mb-2 text-[11px] text-muted">The current stint is closed on the last working date and keeps its own email and designation. Nothing already recorded is overwritten.</p>
              <FormGrid cols={3}>
                <TextField label="Last working date" name="end_date" type="date" max={todayISO()} />
                <TextField label="New company" name="company" required />
                <TextField label="New official email" name="email" />
                <TextField label="Joining date" name="from_date" type="date" required max={todayISO()} />
                <TextField label="New designation" name="designation" />
                <SelectField label="Replacement HR reference" name="replacement_hr_id" blank="Replacement HR at old company…">
                  <option value="NA">NA — no replacement HR yet</option>
                  {contacts.filter((x) => x.id !== hr.id).map((x) => <option key={x.id} value={x.id}>{hrLabel(x)}</option>)}
                </SelectField>
                <TextField label="Location" name="location" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">Save</button></FormActions>
          </form>
        </Panel>
      </TabPanel>

      <TabPanel id="requirements" className="space-y-3">
        <Panel title={`Hiring requirements (${myReqs.length})`}>
          <Register head={["Role", "Company", "CTC", "Interview", "Mode", "Qualification · branches · domain", "Passout", "Category", "Staff", "Status", ""]} rows={requirementRows(true)} empty="No hiring requirements recorded." />
          <div className="mt-3 border-t border-[#dce4ed] pt-3">
            <RequirementForm
              hidden={<><input type="hidden" name="hr_id" value={hr.id} />{backTo("requirements")}</>}
              hr={<ReadField label="HR / Recruiter name">{hrLabel(hr)}</ReadField>}
              company={hr.current_company}
              owner={hr.assigned_to}
              staff={staff.map((x) => x.full_name)}
            />
          </div>
        </Panel>
      </TabPanel>

      <TabPanel id="conversations" className="space-y-3">
        <Panel title={`Communication history (${myCalls.length})`}>
          <Register
            head={["Date", "Staff", "Mode", "Action taken", "Outcome", "Discussion", "Next follow-up", "Next action"]}
            rows={myCalls.map((x, i) => [
              <span key="d" className={i === 0 ? "font-semibold" : ""}>{fmtDate(x.call_date)}{x.created_at ? <span className="block text-[11px] text-muted">recorded {istTime(x.created_at)}</span> : null}{i === 0 && myCalls.length > 1 ? <span className="block text-[11px] text-emerald-700">Latest</span> : null}</span>,
              x.by_name, <span key="m" className="capitalize">{x.mode ?? "call"}</span>, x.activity, <Badge key="o" tone={outcomeTone(x.outcome)}>{x.outcome ?? "—"}</Badge>, x.remarks,
              x.next_at ? `${fmtDate(istDateTime(x.next_at).slice(0, 10))} ${istTime(x.next_at)}` : null, x.next_note,
            ])}
            empty="No conversations logged yet."
          />
          <form action={logContactAction.bind(null, hr.id)} className="mt-3 border-t border-[#dce4ed] pt-3">
            {backTo("conversations")}
            {/* ERP 360 "Record interaction": Staff, Date, Time, Mode, Outcome, Relationship, Pipeline, Next follow-up, Discussion, Next action. */}
            <FormGroup title="Record interaction" first>
              <FormGrid cols={4}>
                <SelectField label="Staff" name="staff" value={hr.assigned_to ?? ""} blank="Me">{staffOpts}</SelectField>
                <TextField label="Date" name="call_date" type="date" value={today} max={today} />
                <TextField label="Time" name="call_time" type="time" value="10:00" />
                <SelectField label="Mode" name="mode" options={CONTACT_MODES} />
                <SelectField label="Outcome" name="outcome" options={["Connected", "Not connected", "Replied", "No response", "Interested", "To follow up", "Not interested"]} />
                <SelectField label="Relationship" name="relationship" value={hr.relationship_status ?? "developing"} options={RELATIONSHIP_STATUSES.filter(([x]) => x !== "new")} />
                <SelectField label="Pipeline" name="stage" value={stage} options={HR_STAGES.map((s) => [s.key, s.label] as const)} />
                <TextField label="Next follow-up" name="next_date" type="date" />
                <TextAreaField label="Discussion" name="remarks" required rows={2} placeholder="What was discussed" wide />
                <TextField label="Next action" name="next_note" wide />
                <SelectField label="Activity" name="activity" options={["Follow-up", "Introduction call", "Placement discussion", "Profiles shared", "Interview scheduling", "Drive confirmation"]} />
                <TextField label="Next follow-up time" name="next_time" type="time" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">Save</button></FormActions>
          </form>
        </Panel>
      </TabPanel>

      <TabPanel id="drives" className="space-y-3">
        <Panel title={`Drives (${myDrives.length})`}>
          <Register head={["Company", "Role", "Interview", "Coordinator", "Status", "Interested", "Linked as", ""]} rows={driveRows(true)} empty="No drives at this HR's companies yet." />
          <p className="mt-2 text-[12px]"><Link href="/placements" className="text-brand underline">Create a drive in Placements</Link> · set this HR on it under <Link href="/hr-contacts?tab=drives" className="text-brand underline">Drives & Reminders</Link>.</p>
        </Panel>
        <Panel title="Students placed through this HR">
          <FieldTable rows={[
            ["Drives run", k.drives], ["Students interested", k.interested],
            ["Profiles shared", k.shared], ["Shortlisted", k.shortlisted],
            ["Attended", k.attended], ["Selected", k.selected],
            ["Offers", k.offers], ["Joined", k.joined],
          ]} />
        </Panel>
        <Panel title="Drive reminder activities">
          <Register
            head={["Due", "Activity", "Owner", "Status", ""]}
            rows={myTasks.map((t) => [
              <span key="d" className={t.due_on < today && t.status === "pending" ? "text-red-600" : ""}>{fmtDate(t.due_on)}</span>,
              `${drives.find((d) => d.id === t.drive_id)?.company ?? "—"} — ${t.title}`, t.assigned_to,
              <Badge key="s" tone={t.status === "done" ? "green" : t.due_on < today ? "red" : "amber"}>{t.status === "done" ? "Done" : t.status === "skipped" ? "Skipped" : t.due_on < today ? "Overdue" : "Pending"}</Badge>,
              t.status === "pending" ? <form key="m" action={completeTaskAction.bind(null, t.id)}>{backTo("drives")}<button className="text-xs text-muted underline hover:text-brand">Mark done</button></form> : null,
            ])}
            empty="No reminder activities. Configure a drive to generate its sequence."
          />
        </Panel>
        <Panel title="Student sheets sent to this HR">
          <Register
            head={["Drive", "File", "Students", "Scheduled", "Status"]}
            rows={mySubs.map((s) => [drives.find((d) => d.id === s.drive_id)?.company, s.file_name, s.student_count, s.scheduled_at ? istDateTime(s.scheduled_at) : null, <Badge key="s" tone={submissionTone(s.status)}>{SUBMISSION_STATUSES.find(([x]) => x === s.status)?.[1] ?? s.status}</Badge>])}
            empty="No student sheet sent to this HR yet."
          />
        </Panel>
      </TabPanel>

      <TabPanel id="feedback" className="space-y-3">
        <Panel title={`HR feedback and corrective action (${myFeedback.length})`}>
          <Register head={["Date", "Drive", "Sentiment", "Feedback", "Action", "Owner", "Due", "Status", ""]} rows={feedbackRows(true)} empty="No feedback recorded." />
          <form action={addFeedbackAction} className="mt-3 border-t border-[#dce4ed] pt-3">
            <input type="hidden" name="hr_id" value={hr.id} />
            {backTo("feedback")}
            <FormGroup title="Record feedback" first>
              <FormGrid cols={4}>
                <ReadField label="HR">{hr.full_name}</ReadField>
                <SelectField label="Drive" name="drive_id" blank="Drive (optional)…">
                  {[...myDrives, ...drives.filter((d) => !driveIds.has(d.id))].map((d) => <option key={d.id} value={d.id}>{d.company} — {fmtDate(d.drive_date)}</option>)}
                </SelectField>
                <SelectField label="Sentiment" name="sentiment" options={SENTIMENTS} />
                <TextField label="What the HR said" name="feedback" required wide="full" />
              </FormGrid>
            </FormGroup>
            <FormGroup title="Corrective action">
              <FormGrid cols={4}>
                <TextField label="Action to take" name="action" />
                <SelectField label="Owner" name="assigned_to" blank="Owner…">{staffOpts}</SelectField>
                <TextField label="Due" name="due_on" type="date" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">Record feedback</button></FormActions>
          </form>
        </Panel>
      </TabPanel>

      <TabPanel id="history" className="space-y-3">
        <Panel title="Activity timeline">
          <Register head={["Date", "Activity", "By"]} rows={timeline.map((e) => [dateOf(e.at) ? fmtDate(e.at) : null, e.text, e.by])} empty="Nothing logged yet." />
        </Panel>
        <ReferenceNote hr={hr} back={`${self}?tab=history`} />
      </TabPanel>
    </RecordTabs>
  );
}
