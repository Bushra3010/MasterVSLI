import Link from "@/components/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CheckField, FormActions, FormGrid, FormGroup, RecordHeader, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { RecordForm, RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Flash } from "@/components/student360";
import { Badge, PageHeader } from "@/components/ui";
import { nowMs } from "@/lib/calendar";
import { collegeReminders, createCollegeRepo } from "@/lib/colleges";
import { daysBetween, fmtDate, inr, istDateTime, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { getStore, isAdmin, requireStaff } from "@/lib/session";
import {
  COLLEGE_ACTIVITY_KINDS, COLLEGE_STAGES, collegeStageLabel, OPPORTUNITY_KINDS, REFERENCE_TYPES, stageLabel,
  type CampusDrive, type College, type CollegeDocument, type CollegeEvent, type CollegeFeedback, type CollegeFinance, type CollegeOpportunity,
  type CollegeReference, type Lead, type Letter, type Mou, type StudentApplication, type StudentListItem, type TpoContact, type TpoInteraction,
} from "@/lib/types";
import { deleteRowAction, saveRowAction, uploadMouAction } from "../../crm-actions";
import { addCollegeLeadAction, allocateCollegesAction, collegeFollowUpAction, moveCollegeStageAction, uploadCollegeDocAction } from "../actions";
import { CollegeLoginButton } from "../college-login";

/** The college record, laid out like ERP 360's record pages: one tab per part of the college relationship. */
export const COLLEGE_RECORD_TABS = [
  { id: "overview", label: "Overview" },
  { id: "basic", label: "Basic Information" },
  { id: "contacts", label: "Contacts (TPO / HOD)" },
  { id: "mou", label: "MoU & Agreements" },
  { id: "students", label: "Students & Alumni" },
  { id: "placements", label: "Campus Drives & Placements" },
  { id: "events", label: "Seminars & Events" },
  { id: "opportunities", label: "Opportunities" },
  { id: "finance", label: "Finance" },
  { id: "documents", label: "Documents" },
  { id: "history", label: "Follow-ups & History" },
];

const dash = <span className="text-slate-300">—</span>;
const v = (x: ReactNode) => (x === null || x === undefined || x === "" ? dash : x);
const stageOf = (c: College) => c.stage ?? (c.status === "partner" ? "mou_signed" : "new");
const isAlumni = (s: StudentListItem, today: string) => s.status === "completed" || s.status === "expired" || Boolean(s.validity_end && s.validity_end < today);
const mouTone = (s: string, end?: string | null) => {
  if (s === "expired" || (end && end < todayISO())) return ["red", "Expired"] as const;
  if (s === "active" && end && daysBetween(todayISO(), end) <= 90) return ["amber", "Expiring"] as const;
  return [s === "active" ? "green" : "slate", s[0].toUpperCase() + s.slice(1)] as const;
};
const driveTone = (s: string) => (s === "completed" ? "green" : s === "ongoing" ? "blue" : s === "upcoming" ? "amber" : "slate") as "green" | "blue" | "amber" | "slate";
const oppTone = { open: "blue", proposed: "amber", won: "green", lost: "red" } as const;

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
function Register({ head, rows, empty, min = "40rem" }: { head: string[]; rows: ReactNode[][]; empty: string; min?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="grid-edit text-[13px]" style={{ minWidth: min }}>
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="px-2 py-1.5">{v(c)}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={head.length} className="px-2 py-2 text-muted">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const Panel = ({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) => (
  <section className="rounded-[9px] border border-[#dce4ed] bg-white p-4 shadow-sm">
    <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-[15px] font-bold text-[#23354b]">{title}</h2>
      {actions}
    </header>
    {children}
  </section>
);

/** A form that adds a row for this college, below a register. */
const AddForm = ({ children }: { children: ReactNode }) => <div className="mt-3 border-t border-[#dce4ed] pt-3">{children}</div>;

export async function CollegeRecord({ id, sp, initial }: { id: string; sp: Record<string, string | string[] | undefined>; initial?: string }) {
  const session = await requireStaff();
  const repo = await getRepo();
  const db = await getStore();
  const [x] = await db.select<College>("colleges", { eq: { id } });
  if (!x) notFound();
  const admin = isAdmin(session);
  const now = nowMs();
  const today = todayISO();
  const byCollege = { eq: { college_id: id } };
  const [me, tpos, mous, drives, allStudents, acts, refs, opps, events, feedback, finance, docs, leads, staff, courses, interactions, letters, applications, logins, submissions] = await Promise.all([
    repo.staffForUser(session.userId, session.email),
    db.select<TpoContact>("tpo_contacts", { ...byCollege, order: { column: "name" } }),
    db.select<Mou>("mous", { ...byCollege, order: { column: "start_date", ascending: false } }),
    db.select<CampusDrive>("campus_drives", { ...byCollege, order: { column: "drive_date", ascending: false } }),
    repo.students({ status: "all" }),
    createCollegeRepo(db).activities(id),
    db.select<CollegeReference>("college_references", { ...byCollege, order: { column: "created_at", ascending: false } }),
    db.select<CollegeOpportunity>("college_opportunities", { ...byCollege, order: { column: "created_at", ascending: false } }),
    db.select<CollegeEvent>("college_events", { ...byCollege, order: { column: "event_date", ascending: false } }),
    db.select<CollegeFeedback>("college_feedback", { ...byCollege, order: { column: "on_date", ascending: false } }),
    db.select<CollegeFinance>("college_finance", { ...byCollege, order: { column: "created_at", ascending: false } }),
    db.select<CollegeDocument>("college_documents", { ...byCollege, order: { column: "created_at", ascending: false } }),
    db.select<Lead>("leads", { ...byCollege, order: { column: "created_at", ascending: false } }),
    repo.staff(),
    repo.courses(),
    db.select<TpoInteraction>("tpo_interactions", { order: { column: "on_date", ascending: false } }),
    db.select<Letter>("issued_letters"),
    db.select<StudentApplication>("student_applications"),
    db.select<{ user_id: string }>("college_logins", byCollege).catch(() => [] as { user_id: string }[]),
    db.select<{ id: string; status: string }>("college_submissions", byCollege).catch(() => [] as { id: string; status: string }[]),
  ]);
  const myName = me?.full_name ?? session.name;
  const students = allStudents.filter((s) => s.college_id === id);
  const sids = new Set(students.map((s) => s.id));
  const tpoName = new Map(tpos.map((t) => [t.id, t.name]));
  const talks = interactions.filter((i) => tpoName.has(i.tpo_id));
  const studentLeads = leads.filter((l) => !l.archived);
  const placed = (s: StudentListItem) => s.extra?.placement?.status === "Placed" || applications.some((a) => a.student_id === s.id && a.status === "placed");
  const alumni = students.filter((s) => isAlumni(s, today));
  const internships = letters.filter((l) => l.student_id && sids.has(l.student_id) && (l.template === "internship_offer" || l.template === "internship_completion"));
  const studentApps = applications.filter((a) => sids.has(a.student_id));
  const reminders = collegeReminders([x], tpos, mous, events, today, now);
  const invoiced = finance.filter((f) => f.kind === "invoice").reduce((a, f) => a + Number(f.amount), 0);
  const received = finance.filter((f) => f.kind === "payment").reduce((a, f) => a + Number(f.amount), 0);
  const mou = mous[0];
  const [mt, ml] = mou ? mouTone(mou.status, mou.end_date) : (["slate", "None"] as const);
  const selected = drives.reduce((a, d) => a + d.selected, 0);
  const location = [x.city, x.state].filter(Boolean).join(", ");
  const activeStaff = staff.filter((s) => s.active !== false);
  const back = `/colleges/${x.id}?tab=history`;
  const statusBadge = <Badge tone={x.status === "partner" ? "green" : x.status === "inactive" ? "red" : "slate"}>{x.status === "partner" ? "Partner college" : x.status[0].toUpperCase() + x.status.slice(1)}</Badge>;
  const hiddenCollege = <input type="hidden" name="college_id" value={x.id} />;
  const studentLink = (s: StudentListItem) => <Link href={`/students/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>;
  const studentStatus = (s: StudentListItem) => (isAlumni(s, today) ? <Badge tone="slate">Alumni</Badge> : <Badge tone="green">Active student</Badge>);
  const f = (k: keyof College) => (x[k] as string | null | undefined) ?? "";

  return (
    <RecordTabs tabs={COLLEGE_RECORD_TABS} initial={initial}>
      <PageHeader
        title="College Management 360°"
        subtitle={`${x.name}${x.code ? ` · ${x.code}` : ""}${location ? ` · ${location}` : ""}`}
        actions={<><Link href="/colleges?tab=colleges" className="btn-ghost">All Colleges</Link><Link href={back} className="btn-ghost">College 360 view</Link></>}
        tabs={<RecordTabStrip label="College sections" />}
      />
      <RecordHeader name={x.name} code={x.code ?? undefined} status={statusBadge}>
        <span className="text-[12px] text-[#475569]">{x.city || "City not set"} · {collegeStageLabel(stageOf(x))} · {x.assigned_to ?? "Unassigned"}</span>
        <TabLink to="basic" className="btn-ghost py-1 text-xs">Edit College</TabLink>
        <TabLink to="history" className="btn-ghost py-1 text-xs">Log follow-up</TabLink>
      </RecordHeader>
      <Flash sp={sp} />

      {/* ---------------------------------------------------------------- Overview */}
      <TabPanel id="overview" className="space-y-3">
        {/* ERP 360 College Profile: strength figures, then one tile per register for this college. */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
          {([
            ["Student Strength", x.student_strength ?? 0, "basic"],
            ["Target Students", x.target_students ?? 0, "basic"],
            ["Active Students", students.length - alumni.length, "students"],
            ["Alumni", alumni.length, "students"],
            ["Placed Alumni", alumni.filter(placed).length, "students"],
            ["Contacts", tpos.length, "contacts"],
            ["References", refs.length, "students"],
            ["Incoming Leads", submissions.filter((r) => r.status === "pending").length, "/colleges?tab=incoming"],
            ["Activities", acts.length + talks.length, "history"],
            ["Opportunities", opps.length, "opportunities"],
            ["MoU", mous.length, "mou"],
            ["Seminars", events.length, "events"],
            ["Student Leads", studentLeads.length, "students"],
            ["Admissions", students.length, "students"],
            ["Training", students.filter((s2) => s2.status === "active").length, "students"],
            ["Attendance", students.filter((s2) => s2.status === "active").length, `/colleges?tab=attendance`],
            ["Internships", internships.length, "students"],
            ["Placements", drives.length, "placements"],
            ["Finance", finance.length, "finance"],
            ["Documents", docs.length, "documents"],
            ["College Portal", logins.length, "/colleges?tab=portal"],
            ["Reminders", reminders.length, "history"],
            ["Feedback", feedback.length, "/colleges?tab=feedback"],
          ] as [string, number, string][]).map(([label, n, to]) => {
            const body = <><span className="block text-[11px] text-[#475569]">{label}</span><b className="text-[18px] text-[#23354b]">{n}</b></>;
            const cls = "block rounded-[9px] border border-[#dce4ed] bg-white px-2.5 py-1.5 text-left shadow-sm hover:border-[#e68a4b]";
            return to.startsWith("/") ? <Link key={label} href={to} className={cls}>{body}</Link> : <TabLink key={label} to={to} className={`${cls} w-full`}>{body}</TabLink>;
          })}
        </div>
        <h2 className="text-[16px] font-bold text-[#23354b]">Complete college overview</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
            <h3 className="text-[15px] font-bold text-[#23354b]">Reminders ({reminders.length})</h3>
            <ul className="mt-1 space-y-1 text-[13px]">
              {reminders.map((r) => <li key={r.key} className={r.tone === "red" ? "text-red-700" : r.tone === "amber" ? "text-amber-800" : "text-sky-800"}>{r.title} <span className="text-muted">· {r.when.length > 10 ? istDateTime(r.when) : fmtDate(r.when)}</span></li>)}
              {!reminders.length && <li className="text-emerald-700">Nothing pending</li>}
            </ul>
          </section>
          <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
            <h3 className="text-[15px] font-bold text-[#23354b]">Recent activity ({acts.length})</h3>
            <ul className="mt-1 space-y-1 text-[13px]">
              {acts.slice(0, 5).map((a) => <li key={a.id}><span className="capitalize">{a.kind}</span> · {a.summary} <span className="text-muted">{istDateTime(a.created_at)}</span></li>)}
              {!acts.length && <li className="text-muted">No activity yet.</li>}
            </ul>
          </section>
          <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
            <h3 className="text-[15px] font-bold text-[#23354b]">Key figures</h3>
            <ul className="mt-1 space-y-1 text-[13px]">
              <li>Students: <b>{students.length - alumni.length}</b> active · <b>{alumni.length}</b> alumni · <b>{alumni.filter(placed).length}</b> placed</li>
              <li>Strength {x.student_strength ?? 0} · Target {x.target_students ?? 0}</li>
              <li>Campus drives: <b>{drives.length}</b> · selected <b>{selected}</b></li>
              <li>MoU: <Badge tone={mt}>{ml}</Badge></li>
              <li>Outstanding: <b className={invoiced - received > 0 ? "text-red-600" : ""}>{inr(invoiced - received)}</b></li>
            </ul>
          </section>
        </div>

        <Block title="Basic information" to="basic">
          <FieldTable rows={[
            ["College name", x.name], ["Code", x.code],
            ["Type", x.college_type], ["Affiliation", x.affiliation],
            ["City", x.city], ["State", x.state],
            ["Partner since", fmtDate(x.since)], ["Status", statusBadge],
            ["Departments", x.departments], ["Website", x.website],
            ["Student strength", x.student_strength ?? 0], ["Target students", x.target_students ?? 0],
            ["Pipeline stage", collegeStageLabel(stageOf(x))], ["Allocated staff", x.assigned_to],
            ["Next follow-up", x.next_follow_up ? `${istDateTime(x.next_follow_up)}${x.follow_up_note ? ` — ${x.follow_up_note}` : ""}` : null], ["Source", x.source],
          ]} />
        </Block>
        <Block title="Contacts (TPO / HOD)" to="contacts">
          <Register head={["Name", "Designation · dept", "Phone", "Email", "Next follow-up"]} rows={tpos.map((t) => [<>{t.name}{t.is_primary && <> <Badge tone="green">Primary</Badge></>}</>, [t.designation, t.department].filter(Boolean).join(" · "), t.phone, t.email, fmtDate(t.next_follow_up)])} empty="No contacts yet." />
        </Block>
        <Block title="MoU & agreements" to="mou">
          <Register head={["MoU no.", "Agreement type", "Start", "End", "Status"]} rows={mous.map((m) => { const [tn, lb] = mouTone(m.status, m.end_date); return [m.mou_no, m.agreement_type, fmtDate(m.start_date), fmtDate(m.end_date), <Badge key="s" tone={tn}>{lb}</Badge>]; })} empty="No MoU yet." />
        </Block>
        <Block title="Students & alumni" to="students">
          <FieldTable rows={[
            ["Registered students", students.length], ["In training", students.filter((s) => s.status === "active").length],
            ["Completed", students.filter((s) => s.status === "completed").length], ["Alumni", alumni.length],
            ["Placed alumni", alumni.filter(placed).length], ["Student leads", studentLeads.length],
            ["Reference network", refs.length], ["Internship letters", internships.length],
          ]} />
        </Block>
        <Block title="Campus drives & placements" to="placements">
          <Register head={["Company", "Role", "Date", "Registered", "Selected", "Status"]} rows={drives.slice(0, 5).map((d) => [d.company, d.job_role, fmtDate(d.drive_date), d.registered, d.selected, <Badge key="s" tone={driveTone(d.status)}>{d.status}</Badge>])} empty="No campus drives yet." />
        </Block>
        <Block title="Seminars & events" to="events">
          <Register head={["Date", "Event", "Kind", "Attendees", "Status"]} rows={events.slice(0, 5).map((e) => [fmtDate(e.event_date), e.title, e.kind, e.attendees, e.status])} empty="No seminars or events yet." />
        </Block>
        <Block title="Opportunities" to="opportunities">
          <Register head={["Opportunity", "Kind", "Students", "Value", "Status"]} rows={opps.slice(0, 5).map((o) => [o.title, o.kind, o.students, inr(Number(o.value)), <Badge key="s" tone={oppTone[o.status]}>{o.status}</Badge>])} empty="No opportunities yet." />
        </Block>
        <Block title="Finance summary" to="finance">
          <FieldTable rows={[["Invoiced", inr(invoiced)], ["Received", inr(received)], ["Outstanding", inr(invoiced - received)], ["Student fees collected", inr(students.reduce((a, s) => a + Number(s.paid), 0))]]} />
        </Block>
        <Block title="Documents" to="documents">
          <Register head={["Document", "Type", "Added"]} rows={docs.slice(0, 5).map((d) => [d.title, d.kind, fmtDate(d.created_at)])} empty="No documents yet." />
        </Block>
      </TabPanel>

      {/* ---------------------------------------------------------------- Basic Information (the college save) */}
      <RecordForm action={saveRowAction.bind(null, "colleges")}>
        <input type="hidden" name="id" value={x.id} />
        <TabPanel id="basic" className="space-y-3">
          <Panel title="Profile / Edit · Colleges">
            {/* ERP 360 "Profile / Edit · Colleges" fields, in its order. */}
            <FormGrid cols={3}>
              <TextField label="College Name" name="name" value={f("name")} required />
              <TextField label="City" name="city" value={f("city")} />
              <TextField label="University" name="affiliation" value={f("affiliation")} />
              <TextField label="College Code" name="code" value={f("code")} />
              <SelectField label="College Type" name="college_type" value={f("college_type")} blank="Select" options={[...new Set(["Engineering", "Autonomous", "Affiliated", "Deemed University", "Private University", "Polytechnic", ...(f("college_type") ? [f("college_type")] : [])])]} />
              <TextField label="State" name="state" value={f("state")} />
              <TextField label="Website" name="website" value={f("website")} />
              <TextField label="Student Strength" name="student_strength" type="number" min={0} value={x.student_strength ?? 0} />
              <TextField label="Target Students" name="target_students" type="number" min={0} value={x.target_students ?? 0} />
              <SelectField label="Information Source" name="source" value={f("source")} blank="Select" options={[...new Set(["Staff research", "Student", "Alumni", "Public registration", "Seminar", "Referral", ...(f("source") ? [f("source")] : [])])]} />
              <TextField label="Departments" name="departments" value={f("departments")} placeholder="e.g. ECE, EEE, CSE" />
              <TextField label="Partner since" name="since" type="date" value={f("since")} />
              <SelectField label="Status" name="status" value={x.status ?? "partner"} options={[["partner", "Partner"], ["prospect", "Prospect"], ["inactive", "Inactive"]]} />
              <TextField label="Assigned Staff" name="assigned_view" value={x.assigned_to ?? "Unassigned"} readOnly />
              <TextField label="Stage" name="stage_view" value={collegeStageLabel(stageOf(x))} readOnly />
            </FormGrid>
            <FormActions note="Assigned Staff and Stage change through allocation and follow-ups (Follow-ups & History)."><button className="btn-primary">Save Record</button></FormActions>
          </Panel>
        </TabPanel>
      </RecordForm>

      {/* ---------------------------------------------------------------- Contacts */}
      <TabPanel id="contacts" className="space-y-3">
        <Panel title={`TPO / HOD contacts (${tpos.length})`}>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[56rem] text-[13px]">
              <thead><tr>{["Contact", "Designation · dept", "Phone", "Email", "Call status", "Next follow-up", "Status", ""].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>
                {tpos.map((t) => (
                  <tr key={t.id}>
                    <td className="px-2 py-1.5 font-medium">{t.name}{t.is_primary && <> <Badge tone="green">Primary</Badge></>}</td>
                    <td className="px-2 py-1.5">{v([t.designation, t.department].filter(Boolean).join(" · "))}</td>
                    <td className="px-2 py-1.5">{t.phone ?? <Badge tone="red">Missing</Badge>}</td>
                    <td className="px-2 py-1.5">{v(t.email)}</td>
                    <td className="px-2 py-1.5"><Badge tone={t.call_status === "connected" ? "green" : t.call_status === "non_connected" ? "red" : "slate"}>{t.call_status === "connected" ? "Connected" : t.call_status === "non_connected" ? "Not connected" : "Not called"}</Badge></td>
                    <td className="px-2 py-1.5">{v(fmtDate(t.next_follow_up))}</td>
                    <td className="px-2 py-1.5"><Badge tone={t.active ? "green" : "slate"}>{t.active ? "Active" : "Inactive"}</Badge></td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-xs">
                      <CollegeLoginButton tpoId={t.id} />
                      {" · "}<form action={deleteRowAction.bind(null, "tpo_contacts", t.id)} className="inline"><button className="text-xs text-muted hover:text-brand">Delete</button></form>
                    </td>
                  </tr>
                ))}
                {!tpos.length && <tr><td colSpan={8} className="px-2 py-2 text-muted">No contacts yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <AddForm>
            <form action={saveRowAction.bind(null, "tpo_contacts")}>
              {hiddenCollege}
              <FormGroup title="Add a TPO contact" first>
                <FormGrid cols={4}>
                  <TextField label="TPO name" name="name" required />
                  <TextField label="Designation" name="designation" placeholder="e.g. Training & Placement Officer" />
                  <TextField label="Department" name="department" placeholder="e.g. ECE" />
                  <TextField label="Phone" name="phone" />
                  <TextField label="Email" name="email" type="email" />
                  <TextField label="Next follow-up" name="next_follow_up" type="date" />
                  <CheckField label="Primary contact" name="is_primary" />
                </FormGrid>
              </FormGroup>
              <input type="hidden" name="active" value="on" />
              <FormActions><button className="btn-primary">+ Add TPO Contact</button></FormActions>
            </form>
          </AddForm>
          <p className="mt-2 text-[12px] text-muted">Mark calls as connected / no answer from <Link href="/colleges?tab=contacts" className="text-brand underline">College Management → Contacts</Link>.</p>
        </Panel>
        <Panel title={`Contact interactions (${talks.length})`}>
          <Register head={["Date", "Contact", "Mode", "Summary", "Next follow-up", "By"]} rows={talks.map((h) => [fmtDate(h.on_date), tpoName.get(h.tpo_id), <span key="m" className="capitalize">{h.mode}</span>, h.summary, fmtDate(h.next_follow_up), h.by_name])} empty="No interactions logged yet." />
          {tpos.length > 0 && (
            <AddForm>
              <form action={saveRowAction.bind(null, "tpo_interactions")}>
                <FormGroup title="Log an interaction" first>
                  <FormGrid cols={4}>
                    <SelectField label="Contact" name="tpo_id" required value={tpos.find((t) => t.is_primary)?.id ?? tpos[0].id} options={tpos.map((t) => [t.id, t.name] as const)} />
                    <TextField label="Date" name="on_date" type="date" value={today} />
                    <SelectField label="Mode" name="mode" options={[["call", "Call"], ["visit", "Campus visit"], ["email", "Email"], ["whatsapp", "WhatsApp"], ["meeting", "Meeting"]]} />
                    <TextField label="Next follow-up" name="next_follow_up" type="date" />
                    <TextField label="Summary" name="summary" required placeholder="What was discussed?" wide="full" />
                  </FormGrid>
                </FormGroup>
                <FormActions><button className="btn-primary">+ Log interaction</button></FormActions>
              </form>
            </AddForm>
          )}
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- MoU */}
      <TabPanel id="mou" className="space-y-3">
        <Panel title={`MoU & agreements (${mous.length})`}>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[52rem] text-[13px]">
              <thead><tr>{["MoU no.", "Agreement type", "Start", "End", "Status", "Scope", "Document", ""].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>
                {mous.map((m) => {
                  const [tn, lb] = mouTone(m.status, m.end_date);
                  return (
                    <tr key={m.id}>
                      <td className="px-2 py-1.5 font-mono text-xs">{v(m.mou_no)}</td>
                      <td className="px-2 py-1.5">{m.agreement_type}</td>
                      <td className="px-2 py-1.5">{v(fmtDate(m.start_date))}</td>
                      <td className="px-2 py-1.5">{v(fmtDate(m.end_date))}{m.end_date && m.status === "active" && <div className="text-[11px] text-muted">Renewal in {daysBetween(today, m.end_date)} days</div>}</td>
                      <td className="px-2 py-1.5"><Badge tone={tn}>{lb}</Badge></td>
                      <td className="px-2 py-1.5 text-xs">{v(m.scope)}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        {m.document_path ? <a href={`/api/mou/${m.id}`} target="_blank" rel="noreferrer" className="text-xs text-brand hover:underline">Signed copy</a> : m.document_url ? <a href={m.document_url} target="_blank" rel="noreferrer" className="text-xs text-brand hover:underline">Link</a> : null}
                        <form action={uploadMouAction.bind(null, m.id)} className="mt-1 flex items-center gap-1">
                          <input type="file" name="file" required accept=".pdf,image/*,.doc,.docx" aria-label="Signed MoU file" className="w-36 text-[10px]" />
                          <button className="text-[11px] text-brand hover:underline">Upload</button>
                        </form>
                      </td>
                      <td className="px-2 py-1.5"><form action={deleteRowAction.bind(null, "mous", m.id)}><button className="text-xs text-muted hover:text-brand">Delete</button></form></td>
                    </tr>
                  );
                })}
                {!mous.length && <tr><td colSpan={8} className="px-2 py-2 text-muted">No MoU yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <AddForm>
            <form action={saveRowAction.bind(null, "mous")}>
              {hiddenCollege}
              <FormGroup title="Create an MoU" first>
                <FormGrid cols={4}>
                  <TextField label="MoU no." name="mou_no" />
                  <SelectField label="Agreement type" name="agreement_type" options={["MoU (Training + Placement)", "MoU (Training)", "MoU (Training + Internship)", "Agreement (Campus Drive)", "Agreement (Internship)", "MoU (CoE + Training)"]} />
                  <SelectField label="Status" name="status" options={[["draft", "Draft"], ["review", "Internal review"], ["shared", "Shared with college"], ["active", "Signed & active"]]} />
                  <TextField label="Start date" name="start_date" type="date" />
                  <TextField label="End date" name="end_date" type="date" />
                  <TextField label="Signed copy link (optional)" name="document_url" wide />
                  <TextField label="Scope of collaboration" name="scope" wide="full" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">+ Create MoU</button></FormActions>
            </form>
          </AddForm>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Students & Alumni */}
      <TabPanel id="students" className="space-y-3">
        <Panel title={`Students & alumni (${students.length})`}>
          <Register
            head={["Student", "Enrollment no.", "Course", "Status", "Attendance", "Fee balance", "Placement"]}
            rows={students.map((s) => [studentLink(s), s.enrollment_no, s.course_name, studentStatus(s), `${s.attendance_pct}%`, inr(Number(s.balance)), placed(s) ? <Badge key="p" tone="green">Placed{s.extra?.placement?.company ? ` · ${s.extra.placement.company}` : ""}</Badge> : null])}
            empty="No students from this college yet."
            min="52rem"
          />
        </Panel>
        <Panel title={`Student leads from this college (${studentLeads.length})`}>
          <Register head={["Student", "Mobile", "Stage", "Counsellor", "Added"]} rows={studentLeads.map((l) => [<Link key="l" href={`/leads?id=${l.id}`} className="font-medium text-navy hover:text-brand">{l.full_name}</Link>, l.phone, stageLabel(l.stage), l.assigned_to, fmtDate(l.created_at)])} empty="No student leads from this college yet." />
          <AddForm>
            <form action={addCollegeLeadAction}>
              <input type="hidden" name="back" value={`/colleges/${x.id}?tab=students`} />
              {hiddenCollege}
              <FormGroup title="Add a student lead from this college" first>
                <FormGrid cols={4}>
                  <TextField label="Student name" name="full_name" required />
                  <TextField label="Mobile" name="phone" required />
                  <TextField label="Email" name="email" type="email" />
                  <SelectField label="Course" name="course_code" blank="Course?">
                    {courses.map((c) => <option key={c.id}>{c.code}</option>)}
                  </SelectField>
                  <SelectField label="Counsellor" name="assigned_to" blank="Unassigned">
                    {activeStaff.map((s) => <option key={s.id}>{s.full_name}</option>)}
                  </SelectField>
                  <TextField label="Remarks" name="remarks" placeholder="e.g. from seminar" wide />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">Add to Lead Management</button></FormActions>
            </form>
          </AddForm>
        </Panel>
        <Panel title={`Reference network (${refs.length})`}>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[44rem] text-[13px]">
              <thead><tr>{["Person", "Dept · batch", "Mobile", "Reference to", "Type", ""].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>
                {refs.map((r) => (
                  <tr key={r.id}>
                    <td className="px-2 py-1.5 font-medium">{r.student_id ? <Link href={`/students/${r.student_id}`} className="text-navy hover:text-brand">{r.person_name}</Link> : r.person_name}</td>
                    <td className="px-2 py-1.5">{v([r.department, r.batch].filter(Boolean).join(" · "))}</td>
                    <td className="px-2 py-1.5">{v(r.phone)}</td>
                    <td className="px-2 py-1.5">{v(r.reference_to)}</td>
                    <td className="px-2 py-1.5"><Badge tone={r.person_type === "placed_alumni" ? "green" : r.person_type === "active_student" ? "blue" : "slate"}>{REFERENCE_TYPES.find(([k]) => k === r.person_type)?.[1]}</Badge></td>
                    <td className="px-2 py-1.5"><form action={deleteRowAction.bind(null, "college_references", r.id)}><button className="text-[11px] text-muted hover:text-red-600">Remove</button></form></td>
                  </tr>
                ))}
                {!refs.length && <tr><td colSpan={6} className="px-2 py-2 text-muted">No references.</td></tr>}
              </tbody>
            </table>
          </div>
          <AddForm>
            <form action={saveRowAction.bind(null, "college_references")}>
              {hiddenCollege}
              <FormGroup title="Add a reference" first>
                <FormGrid cols={4}>
                  <SelectField label="Student (optional)" name="student_id" blank="Not a registered student" options={students.map((s) => [s.id, `${s.full_name} · ${s.enrollment_no}`] as const)} />
                  <TextField label="Person's name" name="person_name" required />
                  <SelectField label="Type" name="person_type" options={REFERENCE_TYPES} />
                  <SelectField label="Reference to" name="reference_to" options={["TPO", "HOD", "Principal", "Faculty", "Classmates"]} />
                  <TextField label="Department" name="department" placeholder="e.g. ECE" />
                  <TextField label="Batch" name="batch" />
                  <TextField label="Mobile" name="phone" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">Add reference</button></FormActions>
            </form>
          </AddForm>
        </Panel>
        <Panel title={`Internships (${internships.length})`}>
          <Register head={["Student", "Letter", "Serial", "Issued"]} rows={internships.map((l) => { const s = students.find((k) => k.id === l.student_id)!; return [studentLink(s), l.template === "internship_offer" ? "Internship offer" : "Internship completion", <Link key="o" href={`/documents/${l.serial_no}`} className="font-mono text-xs text-brand underline">{l.serial_no}</Link>, fmtDate(l.issued_at)]; })} empty="No internship letters issued to this college's students yet." />
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Campus drives & placements */}
      <TabPanel id="placements" className="space-y-3">
        <Panel title={`Campus drives (${drives.length}) · ${selected} selected`}>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[56rem] text-[13px]">
              <thead><tr>{["Drive / company", "Date", "Mode", "Registered · attended · shortlisted · selected / status"].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>
                {drives.map((d) => (
                  <tr key={d.id}>
                    <td className="px-2 py-1.5 font-medium">{d.company}{d.job_role ? ` – ${d.job_role}` : ""}<div className="text-[11px] font-normal text-muted">{[d.package, d.eligibility].filter(Boolean).join(" · ")}</div></td>
                    <td className="px-2 py-1.5">{v(fmtDate(d.drive_date))}</td>
                    <td className="px-2 py-1.5"><Badge tone="blue">{d.mode ?? "—"}</Badge></td>
                    <td className="px-2 py-1.5">
                      <form action={saveRowAction.bind(null, "campus_drives")} className="flex flex-wrap items-center gap-1">
                        {(["id", "college_id", "company", "job_role", "drive_date", "mode", "eligibility", "package"] as const).map((k) => <input key={k} type="hidden" name={k} value={(d[k] as string) ?? ""} />)}
                        {(["registered", "attended", "shortlisted", "selected"] as const).map((k) => <input key={k} name={k} type="number" min={0} defaultValue={d[k]} aria-label={k} className="input w-16 py-1" />)}
                        <select name="status" defaultValue={d.status} aria-label="Status" className="input w-auto py-1"><option value="upcoming">Upcoming</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>
                        <button className="btn-navy py-1 text-xs">Save</button>
                        <Badge tone={driveTone(d.status)}>{d.status}</Badge>
                      </form>
                    </td>
                  </tr>
                ))}
                {!drives.length && <tr><td colSpan={4} className="px-2 py-2 text-muted">No campus drives yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <AddForm>
            <form action={saveRowAction.bind(null, "campus_drives")}>
              {hiddenCollege}
              <FormGroup title="Create a campus drive" first>
                <FormGrid cols={4}>
                  <TextField label="Company" name="company" required />
                  <TextField label="Job role" name="job_role" />
                  <TextField label="Drive date" name="drive_date" type="date" />
                  <SelectField label="Mode" name="mode" options={[["onsite", "Onsite"], ["online", "Online"], ["hybrid", "Hybrid"]]} />
                  <TextField label="Package" name="package" placeholder="e.g. 6 LPA" />
                  <TextField label="Eligibility" name="eligibility" placeholder="e.g. B.Tech ECE, 60%+" wide />
                </FormGrid>
              </FormGroup>
              <input type="hidden" name="status" value="upcoming" />
              <FormActions><button className="btn-primary">+ Create Campus Drive</button></FormActions>
            </form>
          </AddForm>
        </Panel>
        <Panel title={`Placements & applications of this college's students (${studentApps.length})`}>
          <Register
            head={["Student", "Company", "Role", "Applied", "Status", "Package"]}
            rows={studentApps.map((a) => { const s = students.find((k) => k.id === a.student_id)!; return [studentLink(s), a.company, a.role, fmtDate(a.applied_on), a.status, a.package]; })}
            empty="No applications or placements recorded for this college's students."
          />
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Seminars & events */}
      <TabPanel id="events" className="space-y-3">
        <Panel title={`Seminars & workshops (${events.length})`}>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[52rem] text-[13px]">
              <thead><tr>{["Date", "Event", "Speaker", "Attendees · leads / status"].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap px-2 py-1.5">{v(fmtDate(e.event_date))}</td>
                    <td className="px-2 py-1.5"><div className="font-medium">{e.title}</div><div className="text-[11px] capitalize text-muted">{e.kind}</div></td>
                    <td className="px-2 py-1.5">{v(e.speaker)}</td>
                    <td className="px-2 py-1.5">
                      <form action={saveRowAction.bind(null, "college_events")} className="flex flex-wrap items-center gap-1">
                        {(["college_id", "kind", "title", "event_date", "speaker", "notes"] as const).map((k) => <input key={k} type="hidden" name={k} value={(e[k] as string) ?? ""} />)}
                        <input type="hidden" name="id" value={e.id} />
                        <input name="attendees" type="number" min={0} defaultValue={e.attendees} aria-label="Attendees" className="input w-16 py-1 text-xs" />
                        <input name="leads_generated" type="number" min={0} defaultValue={e.leads_generated} aria-label="Leads generated" className="input w-14 py-1 text-xs" />
                        <select name="status" defaultValue={e.status} aria-label="Status" className="input w-auto py-1 text-xs"><option value="planned">Planned</option><option value="done">Done</option><option value="cancelled">Cancelled</option></select>
                        <button className="text-[11px] text-navy underline">Save</button>
                      </form>
                    </td>
                  </tr>
                ))}
                {!events.length && <tr><td colSpan={4} className="px-2 py-2 text-muted">No seminars or events yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <AddForm>
            <form action={saveRowAction.bind(null, "college_events")}>
              {hiddenCollege}
              <FormGroup title="Plan a seminar or workshop" first>
                <FormGrid cols={4}>
                  <SelectField label="Kind" name="kind" options={[["seminar", "Seminar"], ["workshop", "Workshop"], ["fdp", "Faculty development"], ["webinar", "Webinar"]]} />
                  <TextField label="Title" name="title" required wide />
                  <TextField label="Date" name="event_date" type="date" />
                  <TextField label="Speaker" name="speaker" />
                </FormGrid>
              </FormGroup>
              <input type="hidden" name="status" value="planned" />
              <FormActions><button className="btn-primary">+ Plan event</button></FormActions>
            </form>
          </AddForm>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Opportunities */}
      <TabPanel id="opportunities" className="space-y-3">
        <Panel title={`Opportunities (${opps.length}) · pipeline ${inr(opps.filter((o) => o.status !== "lost").reduce((a, o) => a + Number(o.value), 0))}`}>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[52rem] text-[13px]">
              <thead><tr>{["Opportunity", "Students", "Value", "Expected", "Owner", "Status"].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>
                {opps.map((o) => (
                  <tr key={o.id}>
                    <td className="px-2 py-1.5"><div className="font-medium">{o.title}</div><div className="text-[11px] text-muted">{o.kind}</div></td>
                    <td className="px-2 py-1.5 tabular-nums">{o.students}</td>
                    <td className="px-2 py-1.5 tabular-nums">{inr(Number(o.value))}</td>
                    <td className="px-2 py-1.5">{v(fmtDate(o.expected_date))}</td>
                    <td className="px-2 py-1.5">{v(o.owner)}</td>
                    <td className="px-2 py-1.5">
                      <form action={saveRowAction.bind(null, "college_opportunities")} className="flex items-center gap-1">
                        {(["college_id", "kind", "title", "expected_date", "owner", "notes"] as const).map((k) => <input key={k} type="hidden" name={k} value={(o[k] as string) ?? ""} />)}
                        <input type="hidden" name="id" value={o.id} /><input type="hidden" name="students" value={o.students} /><input type="hidden" name="value" value={o.value} />
                        <select name="status" defaultValue={o.status} aria-label="Status" className="input w-auto py-1 text-xs">{Object.keys(oppTone).map((s) => <option key={s}>{s}</option>)}</select>
                        <button className="text-[11px] text-navy underline">Save</button>
                        <Badge tone={oppTone[o.status]}>{o.status}</Badge>
                      </form>
                    </td>
                  </tr>
                ))}
                {!opps.length && <tr><td colSpan={6} className="px-2 py-2 text-muted">No opportunities yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <AddForm>
            <form action={saveRowAction.bind(null, "college_opportunities")}>
              {hiddenCollege}
              <FormGroup title="Add an opportunity" first>
                <FormGrid cols={4}>
                  <SelectField label="Kind" name="kind" options={OPPORTUNITY_KINDS} />
                  <TextField label="Opportunity" name="title" required wide />
                  <TextField label="Students" name="students" type="number" min={0} />
                  <TextField label="Value (₹)" name="value" type="number" min={0} />
                  <TextField label="Expected date" name="expected_date" type="date" />
                </FormGrid>
              </FormGroup>
              <input type="hidden" name="status" value="open" /><input type="hidden" name="owner" value={myName} />
              <FormActions><button className="btn-primary">+ Add opportunity</button></FormActions>
            </form>
          </AddForm>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Finance */}
      <TabPanel id="finance" className="space-y-3">
        <Panel title="College finance">
          <FieldTable rows={[["Invoiced", inr(invoiced)], ["Received", inr(received)], ["Outstanding", <b key="o" className={invoiced - received > 0 ? "text-red-600" : ""}>{inr(invoiced - received)}</b>], ["Entries", finance.length]]} />
        </Panel>
        <Panel title={`Invoices & payments (${finance.length})`}>
          <Register head={["Date", "Description", "Type", "Amount", "Due date", "Reference"]} rows={finance.map((e) => [fmtDate(e.paid_on ?? e.due_date ?? e.created_at), e.description, <Badge key="k" tone={e.kind === "payment" ? "green" : "blue"}>{e.kind}</Badge>, inr(Number(e.amount)), fmtDate(e.due_date), e.reference])} empty="No finance entries yet." />
          {admin && (
            <AddForm>
              <form action={saveRowAction.bind(null, "college_finance")}>
                {hiddenCollege}
                <FormGroup title="Add a finance entry" first>
                  <FormGrid cols={4}>
                    <TextField label="Description" name="description" required wide />
                    <SelectField label="Type" name="kind" options={[["invoice", "Invoice"], ["payment", "Payment received"]]} />
                    <TextField label="Amount (₹)" name="amount" type="number" min={1} required />
                    <TextField label="Due date" name="due_date" type="date" />
                    <TextField label="Reference" name="reference" />
                  </FormGrid>
                </FormGroup>
                <FormActions><button className="btn-primary">+ Add entry</button></FormActions>
              </form>
            </AddForm>
          )}
        </Panel>
        <Panel title="Student fees (this college)">
          <FieldTable rows={[["Admissions", students.length], ["Fee collected", inr(students.reduce((a, s) => a + Number(s.paid), 0))], ["Balance", inr(students.reduce((a, s) => a + Number(s.balance), 0))], ["Converted leads", studentLeads.filter((l) => l.stage === "enrolled").length]]} />
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Documents */}
      <TabPanel id="documents" className="space-y-3">
        <Panel title={`College documents (${docs.length})`}>
          <Register head={["Document", "Type", "Added", "By", ""]} rows={docs.map((d) => [<span key="t" className="font-medium">{d.title}</span>, <span key="k" className="capitalize">{d.kind}</span>, fmtDate(d.created_at), d.uploaded_by, <a key="o" href={`/api/college-docs/${d.id}`} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand underline">Open</a>])} empty="No documents yet." />
          <AddForm>
            <form action={uploadCollegeDocAction}>
              <input type="hidden" name="back" value={`/colleges/${x.id}?tab=documents`} />
              {hiddenCollege}
              <FormGroup title="Add a document" first>
                <FormGrid cols={4}>
                  <TextField label="Title" name="title" required />
                  <SelectField label="Type" name="kind" options={[["mou", "MoU"], ["proposal", "Proposal"], ["brochure", "Brochure"], ["invoice", "Invoice"], ["other", "Other"]]} />
                  <div>
                    <label className="label" htmlFor="college-record-doc-file">File</label>
                    <input id="college-record-doc-file" name="file" type="file" className="input py-1" />
                  </div>
                  <TextField label="Link" name="url" type="url" placeholder="…or https:// link" hint="Upload a file or give a link" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">Save document</button></FormActions>
            </form>
          </AddForm>
        </Panel>
        <Panel title="Signed MoU copies">
          <Register head={["MoU no.", "Agreement type", "Copy"]} rows={mous.filter((m) => m.document_path || m.document_url).map((m) => [m.mou_no, m.agreement_type, <a key="c" href={m.document_path ? `/api/mou/${m.id}` : m.document_url!} target="_blank" rel="noreferrer" className="text-xs text-brand underline">Open</a>])} empty="No signed MoU copies yet (upload them in MoU & Agreements)." />
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Follow-ups & History */}
      <TabPanel id="history" className="space-y-3">
        <Panel title="Log a follow-up">
          <p className="mb-2 text-[13px]">
            Stage <Badge tone="blue">{collegeStageLabel(stageOf(x))}</Badge> · Staff <b>{x.assigned_to ?? "Unassigned"}</b>
            {x.next_follow_up && <span className={Date.parse(x.next_follow_up) < now ? " font-medium text-red-600" : " text-orange-700"}> · Next: {istDateTime(x.next_follow_up)} — {x.follow_up_note}</span>}
          </p>
          <form action={collegeFollowUpAction.bind(null, x.id)}>
            <input type="hidden" name="back" value={back} />
            <FormGroup title="Follow-up" first>
              <FormGrid cols={4}>
                <SelectField label="Activity" name="kind" options={COLLEGE_ACTIVITY_KINDS} />
                <SelectField label="Move to stage" name="stage" value="" blank="(no change)" options={COLLEGE_STAGES.map((s) => [s.key, s.label] as const)} />
                <TextField label="Next date *" name="next_date" type="date" min={today} />
                <TextField label="Time" name="next_time" type="time" value="11:00" />
                <TextAreaField label="Remarks" name="remarks" required minLength={5} rows={2} wide />
                <TextField label="Next action *" name="next_action" placeholder="e.g. Send proposal to Dean" wide />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">Save follow-up</button></FormActions>
          </form>
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer text-muted">Move stage directly</summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {COLLEGE_STAGES.filter((s) => s.key !== stageOf(x)).map((s) => (
                <form key={s.key} action={moveCollegeStageAction.bind(null, x.id, s.key)}><input type="hidden" name="back" value={back} /><button className="rounded-[5px] border border-line bg-white px-2 py-1 hover:bg-slate-50">Mark {s.label}</button></form>
              ))}
            </div>
          </details>
          {admin && (
            <form action={allocateCollegesAction} className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <input type="hidden" name="ids" value={x.id} />
              <input type="hidden" name="back" value={back} />
              <select name="to" required aria-label="Allocate to" className="input w-auto py-1"><option value="">Allocate to…</option>{activeStaff.map((s) => <option key={s.id}>{s.full_name}</option>)}</select>
              <button className="btn-navy px-2 py-1">{x.assigned_to ? "Reallocate" : "Allocate"}</button>
            </form>
          )}
        </Panel>
        <Panel title={`Conversation history (${acts.length})`}>
          <Register head={["Activity", "When", "By", "Summary"]} rows={acts.map((a) => [<span key="k" className="capitalize">{a.kind}</span>, istDateTime(a.created_at), a.by_name ?? "System", a.summary])} empty="No activity yet." />
        </Panel>
        <Panel title={`Contact interactions (${talks.length})`}>
          <Register head={["Date", "Contact", "Mode", "Summary", "By"]} rows={talks.map((h) => [fmtDate(h.on_date), tpoName.get(h.tpo_id), <span key="m" className="capitalize">{h.mode}</span>, h.summary, h.by_name])} empty="No interactions logged yet (log them in Contacts)." />
        </Panel>
        <Panel title={`College feedback (${feedback.length})`}>
          <Register head={["Date", "Given by", "Rating", "Comments"]} rows={feedback.map((fb) => [fmtDate(fb.on_date), fb.given_by, <span key="r" className="text-amber-500">{"★".repeat(fb.rating)}<span className="text-slate-300">{"★".repeat(5 - fb.rating)}</span></span>, fb.comments])} empty="No feedback yet." />
          <AddForm>
            <form action={saveRowAction.bind(null, "college_feedback")}>
              {hiddenCollege}
              <FormGroup title="Add feedback" first>
                <FormGrid cols={4}>
                  <TextField label="Given by" name="given_by" placeholder="e.g. TPO / HOD" />
                  <SelectField label="Rating" name="rating" options={[5, 4, 3, 2, 1].map((n) => [String(n), `${n} ★`] as const)} />
                  <TextField label="Comments" name="comments" wide />
                </FormGrid>
              </FormGroup>
              <input type="hidden" name="on_date" value={today} />
              <FormActions><button className="btn-primary">+ Add feedback</button></FormActions>
            </form>
          </AddForm>
        </Panel>
      </TabPanel>
    </RecordTabs>
  );
}
