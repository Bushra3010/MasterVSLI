import Link from "@/components/link";
import type { ReactNode } from "react";
import { FormActions, FormGrid, FormGroup, FormSection, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { Kpi } from "@/components/student360";
import { DataGrid, type GridColumn, type GridRow } from "@/components/data-grid";
import { Badge, Card, Stat } from "@/components/ui";
import { collegeReminders, matchCollege } from "@/lib/colleges";
import { fmtDate, inr, istDate, istDateTime } from "@/lib/format";
import {
  COLLEGE_ACTIVITY_KINDS,
  COLLEGE_STAGES,
  collegeStageLabel,
  OPPORTUNITY_KINDS,
  REFERENCE_TYPES,
  stageLabel,
  SUBMISSION_SOURCES,
  type CampusDrive,
  type College,
  type CollegeActivity,
  type CollegeDocument,
  type CollegeEvent,
  type CollegeFeedback,
  type CollegeFinance,
  type CollegeOpportunity,
  type CollegeReference,
  type CollegeSubmission,
  type Course,
  type Lead,
  type Letter,
  type Mou,
  type Staff,
  type StudentApplication,
  type StudentListItem,
  type TpoContact,
  type TpoInteraction,
} from "@/lib/types";
import { deleteRowAction, saveRowAction } from "../crm-actions";
import { addCollegeLeadAction, allocateCollegesAction, collegeFollowUpAction, moveCollegeStageAction, rejectSubmissionAction, uploadCollegeDocAction, verifySubmissionAction } from "./actions";

export interface CCtx {
  sp: Record<string, string | string[] | undefined>;
  admin: boolean;
  me: string;
  now: number;
  today: string;
  colleges: College[];
  tpos: TpoContact[];
  mous: Mou[];
  drives: CampusDrive[];
  students: StudentListItem[];
  leads: Lead[];
  acts: CollegeActivity[];
  interactions: TpoInteraction[];
  subs: CollegeSubmission[];
  refs: CollegeReference[];
  opps: CollegeOpportunity[];
  events: CollegeEvent[];
  feedback: CollegeFeedback[];
  finance: CollegeFinance[];
  docs: CollegeDocument[];
  staff: Staff[];
  courses: Course[];
  letters: Letter[];
  applications: StudentApplication[];
}

const stageOf = (c: College) => c.stage ?? (c.status === "partner" ? "mou_signed" : "new");
const isAlumni = (s: StudentListItem, today: string) => s.status === "completed" || s.status === "expired" || Boolean(s.validity_end && s.validity_end < today);
const isPlaced = (s: StudentListItem, apps: StudentApplication[]) => s.extra?.placement?.status === "Placed" || apps.some((a) => a.student_id === s.id && a.status === "placed");
/** A college's own record page (tabs: overview, basic, contacts, mou, students, placements, events, opportunities, finance, documents, history). */
const cLink = (id: string, tab?: string) => `/colleges/${id}${tab ? `?tab=${tab}` : ""}`;
const sel = (c: CCtx, name = "college_id", required = true) => (
  <SelectField label="College" name={name} required={required} value={typeof c.sp.id === "string" ? c.sp.id : ""} blank="College…" options={c.colleges.map((x) => [x.id, x.name] as const)} />
);
const staffFilter = (c: CCtx) => (typeof c.sp.staff === "string" ? c.sp.staff : "");

const nameOf = (c: CCtx, id?: string | null) => c.colleges.find((k) => k.id === id)?.name ?? "";
const kpiRow = "mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6";
const dash = <span className="text-slate-300">—</span>;
const or = (v: ReactNode) => (v === null || v === undefined || v === "" ? dash : v);

function CollegeName({ c, id }: { c: CCtx; id: string }) {
  const x = c.colleges.find((k) => k.id === id);
  return x ? <Link href={cLink(id)} className="font-medium text-navy hover:text-brand">{x.name}</Link> : <span className="text-muted">—</span>;
}

// ------------------------------------------------------- shared register look ----
/** The ERP 360 register: section heading, then "+ Add", search, export and the record table (DataGrid). */
export function Register({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return <Card title={title} className={className} bodyClass="p-3 space-y-3">{children}</Card>;
}
/** "+ Add" on the grid toolbar: jumps to the section's add form. */
export function AddButton({ href = "#add", label = "+ Add" }: { href?: string; label?: string }) {
  return <Link href={href} className="rounded-[5px] bg-brand px-2.5 py-1 text-[12px] font-medium text-white hover:opacity-90">{label}</Link>;
}
/** "Open / Edit" in the Actions column. */
export function OpenEdit({ href }: { href: string }) {
  return <Link href={href} className="rounded-[5px] border border-[#c6d5e2] bg-white px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-navy hover:bg-[#eef5fc]">Open / Edit</Link>;
}
export const ACTIONS_COL: GridColumn = { key: "act", label: "Actions" };
/** Actions cell: buttons in one wrapping row. */
export function Actions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-1.5">{children}</div>;
}

// ---------------------------------------------------------------- pipeline ----
/** Stage-wise board: one lane per stage, each college as "College · Staff · Target N". */
function Pipeline({ c }: { c: CCtx }) {
  const who = staffFilter(c);
  const list = c.colleges.filter((x) => !who || x.assigned_to === who);
  return (
    <>
      <form className="mb-2 flex items-center gap-2 text-xs">
        <input type="hidden" name="tab" value={typeof c.sp.tab === "string" ? c.sp.tab : "dashboard"} />
        <select name="staff" defaultValue={who} aria-label="Staff" className="input w-auto py-1"><option value="">All Staff</option>{c.staff.filter((s) => s.active !== false).map((s) => <option key={s.id}>{s.full_name}</option>)}</select>
        <button className="btn-ghost py-1">Show</button>
        <span className="text-muted">{list.length} colleges</span>
      </form>
      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[1100px] grid-cols-6 gap-2">
          {COLLEGE_STAGES.map((s) => {
            const col = list.filter((x) => stageOf(x) === s.key);
            return (
              <div key={s.key} className={`rounded-[5px] border border-t-4 border-line bg-slate-100/70 ${s.bar}`}>
                <div className="flex justify-between px-2 py-1.5 text-[12px] font-semibold text-navy"><span>{s.label}</span><span>{col.length}</span></div>
                <div className="max-h-72 space-y-1.5 overflow-y-auto px-1.5 pb-1.5">
                  {col.map((x) => (
                    <Link key={x.id} href={cLink(x.id)} className="block rounded-[5px] border border-line bg-white p-2 text-[11px] leading-snug hover:border-brand">
                      <span className="text-[12.5px] font-semibold text-navy">{x.name}</span>
                      {" · "}<span className="text-muted">{x.assigned_to ?? <span className="text-amber-700">Unassigned</span>}</span>
                      {" · "}<span>Target {x.target_students ?? 0}</span>
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
          <Link href="/colleges?tab=incoming" className="rounded-[5px] border border-line bg-white p-2 text-[12px] hover:border-brand">
            <div className="font-semibold text-muted">New Data Verification</div>
            <div className="mt-1 text-2xl font-semibold text-navy">{c.subs.filter((x) => x.status === "pending").length}</div>
            <div className="text-muted">Review incoming data</div>
          </Link>
        </div>
      </div>
    </>
  );
}

function PipelineCard({ c }: { c: CCtx }) {
  return (
    <Card title="Complete College Pipeline" actions={<AddButton href="/colleges?tab=colleges#add" label="+ College" />} bodyClass="p-2">
      <Pipeline c={c} />
    </Card>
  );
}

// ---------------------------------------------------------------- 360 panel ----
/** Stage, allocation, follow-up and conversation history for one college (shown in the Colleges tab). */
export function College360({ c, x }: { c: CCtx; x: College }) {
  const acts = c.acts.filter((a) => a.college_id === x.id);
  const back = `/colleges?tab=colleges&id=${x.id}`;
  return (
    <Card title="College 360°" bodyClass="p-3 space-y-3 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="blue">{collegeStageLabel(stageOf(x))}</Badge>
        <span>Staff: <b>{x.assigned_to ?? "Unassigned"}</b></span>
        <span>Strength {x.student_strength ?? 0} · Target {x.target_students ?? 0} · Enrolled {c.students.filter((s) => s.college_id === x.id).length}</span>
        {x.next_follow_up && <span className={Date.parse(x.next_follow_up) < c.now ? "font-medium text-red-600" : "text-orange-700"}>Next: {istDateTime(x.next_follow_up)} — {x.follow_up_note}</span>}
      </div>
      <form action={collegeFollowUpAction.bind(null, x.id)} className="border-t border-[#dce4ed] pt-3">
        <input type="hidden" name="back" value={back} />
        <FormGroup title="Log a Follow-up" first>
          <FormGrid cols={4}>
            <SelectField label="Activity" name="kind" options={COLLEGE_ACTIVITY_KINDS} />
            <SelectField label="Move to stage" name="stage" value="" blank="(no change)" options={COLLEGE_STAGES.map((s) => [s.key, s.label] as const)} />
            <TextField label="Next date *" name="next_date" type="date" min={c.today} />
            <TextField label="Time" name="next_time" type="time" value="11:00" />
            <TextAreaField label="Remarks" name="remarks" required minLength={5} rows={2} wide />
            <TextField label="Next action *" name="next_action" placeholder="e.g. Send proposal to Dean" wide />
          </FormGrid>
        </FormGroup>
        <FormActions><button className="btn-primary">Save follow-up</button></FormActions>
      </form>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted">Move stage directly</summary>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {COLLEGE_STAGES.filter((s) => s.key !== stageOf(x)).map((s) => (
            <form key={s.key} action={moveCollegeStageAction.bind(null, x.id, s.key)}><input type="hidden" name="back" value={back} /><button className="rounded-[5px] border border-line bg-white px-2 py-1 hover:bg-slate-50">Mark {s.label}</button></form>
          ))}
        </div>
      </details>
      {c.admin && (
        <form action={allocateCollegesAction} className="flex flex-wrap items-center gap-2 text-xs">
          <input type="hidden" name="ids" value={x.id} />
          <input type="hidden" name="back" value={back} />
          <select name="to" required aria-label="Allocate to" className="input w-auto py-1"><option value="">Allocate to…</option>{c.staff.filter((s) => s.active !== false).map((s) => <option key={s.id}>{s.full_name}</option>)}</select>
          <button className="btn-navy px-2 py-1">{x.assigned_to ? "Reallocate" : "Allocate"}</button>
        </form>
      )}
      <FormGroup title={`Conversation History (${acts.length})`}>
        <div>
          <DataGrid
            fileName="college-conversations"
            empty="No activity yet."
            columns={[{ key: "kind", label: "Activity" }, { key: "when", label: "When · by" }, { key: "summary", label: "Summary" }]}
            rows={acts.map((a) => ({
              key: a.id,
              values: [a.kind, `${istDateTime(a.created_at)} · ${a.by_name ?? "System"}`, a.summary],
              cells: [
                <span key="k" className="text-xs font-medium capitalize">{a.kind}</span>,
                <span key="w" className="whitespace-nowrap text-xs text-muted">{istDateTime(a.created_at)} · {a.by_name ?? "System"}</span>,
                <span key="s" className="text-xs">{a.summary}</span>,
              ],
            }))}
          />
        </div>
      </FormGroup>
    </Card>
  );
}

// ---------------------------------------------------------------- views ----
function dashboard(c: CCtx) {
  const enrolled = c.students.filter((s) => s.college_id);
  const alumni = enrolled.filter((s) => isAlumni(s, c.today));
  const reminders = collegeReminders(c.colleges, c.tpos, c.mous, c.events, c.today, c.now);
  const k: [string, ReactNode, string, ("red" | "amber" | "green")?][] = [
    ["Total Colleges", c.colleges.length, "colleges"],
    ["Student Strength", c.colleges.reduce((a, x) => a + (x.student_strength ?? 0), 0).toLocaleString("en-IN"), "targets"],
    ["Target Students", c.colleges.reduce((a, x) => a + (x.target_students ?? 0), 0).toLocaleString("en-IN"), "targets"],
    ["Active Students", enrolled.length - alumni.length, "students&show=active", "green"],
    ["Alumni", alumni.length, "students&show=alumni"],
    ["Placed Alumni", alumni.filter((s) => isPlaced(s, c.applications)).length, "students&show=placed", "green"],
    ["Contacts", c.tpos.length, "contacts"],
    ["Missing Numbers", c.tpos.filter((t) => !t.phone).length, "contacts", "red"],
    ["Incoming Leads", c.subs.filter((x) => x.status === "pending").length, "incoming", "amber"],
    ["MoUs", c.mous.filter((m) => m.status === "active").length, "mou"],
    ["Seminars", c.events.length, "seminars"],
    ["Reminders", reminders.length, "reminders", reminders.length ? "red" : undefined],
  ];
  return (
    <div className="space-y-5">
      <Card title="College Overview" bodyClass="p-3">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">{k.map(([l, v, tab, tone]) => <Link key={l} href={`/colleges?tab=${tab}`}><Kpi label={l} value={v} tone={tone} /></Link>)}</div>
      </Card>
      <PipelineCard c={c} />
    </div>
  );
}

function pipeline(c: CCtx) {
  return <PipelineCard c={c} />;
}

function students(c: CCtx) {
  const f = typeof c.sp.show === "string" ? c.sp.show : "all";
  const rows = c.students.filter((s) => s.college_id).filter((s) => {
    const alum = isAlumni(s, c.today);
    if (f === "active") return !alum;
    if (f === "alumni") return alum;
    if (f === "placed") return alum && isPlaced(s, c.applications);
    if (f === "not_placed") return alum && !isPlaced(s, c.applications);
    return true;
  });
  const all = c.students.filter((s) => s.college_id);
  const alumni = all.filter((s) => isAlumni(s, c.today));
  return (
    <>
    <div className={kpiRow}>
      <Stat label="College students" value={all.length} />
      <Stat label="Active students" value={all.length - alumni.length} tone="green" />
      <Stat label="Alumni" value={alumni.length} tone="blue" />
      <Stat label="Placed alumni" value={alumni.filter((s) => isPlaced(s, c.applications)).length} tone="green" />
      <Stat label="Non-placed alumni" value={alumni.filter((s) => !isPlaced(s, c.applications)).length} tone="amber" />
      <Stat label="Colleges with students" value={new Set(all.map((s) => s.college_id)).size} />
    </div>
    <Register title="Students & Alumni">
      <nav className="flex flex-wrap gap-1.5 text-xs">
        {[["all", "All"], ["active", "Active Students"], ["alumni", "All Alumni"], ["placed", "Placed Alumni"], ["not_placed", "Non-Placed Alumni"]].map(([k, l]) => <Link key={k} href={`/colleges?tab=students&show=${k}`} className={`rounded-full border px-2.5 py-1 ${k === f ? "border-navy bg-navy text-white" : "border-line"}`}>{l}</Link>)}
      </nav>
      <DataGrid
        fileName="college-students"
        minWidth="min-w-[60rem]"
        empty="No students in this view."
        toolbar={<AddButton href="/students/new" />}
        columns={[
          { key: "c", label: "College" }, { key: "s", label: "Name" }, { key: "id", label: "Student ID" }, { key: "usn", label: "USN / Roll No." },
          { key: "d", label: "Department" }, { key: "m", label: "Mobile" },
          { key: "e", label: "Email", hidden: true }, { key: "co", label: "Course", hidden: true }, { key: "t", label: "Type", hidden: true }, { key: "p", label: "Current Company", hidden: true },
          ACTIONS_COL,
        ]}
        rows={rows.map((s) => {
          const alum = isAlumni(s, c.today);
          const placed = isPlaced(s, c.applications);
          const ci = s.extra?.college_info;
          const company = placed ? s.extra?.placement?.company ?? "Placed" : "";
          return {
            key: s.id,
            values: [nameOf(c, s.college_id), s.full_name, s.enrollment_no, ci?.roll_no, ci?.department, s.phone, s.email, s.course_name, alum ? "Alumni" : "Active student", company, ""],
            cells: [
              <CollegeName key="c" c={c} id={s.college_id!} />,
              <Link key="s" href={`/students/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>,
              <span key="id" className="font-mono text-[11px]">{s.enrollment_no}</span>,
              <span key="u" className="font-mono text-[11px]">{or(ci?.roll_no)}</span>,
              <span key="d" className="text-xs">{or(ci?.department)}</span>,
              <span key="m" className="text-xs whitespace-nowrap">{or(s.phone)}</span>,
              <span key="e" className="text-xs">{or(s.email)}</span>,
              <span key="co" className="text-xs">{or(s.course_name)}</span>,
              alum ? <Badge key="t" tone="slate">Alumni</Badge> : <Badge key="t" tone="green">Active student</Badge>,
              <span key="p" className="text-xs">{placed ? <Badge tone="green">{company}</Badge> : dash}</span>,
              <Actions key="a">
                <OpenEdit href={`/students/${s.id}`} />
                <Link href={`/colleges?tab=references&id=${s.college_id}&student=${s.id}#add`} className="rounded-[5px] border border-emerald-300 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50">Reference</Link>
              </Actions>,
            ],
          };
        })}
      />
    </Register>
    </>
  );
}

function references(c: CCtx) {
  const f = typeof c.sp.show === "string" ? c.sp.show : "all";
  const q = typeof c.sp.q === "string" ? c.sp.q.toLowerCase() : "";
  const rows = c.refs.filter((r) => (f === "all" || r.person_type === f) && (!q || [r.person_name, r.department, r.reference_to, c.colleges.find((x) => x.id === r.college_id)?.name].some((v) => v?.toLowerCase().includes(q))));
  const sid = typeof c.sp.student === "string" ? c.sp.student : "";
  return (
    <>
    <div className={kpiRow}>
      <Stat label="Reference network" value={c.refs.length} />
      {REFERENCE_TYPES.slice(0, 4).map(([k, l]) => <Stat key={k} label={l} value={c.refs.filter((r) => r.person_type === k).length} tone="blue" />)}
      <Stat label="Colleges covered" value={new Set(c.refs.map((r) => r.college_id)).size} tone="green" />
    </div>
    <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <Register title="References">
        <nav className="flex flex-wrap items-center gap-1.5 text-xs">
          {[["all", "All"], ...REFERENCE_TYPES].map(([k, l]) => <Link key={k} href={`/colleges?tab=references&show=${k}`} className={`rounded-full border px-2.5 py-1 ${k === f ? "border-navy bg-navy text-white" : "border-line"}`}>{l}</Link>)}
          <form className="ml-auto"><input type="hidden" name="tab" value="references" /><input name="q" defaultValue={q} placeholder="Search student, college, department" aria-label="Search references" className="input py-1 text-xs" /></form>
        </nav>
        <DataGrid
          fileName="college-references"
          empty="No references."
          toolbar={<AddButton />}
          columns={[
            { key: "c", label: "College" }, { key: "sid", label: "Student ID" }, { key: "p", label: "Reference Person" }, { key: "t", label: "Reference Type" },
            { key: "ph", label: "Contact Number" }, { key: "r", label: "Reference To" }, { key: "d", label: "Dept · batch", hidden: true }, ACTIONS_COL,
          ]}
          rows={rows.map((r) => {
            const type = REFERENCE_TYPES.find(([k]) => k === r.person_type)?.[1];
            const dept = [r.department, r.batch].filter(Boolean).join(" · ");
            const st = r.student_id ? c.students.find((s) => s.id === r.student_id) : undefined;
            return {
              key: r.id,
              values: [nameOf(c, r.college_id), st?.enrollment_no, r.person_name, type, r.phone, r.reference_to, dept, ""],
              cells: [
                <CollegeName key="c" c={c} id={r.college_id} />,
                <span key="sid" className="font-mono text-[11px]">{st ? <Link href={`/students/${st.id}`} className="text-navy hover:text-brand">{st.enrollment_no}</Link> : dash}</span>,
                <span key="p" className="font-medium">{r.person_name}</span>,
                <Badge key="t" tone={r.person_type === "placed_alumni" ? "green" : r.person_type === "active_student" ? "blue" : "slate"}>{type}</Badge>,
                <span key="ph" className="text-xs whitespace-nowrap">{or(r.phone)}</span>,
                <span key="r" className="text-xs text-emerald-700">{or(r.reference_to)}</span>,
                <span key="d" className="text-xs">{or(dept)}</span>,
                <Actions key="x">
                  <OpenEdit href={cLink(r.college_id)} />
                  <form action={deleteRowAction.bind(null, "college_references", r.id)}><button className="text-[11px] text-muted hover:text-red-600">Remove</button></form>
                </Actions>,
              ],
            };
          })}
        />
      </Register>
      <FormSection title="Add a reference" className="self-start">
        <form id="add" action={saveRowAction.bind(null, "college_references")}>
          <FormGroup title="Reference person" first>
            <FormGrid cols={2}>
              {sel(c)}
              <SelectField label="Student (optional)" name="student_id" value={sid} blank="Not a registered student" options={c.students.map((s) => [s.id, `${s.full_name} · ${s.enrollment_no}`] as const)} />
              <TextField label="Reference Person" name="person_name" required wide value={c.students.find((s) => s.id === sid)?.full_name} />
              <SelectField label="Reference Type" name="person_type" options={REFERENCE_TYPES} />
              <SelectField label="Reference to" name="reference_to" options={["TPO", "HOD", "Principal", "Faculty", "Classmates"]} />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Academic & contact details">
            <FormGrid cols={2}>
              <TextField label="Department" name="department" placeholder="e.g. ECE" />
              <TextField label="Batch" name="batch" />
              <TextField label="Contact Number" name="phone" />
              <TextField label="Remarks" name="notes" />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">Add reference</button></FormActions>
        </form>
      </FormSection>
    </div>
    </>
  );
}

function incoming(c: CCtx) {
  const pending = c.subs.filter((s) => s.status === "pending");
  const rows = [...pending, ...c.subs.filter((s) => s.status !== "pending")];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3"><Kpi label="Received" value={c.subs.length} /><Kpi label="Pending" value={pending.length} tone={pending.length ? "amber" : undefined} /><Kpi label="Verified" value={c.subs.filter((s) => s.status === "verified").length} tone="green" /></div>
      <Register title="Incoming Leads">
        <p className="text-xs text-muted">Colleges sent in by the public registration form, students, alumni and staff. Verify &amp; Merge adds them to the college master. <Link href="/college-register" target="_blank" className="text-brand underline">Public registration link ↗</Link></p>
        <DataGrid
          fileName="college-incoming-leads"
          minWidth="min-w-[64rem]"
          empty="No incoming college data yet."
          toolbar={<AddButton href="/college-register" />}
          columns={[
            { key: "c", label: "College" }, { key: "ci", label: "City" }, { key: "n", label: "Contact Name" }, { key: "d", label: "Designation" },
            { key: "m", label: "Mobile" }, { key: "e", label: "Email" }, { key: "s", label: "Source", hidden: true }, { key: "st", label: "Status", hidden: true }, ACTIONS_COL,
          ]}
          rows={rows.map((s) => {
            const m = s.status === "pending" ? matchCollege(c.colleges, s.college_name, s.city) : null;
            const src = `${SUBMISSION_SOURCES[s.source] ?? s.source}${s.submitted_by ? ` — ${s.submitted_by}` : ""}`;
            return {
              key: s.id,
              values: [s.college_id ? nameOf(c, s.college_id) : s.college_name, s.city, s.contact_name, s.designation, s.phone, s.email, src, s.status, ""],
              cells: [
                <span key="c">
                  {s.college_id ? <CollegeName c={c} id={s.college_id} /> : <span className="font-medium text-navy">{s.college_name}</span>}
                  <div className="text-[11px] text-muted">{src} · {fmtDate(s.created_at)}</div>
                </span>,
                <span key="ci" className="text-xs">{or([s.city, s.state].filter(Boolean).join(", "))}</span>,
                <span key="n" className="text-xs">{or(s.contact_name)}</span>,
                <span key="d" className="text-xs">{or([s.designation, s.department].filter(Boolean).join(" – "))}</span>,
                <span key="m" className="text-xs whitespace-nowrap">{or(s.phone)}</span>,
                <span key="e" className="text-xs">{or(s.email)}</span>,
                <span key="s" className="text-xs">{src}</span>,
                <span key="st" className="text-xs capitalize">{s.status}</span>,
                s.status === "pending" ? (
                  <div key="a" className="space-y-1">
                    <div className="flex items-center gap-1"><Badge tone="amber">Pending</Badge><span className="text-[11px] text-muted">{m ? <>Existing college found: <b>{m.name}</b> — merge contact</> : "New college — create master record"}</span></div>
                    <form action={verifySubmissionAction.bind(null, s.id)} className="flex items-center gap-1">
                      <select name="college_id" defaultValue={m?.id ?? "__new"} aria-label="Merge into" className="input w-auto py-1 text-xs"><option value="__new">Create new college</option>{c.colleges.map((x) => <option key={x.id} value={x.id}>Merge into {x.name}</option>)}</select>
                      <button className="btn bg-navy px-2.5 py-1 text-xs text-white">Verify &amp; Merge</button>
                    </form>
                    <form action={rejectSubmissionAction.bind(null, s.id)} className="flex items-center gap-1"><input name="note" placeholder="Reason" aria-label="Reject reason" className="input w-32 py-1 text-xs" /><button className="btn-ghost py-1 text-xs">Reject</button></form>
                  </div>
                ) : (
                  <Actions key="a">
                    <Badge tone={s.status === "verified" ? "green" : "red"}>{s.status}</Badge>
                    {s.college_id && <OpenEdit href={cLink(s.college_id)} />}
                    <span className="text-[11px] text-muted">{[s.decided_by, s.note].filter(Boolean).join(" · ")}</span>
                  </Actions>
                ),
              ],
            };
          })}
        />
      </Register>
    </div>
  );
}

function targets(c: CCtx) {
  const strength = c.colleges.reduce((a, x) => a + (x.student_strength ?? 0), 0);
  const target = c.colleges.reduce((a, x) => a + (x.target_students ?? 0), 0);
  const enrolled = c.students.filter((s) => s.college_id).length;
  return (
    <>
    <div className={kpiRow}>
      <Stat label="Colleges" value={c.colleges.length} />
      <Stat label="Student strength" value={strength.toLocaleString("en-IN")} tone="blue" />
      <Stat label="Target students" value={target.toLocaleString("en-IN")} tone="amber" />
      <Stat label="Enrolled" value={enrolled} tone="green" />
      <Stat label="Achieved" value={`${target ? Math.round((enrolled / target) * 1000) / 10 : 0}%`} tone="green" />
      <Stat label="No target set" value={c.colleges.filter((x) => !x.target_students).length} tone="red" />
    </div>
    <Register title="Student Strength">
      <DataGrid
        fileName="college-student-strength"
        minWidth="min-w-[60rem]"
        toolbar={<AddButton href="/colleges?tab=colleges#add" />}
        columns={[
          { key: "c", label: "College" }, { key: "d", label: "Departments" }, { key: "st", label: "Total Strength", align: "right" }, { key: "t", label: "Target Students", align: "right" },
          { key: "a", label: "Enrolled", align: "right" }, { key: "ac", label: "Achieved", align: "right" },
          { key: "s", label: "Assigned Staff", hidden: true }, { key: "al", label: "Alumni", align: "right", hidden: true }, ACTIONS_COL,
        ]}
        rows={c.colleges.map((x) => {
          const st = c.students.filter((s) => s.college_id === x.id);
          const achieved = x.target_students ? Math.round((st.length / x.target_students) * 1000) / 10 : 0;
          const alum = st.filter((s) => isAlumni(s, c.today)).length;
          return {
            key: x.id,
            values: [`${x.name} ${x.city ?? ""}`, x.departments, x.student_strength ?? 0, x.target_students ?? 0, st.length, `${achieved}%`, x.assigned_to, alum, ""],
            cells: [
              <span key="c"><CollegeName c={c} id={x.id} /><div className="text-[11px] text-muted">{x.city}</div></span>,
              <span key="d" className="text-xs">{or(x.departments)}</span>,
              <span key="st" className="tabular-nums">{(x.student_strength ?? 0).toLocaleString("en-IN")}</span>,
              <span key="t" className="tabular-nums">{(x.target_students ?? 0).toLocaleString("en-IN")}</span>,
              st.length, `${achieved}%`,
              <span key="s" className="text-xs">{or(x.assigned_to)}</span>,
              alum,
              <Actions key="u">
                <OpenEdit href={cLink(x.id, "basic")} />
                <form action={saveRowAction.bind(null, "colleges")} className="flex items-center gap-1">
                  <input type="hidden" name="id" value={x.id} />
                  <input type="hidden" name="name" value={x.name} />
                  {(["code", "city", "state", "affiliation", "college_type", "since", "status", "departments", "website"] as const).map((k) => <input key={k} type="hidden" name={k} value={(x[k] as string) ?? ""} />)}
                  <input name="student_strength" type="number" min={0} defaultValue={x.student_strength ?? 0} aria-label="Strength" className="input w-20 py-1 text-xs" />
                  <input name="target_students" type="number" min={0} defaultValue={x.target_students ?? 0} aria-label="Target" className="input w-20 py-1 text-xs" />
                  <button className="btn-navy px-2 py-1 text-xs">Save</button>
                </form>
              </Actions>,
            ],
          };
        })}
      />
    </Register>
    </>
  );
}

function activities(c: CCtx) {
  const kind = (k: string) => COLLEGE_ACTIVITY_KINDS.find(([x]) => x === k)?.[1] ?? k;
  const tpo = new Map(c.tpos.map((t) => [t.id, t]));
  const rows: (GridRow & { at: string })[] = [
    ...c.acts.map((a) => {
      const x = c.colleges.find((k) => k.id === a.college_id);
      return {
        key: `a-${a.id}`, at: a.created_at,
        values: [x?.name, "", x?.assigned_to, istDate(a.created_at), kind(a.kind), a.outcome, `${a.summary} ${a.by_name ?? ""}`, ""],
        cells: [
          <CollegeName key="c" c={c} id={a.college_id} />, dash,
          <span key="s" className="text-xs">{or(x?.assigned_to)}</span>,
          <span key="d" className="text-xs whitespace-nowrap">{istDateTime(a.created_at)}</span>,
          <span key="m" className="text-xs capitalize">{kind(a.kind)}</span>,
          <span key="o" className="text-xs">{or(a.outcome)}</span>,
          <span key="di" className="text-xs">{a.summary}{a.by_name && <span className="text-muted"> — {a.by_name}</span>}</span>,
          <OpenEdit key="x" href={cLink(a.college_id, "history")} />,
        ],
      };
    }),
    ...c.interactions.flatMap((i) => {
      const t = tpo.get(i.tpo_id);
      if (!t) return [];
      const x = c.colleges.find((k) => k.id === t.college_id);
      return [{
        key: `i-${i.id}`, at: i.on_date,
        values: [x?.name, t.name, x?.assigned_to, i.on_date, kind(i.mode), "", `${i.summary} ${i.by_name ?? ""}`, ""],
        cells: [
          <CollegeName key="c" c={c} id={t.college_id} />,
          <span key="p" className="text-xs">{t.name}{t.designation && <span className="text-muted"> · {t.designation}</span>}</span>,
          <span key="s" className="text-xs">{or(x?.assigned_to)}</span>,
          <span key="d" className="text-xs whitespace-nowrap">{fmtDate(i.on_date)}</span>,
          <span key="m" className="text-xs capitalize">{kind(i.mode)}</span>,
          dash,
          <span key="di" className="text-xs">{i.summary}{i.by_name && <span className="text-muted"> — {i.by_name}</span>}</span>,
          <OpenEdit key="x" href={cLink(t.college_id, "contacts")} />,
        ],
      }];
    }),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Register title="Activities">
      <p className="text-xs text-muted">Every follow-up logged on a college and every interaction logged with a contact. Log new ones from the college&apos;s record (Follow-ups &amp; History) or from Contacts.</p>
      <DataGrid
        fileName="college-activities"
        minWidth="min-w-[64rem]"
        empty="No activities logged yet."
        columns={[
          { key: "c", label: "College" }, { key: "p", label: "Contact Person" }, { key: "s", label: "Assigned Staff" }, { key: "d", label: "Activity Date" },
          { key: "m", label: "Mode" }, { key: "o", label: "Outcome" }, { key: "di", label: "Discussion" }, ACTIONS_COL,
        ]}
        rows={rows.map(({ key, values, cells }) => ({ key, values, cells }))}
      />
    </Register>
  );
}

function opportunities(c: CCtx) {
  const tone = { open: "blue", proposed: "amber", won: "green", lost: "red" } as const;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Open" value={c.opps.filter((o) => o.status === "open" || o.status === "proposed").length} />
        <Kpi label="Won" value={c.opps.filter((o) => o.status === "won").length} tone="green" />
        <Kpi label="Students covered" value={c.opps.filter((o) => o.status !== "lost").reduce((a, o) => a + o.students, 0)} />
        <Kpi label="Pipeline value" value={inr(c.opps.filter((o) => o.status !== "lost").reduce((a, o) => a + Number(o.value), 0))} />
      </div>
      <Register title="Opportunities">
        <DataGrid
          fileName="college-opportunities"
          minWidth="min-w-[60rem]"
          empty="No opportunities yet."
          toolbar={<AddButton />}
          columns={[
            { key: "c", label: "College" }, { key: "k", label: "Program" }, { key: "o", label: "Opportunity" }, { key: "s", label: "Target Students", align: "right" },
            { key: "v", label: "Expected Revenue", align: "right" }, { key: "w", label: "Assigned Staff" },
            { key: "e", label: "Closing Date", hidden: true }, { key: "st", label: "Status", hidden: true }, ACTIONS_COL,
          ]}
          footer={<>Pipeline {inr(c.opps.filter((o) => o.status !== "lost").reduce((a, o) => a + Number(o.value), 0))}</>}
          rows={c.opps.map((o) => ({
            key: o.id,
            values: [nameOf(c, o.college_id), o.kind, o.title, o.students, Number(o.value), o.owner, o.expected_date, o.status, ""],
            cells: [
              <CollegeName key="c" c={c} id={o.college_id} />,
              <span key="k" className="text-xs">{o.kind}</span>,
              <span key="o" className="font-medium">{o.title}</span>,
              o.students,
              inr(Number(o.value)),
              <span key="w" className="text-xs">{or(o.owner)}</span>,
              <span key="e" className="text-xs">{fmtDate(o.expected_date)}</span>,
              <Badge key="st" tone={tone[o.status]}>{o.status}</Badge>,
              <div key="a" className="space-y-1">
                <Actions><OpenEdit href={cLink(o.college_id, "opportunities")} /><Badge tone={tone[o.status]}>{o.status}</Badge>{o.expected_date && <span className="text-[11px] text-muted">closes {fmtDate(o.expected_date)}</span>}</Actions>
                <form action={saveRowAction.bind(null, "college_opportunities")} className="flex items-center gap-1">
                  {(["college_id", "kind", "title", "expected_date", "owner", "notes"] as const).map((k) => <input key={k} type="hidden" name={k} value={(o[k] as string) ?? ""} />)}
                  <input type="hidden" name="id" value={o.id} /><input type="hidden" name="students" value={o.students} /><input type="hidden" name="value" value={o.value} />
                  <select name="status" defaultValue={o.status} aria-label="Status" className="input w-auto py-1 text-xs">{Object.keys(tone).map((s) => <option key={s}>{s}</option>)}</select>
                  <button className="text-[11px] text-navy underline">Save</button>
                </form>
              </div>,
            ],
          }))}
        />
        <form id="add" action={saveRowAction.bind(null, "college_opportunities")} className="border-t border-line pt-4">
          <FormGroup title="Add an opportunity" first>
            <FormGrid cols={4}>
              {sel(c)}
              <SelectField label="Program" name="kind" options={OPPORTUNITY_KINDS} />
              <TextField label="Opportunity" name="title" required wide />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Size & timing">
            <FormGrid cols={4}>
              <TextField label="Target Students" name="students" type="number" min={0} />
              <TextField label="Expected Revenue (₹)" name="value" type="number" min={0} />
              <TextField label="Closing Date" name="expected_date" type="date" />
              <TextField label="Remarks" name="notes" />
            </FormGrid>
          </FormGroup>
          <input type="hidden" name="status" value="open" /><input type="hidden" name="owner" value={c.me} />
          <FormActions><button className="btn-primary">+ Add opportunity</button></FormActions>
        </form>
      </Register>
    </div>
  );
}

function seminars(c: CCtx) {
  return (
    <>
    <div className={kpiRow}>
      <Stat label="Events" value={c.events.length} />
      <Stat label="Planned" value={c.events.filter((e) => e.status === "planned").length} tone="amber" />
      <Stat label="Done" value={c.events.filter((e) => e.status === "done").length} tone="green" />
      <Stat label="Cancelled" value={c.events.filter((e) => e.status === "cancelled").length} tone="red" />
      <Stat label="Attendees" value={c.events.reduce((a, e) => a + e.attendees, 0)} tone="blue" />
      <Stat label="Leads generated" value={c.events.reduce((a, e) => a + e.leads_generated, 0)} tone="green" />
    </div>
    <Register title="Seminars">
      <DataGrid
        fileName="college-seminars"
        minWidth="min-w-[64rem]"
        empty="No events yet."
        toolbar={<AddButton />}
        columns={[
          { key: "c", label: "College" }, { key: "e", label: "Event Name" }, { key: "d", label: "Event Date" }, { key: "s", label: "Speaker" },
          { key: "a", label: "Attended", align: "right" }, { key: "l", label: "Leads Generated", align: "right" },
          { key: "k", label: "Event Type", hidden: true }, { key: "st", label: "Status", hidden: true }, ACTIONS_COL,
        ]}
        rows={c.events.map((e) => ({
          key: e.id,
          values: [nameOf(c, e.college_id), e.title, e.event_date, e.speaker, e.attendees, e.leads_generated, e.kind, e.status, ""],
          cells: [
            <CollegeName key="c" c={c} id={e.college_id} />,
            <span key="e"><div className="font-medium">{e.title}</div><div className="text-[11px] capitalize text-muted">{e.kind}</div></span>,
            <span key="d" className="whitespace-nowrap">{fmtDate(e.event_date)}</span>,
            <span key="s" className="text-xs">{or(e.speaker)}</span>,
            e.attendees,
            e.leads_generated,
            <span key="k" className="text-xs capitalize">{e.kind}</span>,
            <span key="st" className="text-xs capitalize">{e.status}</span>,
            <div key="a" className="space-y-1">
              <OpenEdit href={cLink(e.college_id, "events")} />
              <form action={saveRowAction.bind(null, "college_events")} className="flex flex-wrap items-center gap-1">
                {(["college_id", "kind", "title", "event_date", "speaker", "notes"] as const).map((k) => <input key={k} type="hidden" name={k} value={(e[k] as string) ?? ""} />)}
                <input type="hidden" name="id" value={e.id} />
                <input name="attendees" type="number" min={0} defaultValue={e.attendees} aria-label="Attendees" className="input w-16 py-1 text-xs" />
                <input name="leads_generated" type="number" min={0} defaultValue={e.leads_generated} aria-label="Leads generated" className="input w-14 py-1 text-xs" />
                <select name="status" defaultValue={e.status} aria-label="Status" className="input w-auto py-1 text-xs"><option value="planned">Planned</option><option value="done">Done</option><option value="cancelled">Cancelled</option></select>
                <button className="text-[11px] text-navy underline">Save</button>
              </form>
            </div>,
          ],
        }))}
      />
      <form id="add" action={saveRowAction.bind(null, "college_events")} className="border-t border-line pt-4">
        <FormGroup title="Plan a seminar or workshop" first>
          <FormGrid cols={4}>
            {sel(c)}
            <SelectField label="Event Type" name="kind" options={[["seminar", "Seminar"], ["workshop", "Workshop"], ["fdp", "Faculty development"], ["webinar", "Webinar"]]} />
            <TextField label="Event Name" name="title" required wide />
            <TextField label="Event Date" name="event_date" type="date" />
            <TextField label="Speaker" name="speaker" />
            <TextField label="Remarks" name="notes" wide />
          </FormGrid>
        </FormGroup>
        <input type="hidden" name="status" value="planned" />
        <FormActions><button className="btn-primary">+ Plan event</button></FormActions>
      </form>
    </Register>
    </>
  );
}

function studentLeads(c: CCtx) {
  const rows = c.leads.filter((l) => l.college_id);
  return (
    <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <Register title="Student Leads">
        <DataGrid
          fileName="college-student-leads"
          minWidth="min-w-[52rem]"
          empty="No student leads from colleges yet."
          toolbar={<AddButton />}
          columns={[
            { key: "c", label: "College" }, { key: "s", label: "Student Name" }, { key: "m", label: "Mobile" }, { key: "e", label: "Email" },
            { key: "co", label: "Counsellor" }, { key: "st", label: "Status" }, { key: "cr", label: "Course", hidden: true }, { key: "a", label: "Added", hidden: true }, ACTIONS_COL,
          ]}
          rows={rows.map((l) => ({
            key: l.id,
            values: [nameOf(c, l.college_id), l.full_name, l.phone, l.email, l.assigned_to, stageLabel(l.stage), l.course_code, l.created_at?.slice(0, 10), ""],
            cells: [
              <CollegeName key="c" c={c} id={l.college_id!} />,
              <Link key="s" href={`/leads?id=${l.id}`} className="font-medium text-navy hover:text-brand">{l.full_name}</Link>,
              <span key="m" className="text-xs whitespace-nowrap">{or(l.phone)}</span>,
              <span key="e" className="text-xs">{or(l.email)}</span>,
              <span key="co" className="text-xs">{or(l.assigned_to)}</span>,
              <span key="st" className="text-xs">{stageLabel(l.stage)}</span>,
              <span key="cr" className="text-xs">{or(l.course_code)}</span>,
              <span key="a" className="text-xs">{fmtDate(l.created_at)}</span>,
              <OpenEdit key="x" href={`/leads?id=${l.id}`} />,
            ],
          }))}
        />
      </Register>
      <FormSection title="Add a student lead from a college" className="self-start">
        <form id="add" action={addCollegeLeadAction}>
          <FormGroup title="Student details" first>
            <FormGrid cols={2}>
              {sel(c)}
              <TextField label="Student Name" name="full_name" required />
              <TextField label="Mobile" name="phone" required />
              <TextField label="Email" name="email" type="email" />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Course & follow-up">
            <FormGrid cols={2}>
              <SelectField label="Course" name="course_code" blank="Course?">
                {c.courses.map((x) => <option key={x.id}>{x.code}</option>)}
              </SelectField>
              <SelectField label="Counsellor" name="assigned_to" blank="Unassigned">
                {c.staff.filter((s) => s.active !== false).map((s) => <option key={s.id}>{s.full_name}</option>)}
              </SelectField>
              <TextField label="Remarks" name="remarks" placeholder="e.g. from seminar" wide />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">Add to Lead Management</button></FormActions>
        </form>
      </FormSection>
    </div>
  );
}

/** Per-college totals, kept as a small collapsible summary above the per-student register. */
function CollegeSummary({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="rounded-[9px] border border-[#dce4ed] bg-white p-3">
      <summary className="cursor-pointer text-[13px] font-semibold text-navy">{title}</summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

function admissions(c: CCtx) {
  const list = c.students.filter((s) => s.college_id);
  const counsellor = new Map(c.staff.map((s) => [s.id, s.full_name]));
  return (
    <div className="space-y-4">
      <div className={kpiRow}>
        <Stat label="College admissions" value={list.length} />
        <Stat label="Student leads" value={c.leads.filter((l) => l.college_id).length} tone="blue" />
        <Stat label="Converted leads" value={c.leads.filter((l) => l.college_id && l.stage === "enrolled").length} tone="green" />
        <Stat label="Fee collected" value={inr(list.reduce((a, s) => a + Number(s.paid), 0))} tone="green" />
        <Stat label="Balance" value={inr(list.reduce((a, s) => a + Number(s.balance), 0))} tone="red" />
        <Stat label="Fully paid" value={list.filter((s) => Number(s.balance) <= 0).length} />
      </div>
      <CollegeSummary title="College-wise admissions (summary)">
        <DataGrid
          fileName="college-admissions"
          columns={[
            { key: "c", label: "College" }, { key: "l", label: "Student leads", align: "right" }, { key: "cv", label: "Converted", align: "right" },
            { key: "a", label: "Admissions", align: "right" }, { key: "f", label: "Fee collected", align: "right" }, { key: "b", label: "Balance", align: "right" },
          ]}
          footer={<>Collected {inr(list.reduce((a, s) => a + Number(s.paid), 0))} · Balance {inr(list.reduce((a, s) => a + Number(s.balance), 0))}</>}
          rows={c.colleges.map((x) => {
            const st = c.students.filter((s) => s.college_id === x.id);
            const ls = c.leads.filter((l) => l.college_id === x.id);
            const paid = st.reduce((a, s) => a + Number(s.paid), 0), bal = st.reduce((a, s) => a + Number(s.balance), 0);
            const conv = ls.filter((l) => l.stage === "enrolled").length;
            return { key: x.id, values: [x.name, ls.length, conv, st.length, paid, bal], cells: [<CollegeName key="c" c={c} id={x.id} />, ls.length, conv, st.length, inr(paid), inr(bal)] };
          })}
        />
      </CollegeSummary>
      <Register title="Admissions">
        <DataGrid
          fileName="college-admission-register"
          minWidth="min-w-[60rem]"
          empty="No college admissions yet."
          toolbar={<AddButton href="/students/new" />}
          columns={[
            { key: "c", label: "College" }, { key: "s", label: "Student Name" }, { key: "id", label: "Student ID" }, { key: "u", label: "USN / Roll No." },
            { key: "d", label: "Department" }, { key: "ad", label: "Admission Date" },
            { key: "co", label: "Counsellor", hidden: true }, { key: "f", label: "Fee Status", hidden: true }, ACTIONS_COL,
          ]}
          rows={list.map((s) => {
            const ci = s.extra?.college_info;
            const fee = Number(s.balance) <= 0 ? "Paid" : `Balance ${inr(Number(s.balance))}`;
            const who = s.counsellor_id ? counsellor.get(s.counsellor_id) : undefined;
            return {
              key: s.id,
              values: [nameOf(c, s.college_id), s.full_name, s.enrollment_no, ci?.roll_no, ci?.department, s.admission_date, who, fee, ""],
              cells: [
                <CollegeName key="c" c={c} id={s.college_id!} />,
                <Link key="s" href={`/students/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>,
                <span key="id" className="font-mono text-[11px]">{s.enrollment_no}</span>,
                <span key="u" className="font-mono text-[11px]">{or(ci?.roll_no)}</span>,
                <span key="d" className="text-xs">{or(ci?.department)}</span>,
                <span key="ad" className="text-xs whitespace-nowrap">{fmtDate(s.admission_date)}</span>,
                <span key="co" className="text-xs">{or(who)}</span>,
                <Badge key="f" tone={Number(s.balance) <= 0 ? "green" : "amber"}>{fee}</Badge>,
                <OpenEdit key="x" href={`/students/${s.id}`} />,
              ],
            };
          })}
        />
      </Register>
    </div>
  );
}

function training(c: CCtx) {
  const list = c.students.filter((s) => s.college_id);
  const groups = new Map<string, StudentListItem[]>();
  for (const s of list) {
    const k = `${s.college_id}|${s.batch_id ?? ""}|${s.course_id ?? ""}`;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  return (
    <div className="space-y-4">
      <CollegeSummary title="Training by college (summary)">
        <DataGrid
          fileName="college-training"
          columns={[{ key: "c", label: "College" }, { key: "t", label: "In training", align: "right" }, { key: "d", label: "Completed", align: "right" }, { key: "h", label: "On hold", align: "right" }, { key: "co", label: "Courses" }]}
          rows={c.colleges.map((x) => {
            const st = c.students.filter((s) => s.college_id === x.id);
            const courses = [...new Set(st.map((s) => s.course_name).filter(Boolean))].join(", ");
            const v = [st.filter((s) => s.status === "active").length, st.filter((s) => s.status === "completed").length, st.filter((s) => s.status === "on_hold").length];
            return { key: x.id, values: [x.name, ...v, courses], cells: [<CollegeName key="c" c={c} id={x.id} />, ...v, <span key="co" className="text-xs">{courses || "—"}</span>] };
          })}
        />
      </CollegeSummary>
      <Register title="Training">
        <DataGrid
          fileName="college-training-batches"
          minWidth="min-w-[56rem]"
          empty="No college students in training yet."
          columns={[
            { key: "c", label: "College" }, { key: "b", label: "Batch" }, { key: "p", label: "Program" }, { key: "n", label: "Student Count", align: "right" },
            { key: "t", label: "In Training", align: "right" }, { key: "d", label: "Completed", align: "right" }, ACTIONS_COL,
          ]}
          rows={[...groups.entries()].map(([k, st]) => {
            const s0 = st[0];
            const act = st.filter((s) => s.status === "active").length, done = st.filter((s) => s.status === "completed").length;
            return {
              key: k,
              values: [nameOf(c, s0.college_id), s0.batch_name ?? "No batch", s0.course_name, st.length, act, done, ""],
              cells: [
                <CollegeName key="c" c={c} id={s0.college_id!} />,
                <span key="b" className="text-xs">{s0.batch_name ?? <span className="text-amber-700">No batch</span>}</span>,
                <span key="p" className="text-xs">{or(s0.course_name)}</span>,
                st.length, act, done,
                <OpenEdit key="x" href={cLink(s0.college_id!, "students")} />,
              ],
            };
          })}
        />
      </Register>
    </div>
  );
}

function attendance(c: CCtx) {
  const list = c.students.filter((s) => s.college_id && s.status === "active");
  const modes: Record<string, string> = { online: "Online", offline: "Offline", hybrid: "Hybrid" };
  return (
    <div className="space-y-4">
      <CollegeSummary title="Attendance by college (summary)">
        <DataGrid
          fileName="college-attendance"
          columns={[{ key: "c", label: "College" }, { key: "a", label: "Active students", align: "right" }, { key: "v", label: "Average attendance", align: "right" }, { key: "b", label: "Below 60%", align: "right" }]}
          rows={c.colleges.map((x) => {
            const st = c.students.filter((s) => s.college_id === x.id && s.status === "active");
            const avg = st.length ? Math.round(st.reduce((a, s) => a + s.attendance_pct, 0) / st.length) : 0;
            const below = st.filter((s) => s.attendance_pct < 60).length;
            return { key: x.id, values: [x.name, st.length, st.length ? `${avg}%` : "", below], cells: [<CollegeName key="c" c={c} id={x.id} />, st.length, st.length ? `${avg}%` : "—", below] };
          })}
        />
      </CollegeSummary>
      <Register title="Attendance">
        <DataGrid
          fileName="college-attendance-students"
          minWidth="min-w-[56rem]"
          empty="No active college students."
          columns={[
            { key: "c", label: "College" }, { key: "b", label: "Batch" }, { key: "s", label: "Student Name" }, { key: "m", label: "Mode" },
            { key: "p", label: "Attendance %", align: "right" }, { key: "st", label: "Attendance Status" }, ACTIONS_COL,
          ]}
          rows={list.map((s) => {
            const low = s.attendance_pct < 60;
            return {
              key: s.id,
              values: [nameOf(c, s.college_id), s.batch_name, s.full_name, modes[s.training_mode] ?? s.training_mode, `${Math.round(s.attendance_pct)}%`, low ? "Below 60%" : "OK", ""],
              cells: [
                <CollegeName key="c" c={c} id={s.college_id!} />,
                <span key="b" className="text-xs">{or(s.batch_name)}</span>,
                <Link key="s" href={`/students/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>,
                <span key="m" className="text-xs">{modes[s.training_mode] ?? s.training_mode}</span>,
                `${Math.round(s.attendance_pct)}%`,
                <Badge key="st" tone={low ? "red" : "green"}>{low ? "Below 60%" : "OK"}</Badge>,
                <OpenEdit key="x" href={`/students/${s.id}`} />,
              ],
            };
          })}
        />
      </Register>
    </div>
  );
}

function internships(c: CCtx) {
  const ids = new Set(c.students.filter((s) => s.college_id).map((s) => s.id));
  const rows = c.letters.filter((l) => l.student_id && ids.has(l.student_id) && (l.template === "internship_offer" || l.template === "internship_completion"));
  return (
    <Register title="Internships">
      <DataGrid
        fileName="college-internships"
        minWidth="min-w-[56rem]"
        empty={<>No internship letters issued to college students yet. <Link href="/documents" className="underline">Issue one</Link>.</>}
        toolbar={<AddButton href="/documents" />}
        columns={[
          { key: "c", label: "College" }, { key: "s", label: "Student Name" }, { key: "r", label: "Internship Role" }, { key: "sd", label: "Start Date" },
          { key: "ed", label: "End Date" }, { key: "st", label: "Status" }, { key: "n", label: "Letter Serial", hidden: true }, ACTIONS_COL,
        ]}
        rows={rows.map((l) => {
          const s = c.students.find((x) => x.id === l.student_id)!;
          const kind = l.template === "internship_offer" ? "Offered" : "Completed";
          return {
            key: l.id,
            values: [nameOf(c, s.college_id), s.full_name, l.data?.role, l.data?.start, l.data?.end, kind, l.serial_no, ""],
            cells: [
              <CollegeName key="c" c={c} id={s.college_id!} />,
              <Link key="s" href={`/students/${s.id}`} className="font-medium text-navy">{s.full_name}</Link>,
              <span key="r" className="text-xs">{or(l.data?.role)}</span>,
              <span key="sd" className="text-xs">{l.data?.start ? fmtDate(l.data.start) : dash}</span>,
              <span key="ed" className="text-xs">{l.data?.end ? fmtDate(l.data.end) : dash}</span>,
              <Badge key="st" tone={kind === "Completed" ? "green" : "blue"}>{kind}</Badge>,
              <span key="n" className="font-mono text-xs">{l.serial_no}</span>,
              <Actions key="x"><OpenEdit href={`/students/${s.id}`} /><span className="font-mono text-[11px] text-muted">{l.serial_no} · {fmtDate(l.issued_at)}</span></Actions>,
            ],
          };
        })}
      />
    </Register>
  );
}

function finance(c: CCtx) {
  const inv = c.finance.filter((f) => f.kind === "invoice").reduce((a, f) => a + Number(f.amount), 0);
  const rec = c.finance.filter((f) => f.kind === "payment").reduce((a, f) => a + Number(f.amount), 0);
  return (
    <>
    <div className={kpiRow}>
      <Stat label="Entries" value={c.finance.length} />
      <Stat label="Invoiced" value={inr(inv)} tone="blue" />
      <Stat label="Received" value={inr(rec)} tone="green" />
      <Stat label="Outstanding" value={inr(inv - rec)} tone="red" />
      <Stat label="Colleges billed" value={new Set(c.finance.map((f) => f.college_id)).size} />
      <Stat label="Collection rate" value={`${inv ? Math.round((rec / inv) * 100) : 0}%`} tone="amber" />
    </div>
    <div className="mb-4">
      <CollegeSummary title="College-wise finance (summary)">
        <DataGrid
          fileName="college-finance-summary"
          empty="No finance entries yet."
          columns={[{ key: "c", label: "College" }, { key: "i", label: "Invoiced", align: "right" }, { key: "r", label: "Received", align: "right" }, { key: "o", label: "Outstanding", align: "right" }]}
          footer={<>Invoiced {inr(inv)} · Received {inr(rec)}</>}
          rows={c.colleges.filter((x) => c.finance.some((f) => f.college_id === x.id)).map((x) => {
            const i = c.finance.filter((f) => f.college_id === x.id && f.kind === "invoice").reduce((a, f) => a + Number(f.amount), 0);
            const r = c.finance.filter((f) => f.college_id === x.id && f.kind === "payment").reduce((a, f) => a + Number(f.amount), 0);
            return { key: x.id, values: [x.name, i, r, i - r], cells: [<CollegeName key="c" c={c} id={x.id} />, inr(i), inr(r), <span key="o" className={i - r > 0 ? "font-medium text-red-600" : ""}>{inr(i - r)}</span>] };
          })}
        />
      </CollegeSummary>
    </div>
    <Register title="Finance">
      <DataGrid
        fileName="college-finance-entries"
        minWidth="min-w-[56rem]"
        empty="No entries."
        toolbar={c.admin ? <AddButton /> : undefined}
        columns={[
          { key: "c", label: "College" }, { key: "de", label: "Description" }, { key: "t", label: "Type" }, { key: "a", label: "Amount", align: "right" },
          { key: "d", label: "Due / Paid Date" }, { key: "r", label: "Reference" }, ACTIONS_COL,
        ]}
        footer={<>Invoiced {inr(inv)} · Received {inr(rec)}</>}
        rows={c.finance.map((f) => ({
          key: f.id,
          values: [nameOf(c, f.college_id), f.description, f.kind, Number(f.amount), (f.paid_on ?? f.due_date ?? f.created_at)?.slice(0, 10), f.reference, ""],
          cells: [
            <CollegeName key="c" c={c} id={f.college_id} />,
            <span key="de" className="text-xs">{f.description}</span>,
            <Badge key="t" tone={f.kind === "payment" ? "green" : "blue"}>{f.kind}</Badge>,
            inr(Number(f.amount)),
            <span key="d" className="text-xs">{fmtDate(f.paid_on ?? f.due_date ?? f.created_at)}</span>,
            <span key="r" className="text-xs">{or(f.reference)}</span>,
            <OpenEdit key="x" href={cLink(f.college_id, "finance")} />,
          ],
        }))}
      />
      {c.admin && (
        <form id="add" action={saveRowAction.bind(null, "college_finance")} className="border-t border-line pt-4">
          <FormGroup title="Add a finance entry" first>
            <FormGrid cols={4}>
              {sel(c)}
              <TextField label="Description" name="description" required wide />
              <SelectField label="Type" name="kind" options={[["invoice", "Invoice"], ["payment", "Payment received"]]} />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Amount & reference">
            <FormGrid cols={4}>
              <TextField label="Amount (₹)" name="amount" type="number" min={1} required />
              <TextField label="Due Date" name="due_date" type="date" />
              <TextField label="Reference (invoice no. / UTR)" name="reference" />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">+ Add entry</button></FormActions>
        </form>
      )}
    </Register>
    </>
  );
}

function documents(c: CCtx) {
  return (
    <Register title="Documents">
      <DataGrid
        fileName="college-documents"
        minWidth="min-w-[52rem]"
        empty="No documents yet."
        toolbar={<AddButton />}
        columns={[
          { key: "c", label: "College" }, { key: "d", label: "Document Name" }, { key: "t", label: "Document Type" }, { key: "u", label: "Uploaded By" },
          { key: "a", label: "Date" }, { key: "f", label: "File Link" }, ACTIONS_COL,
        ]}
        rows={c.docs.map((d) => ({
          key: d.id,
          values: [nameOf(c, d.college_id), d.title, d.kind, d.uploaded_by, d.created_at?.slice(0, 10), d.url ?? (d.storage_path ? "File" : ""), ""],
          cells: [
            <CollegeName key="c" c={c} id={d.college_id} />,
            <span key="d" className="font-medium">{d.title}</span>,
            <span key="t" className="text-xs capitalize">{d.kind}</span>,
            <span key="u" className="text-xs">{or(d.uploaded_by)}</span>,
            <span key="a" className="text-xs">{fmtDate(d.created_at)}</span>,
            <a key="f" href={`/api/college-docs/${d.id}`} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand underline">Open</a>,
            <OpenEdit key="x" href={cLink(d.college_id, "documents")} />,
          ],
        }))}
      />
      <form id="add" action={uploadCollegeDocAction} className="border-t border-line pt-4">
        <FormGroup title="Add a document" first>
          <FormGrid cols={4}>
            {sel(c)}
            <TextField label="Document Name" name="title" required />
            <SelectField label="Document Type" name="kind" options={[["mou", "MoU"], ["proposal", "Proposal"], ["brochure", "Brochure"], ["invoice", "Invoice"], ["other", "Other"]]} />
            <div>
              <label className="label" htmlFor="college-doc-file">File</label>
              <input id="college-doc-file" name="file" type="file" className="input py-1" />
            </div>
            <TextField label="File Link" name="url" type="url" placeholder="…or https:// link" hint="Upload a file or give a link" wide />
          </FormGrid>
        </FormGroup>
        <FormActions><button className="btn-primary">Save document</button></FormActions>
      </form>
    </Register>
  );
}

/** Staff | Colleges | Contacts | Activities | Reminders — counts per staff member (the reference's report). */
function StaffCounts({ c, fileName }: { c: CCtx; fileName: string }) {
  const reminders = collegeReminders(c.colleges, c.tpos, c.mous, c.events, c.today, c.now);
  const names = [...new Set([...c.staff.filter((s) => s.active !== false).map((s) => s.full_name), ...c.colleges.map((x) => x.assigned_to).filter(Boolean)])] as string[];
  const tpoCollege = new Map(c.tpos.map((t) => [t.id, t.college_id]));
  const count = (who: string | null) => {
    const mine = new Set(c.colleges.filter((x) => (x.assigned_to ?? null) === who).map((x) => x.id));
    return [
      mine.size,
      c.tpos.filter((t) => mine.has(t.college_id)).length,
      who ? c.acts.filter((a) => a.by_name === who).length + c.interactions.filter((i) => i.by_name === who).length : c.acts.filter((a) => mine.has(a.college_id)).length + c.interactions.filter((i) => mine.has(tpoCollege.get(i.tpo_id) ?? "")).length,
      reminders.filter((r) => (r.owner ?? null) === who).length,
    ];
  };
  const rows = names.map((n) => [n, ...count(n)] as const).filter(([, ...v]) => v.some(Boolean));
  const un = count(null);
  return (
    <DataGrid
      fileName={fileName}
      empty="No staff activity yet."
      columns={[{ key: "s", label: "Staff" }, { key: "c", label: "Colleges", align: "right" }, { key: "ct", label: "Contacts", align: "right" }, { key: "a", label: "Activities", align: "right" }, { key: "r", label: "Reminders", align: "right" }]}
      rows={[
        ...rows.map(([n, ...v]) => ({ key: n, values: [n, ...v], cells: [<span key="n" className="font-medium">{n}</span>, ...v] })),
        ...(un[0] ? [{ key: "__unassigned", values: ["Unassigned", ...un], cells: [<span key="n" className="text-amber-700">Unassigned</span>, ...un] }] : []),
      ]}
    />
  );
}

function staffReports(c: CCtx) {
  const week = new Date(c.now - 7 * 86_400_000).toISOString();
  const names = [...new Set([...c.staff.filter((s) => s.active !== false).map((s) => s.full_name), ...c.colleges.map((x) => x.assigned_to).filter(Boolean)])] as string[];
  return (
    <div className="space-y-5">
      <Register title="Staff Reports">
        <StaffCounts c={c} fileName="college-staff-counts" />
      </Register>
      <Card title="Staff reports — college relations (detail)" bodyClass="p-3">
        <DataGrid
          fileName="college-staff-reports"
          minWidth="min-w-[52rem]"
          empty="No staff activity yet."
          columns={[
            { key: "s", label: "Staff" }, { key: "c", label: "Colleges", align: "right" }, { key: "a", label: "Activities (7 days)", align: "right" }, { key: "t", label: "Today", align: "right" },
            { key: "m", label: "Meetings", align: "right" }, { key: "p", label: "Proposals", align: "right" }, { key: "mo", label: "MoUs signed", align: "right" }, { key: "o", label: "Overdue follow-ups", align: "right" },
          ]}
          rows={names.flatMap((n) => {
            const mine = c.colleges.filter((x) => x.assigned_to === n);
            const acts = c.acts.filter((a) => a.by_name === n);
            if (!mine.length && !acts.length) return [];
            const v = [
              mine.length, acts.filter((a) => a.created_at >= week).length, acts.filter((a) => istDate(a.created_at) === c.today).length,
              mine.filter((x) => ["meeting_scheduled", "meeting_completed"].includes(stageOf(x))).length, mine.filter((x) => stageOf(x) === "proposal_sent").length,
              mine.filter((x) => stageOf(x) === "mou_signed").length, mine.filter((x) => x.next_follow_up && Date.parse(x.next_follow_up) < c.now).length,
            ];
            return [{ key: n, values: [n, ...v], cells: [<span key="n" className="font-medium">{n}</span>, ...v] }];
          })}
        />
      </Card>
    </div>
  );
}

function reports(c: CCtx) {
  return (
    <Register title="Reports">
      <StaffCounts c={c} fileName="college-report" />
    </Register>
  );
}

function reminders(c: CCtx) {
  const list = collegeReminders(c.colleges, c.tpos, c.mous, c.events, c.today, c.now).filter((r) => c.admin || r.owner === c.me);
  const status = (t: string) => (t === "red" ? "Overdue" : t === "amber" ? "Due soon" : "Upcoming");
  return (
    <Register title="Reminders">
      <DataGrid
        fileName="college-reminders"
        empty="No pending college activities."
        columns={[{ key: "c", label: "College" }, { key: "a", label: "Activity" }, { key: "s", label: "Assigned Staff" }, { key: "d", label: "Due Date" }, { key: "st", label: "Status" }, ACTIONS_COL]}
        rows={list.map((r) => ({
          key: r.key,
          values: [nameOf(c, r.college_id), r.title, r.owner, r.when.slice(0, 10), status(r.tone), ""],
          cells: [
            <CollegeName key="c" c={c} id={r.college_id} />,
            <span key="a" className="text-xs">{r.title}</span>,
            <span key="s" className="text-xs">{or(r.owner)}</span>,
            <span key="d" className="text-xs whitespace-nowrap">{r.when.length > 10 ? istDateTime(r.when) : fmtDate(r.when)}</span>,
            <Badge key="st" tone={r.tone === "red" ? "red" : r.tone === "amber" ? "amber" : "blue"}>{status(r.tone)}</Badge>,
            <OpenEdit key="x" href={cLink(r.college_id)} />,
          ],
        }))}
      />
    </Register>
  );
}

function feedback(c: CCtx) {
  const avg = c.feedback.length ? (c.feedback.reduce((a, f) => a + f.rating, 0) / c.feedback.length).toFixed(1) : "—";
  return (
    <Register title="Feedback">
      <p className="text-xs text-muted">Average rating {avg} / 5 from {c.feedback.length} entries.</p>
      <DataGrid
        fileName="college-feedback"
        empty="No feedback yet."
        toolbar={<AddButton />}
        columns={[{ key: "c", label: "College" }, { key: "g", label: "Submitted By" }, { key: "r", label: "Rating" }, { key: "d", label: "Date" }, { key: "co", label: "Feedback" }, ACTIONS_COL]}
        rows={c.feedback.map((f) => ({
          key: f.id,
          values: [nameOf(c, f.college_id), f.given_by, f.rating, f.on_date, f.comments, ""],
          cells: [
            <CollegeName key="c" c={c} id={f.college_id} />,
            <span key="g" className="text-xs">{or(f.given_by)}</span>,
            <span key="r" className="text-amber-500">{"★".repeat(f.rating)}<span className="text-slate-300">{"★".repeat(5 - f.rating)}</span></span>,
            <span key="d" className="text-xs">{fmtDate(f.on_date)}</span>,
            <span key="co" className="text-xs">{f.comments}</span>,
            <OpenEdit key="x" href={cLink(f.college_id)} />,
          ],
        }))}
      />
      <form id="add" action={saveRowAction.bind(null, "college_feedback")} className="border-t border-line pt-4">
        <FormGroup title="Add feedback" first>
          <FormGrid cols={4}>
            {sel(c)}
            <TextField label="Submitted By" name="given_by" placeholder="e.g. TPO / HOD" />
            <SelectField label="Rating" name="rating" options={[5, 4, 3, 2, 1].map((n) => [String(n), `${n} ★`] as const)} />
            <TextField label="Feedback" name="comments" wide="full" />
          </FormGrid>
        </FormGroup>
        <input type="hidden" name="on_date" value={c.today} />
        <FormActions><button className="btn-primary">+ Add feedback</button></FormActions>
      </form>
    </Register>
  );
}

function settings(c: CCtx) {
  const masters: [string, string, string][] = [
    ...COLLEGE_STAGES.map((s) => ["Pipeline Stage", s.label, "Active"] as [string, string, string]),
    ...OPPORTUNITY_KINDS.map((k) => ["Program", k, "Active"] as [string, string, string]),
    ...REFERENCE_TYPES.map(([, l]) => ["Reference Type", l, "Active"] as [string, string, string]),
    ...COLLEGE_ACTIVITY_KINDS.map(([, l]) => ["Activity Mode", l, "Active"] as [string, string, string]),
    ...Object.values(SUBMISSION_SOURCES).map((l) => ["Information Source", l, "Active"] as [string, string, string]),
    ...c.staff.map((s) => ["Assigned Staff", s.full_name, s.active === false ? "Inactive" : "Active"] as [string, string, string]),
  ];
  return (
    <div className="space-y-5">
      <Register title="Settings">
        <DataGrid
          fileName="college-settings-masters"
          columns={[{ key: "t", label: "Master Type" }, { key: "n", label: "Name" }, { key: "s", label: "Status" }]}
          rows={masters.map(([t, n, s], i) => ({
            key: `${t}-${n}-${i}`,
            values: [t, n, s],
            cells: [<span key="t" className="text-xs font-medium">{t}</span>, n, <Badge key="s" tone={s === "Active" ? "green" : "slate"}>{s}</Badge>],
          }))}
        />
      </Register>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Public college registration" bodyClass="p-4 text-sm">
          <p>Share this link with colleges, or put it on the website. Entries arrive under <Link href="/colleges?tab=incoming" className="underline">Incoming Leads</Link> for verification before anything is added.</p>
          <div className="mt-2 rounded-[5px] border border-line bg-slate-50 px-3 py-2 font-mono text-xs">/college-register</div>
          <p className="mt-2 text-xs text-muted">Students and alumni can also share their college&apos;s TPO / HOD contact from the student portal (My Profile → Education).</p>
        </Card>
        <Card title="Pipeline stages" bodyClass="p-4">
          <ol className="list-decimal space-y-0.5 pl-5 text-[13px]">{COLLEGE_STAGES.map((s) => <li key={s.key}>{s.label}</li>)}</ol>
          <p className="mt-2 text-xs text-muted">Moving a college to “MoU Signed” marks it as a partner college. Allocate colleges to staff from the Colleges tab; staff log every call and meeting with remarks and a next action.</p>
        </Card>
      </div>
    </div>
  );
}

export const COLLEGE_TABS: Record<string, (c: CCtx) => ReactNode> = {
  dashboard, pipeline, students, references, incoming, targets, activities, opportunities, seminars, "student-leads": studentLeads, admissions, training, attendance, internships, finance, documents, "staff-reports": staffReports, reports, reminders, feedback, settings,
};
