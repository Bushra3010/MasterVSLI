import Link from "next/link";
import type { ReactNode } from "react";
import { FormActions, FormGrid, FormGroup, FormSection, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { Kpi } from "@/components/student360";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, Empty, Stat } from "@/components/ui";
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
/** A college's own record page (tabs: Overview, Basic Information, Contacts, MoU …). */
const cLink = (id: string) => `/colleges/${id}`;
const sel = (c: CCtx, name = "college_id", required = true) => (
  <SelectField label="College" name={name} required={required} value={typeof c.sp.id === "string" ? c.sp.id : ""} blank="College…" options={c.colleges.map((x) => [x.id, x.name] as const)} />
);
const staffFilter = (c: CCtx) => (typeof c.sp.staff === "string" ? c.sp.staff : "");

const nameOf = (c: CCtx, id?: string | null) => c.colleges.find((k) => k.id === id)?.name ?? "";
const kpiRow = "mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6";

function CollegeName({ c, id }: { c: CCtx; id: string }) {
  const x = c.colleges.find((k) => k.id === id);
  return x ? <Link href={cLink(id)} className="font-medium text-navy hover:text-brand">{x.name}</Link> : <span className="text-muted">—</span>;
}

/** Stage-wise board of colleges with the allocated staff, target and reference network. */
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
                    <Link key={x.id} href={cLink(x.id)} className="block rounded-[5px] border border-line bg-white p-2 text-[11px] hover:border-brand">
                      <div className="text-[13px] font-semibold text-navy">{x.name}</div>
                      <div className="text-muted">{x.assigned_to ?? <span className="text-amber-700">Unassigned</span>}</div>
                      <div>Target: {x.target_students ?? 0}</div>
                      <div className="text-emerald-700">Network: {c.refs.filter((r) => r.college_id === x.id).length}</div>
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
    ["Contacts", c.tpos.length, "contacts"],
    ["Numbers Available", c.tpos.filter((t) => t.phone).length, "contacts"],
    ["Numbers Missing", c.tpos.filter((t) => !t.phone).length, "contacts", "red"],
    ["Connected Contacts", c.tpos.filter((t) => t.call_status === "connected").length, "contacts", "green"],
    ["Incoming Leads", c.subs.filter((x) => x.status === "pending").length, "incoming", "amber"],
    ["Existing Students", enrolled.length - alumni.length, "students"],
    ["Total Alumni", alumni.length, "students"],
    ["Placed Alumni", alumni.filter((s) => isPlaced(s, c.applications)).length, "students", "green"],
    ["Reference Network", c.refs.length, "references"],
    ["MoUs", c.mous.filter((m) => m.status === "active").length, "mou"],
    ["Seminars", c.events.length, "seminars"],
    ["Admissions", enrolled.length, "admissions"],
    ["Pending Activities", reminders.length, "reminders", reminders.length ? "red" : undefined],
  ];
  const by = new Map<string, number>();
  for (const x of c.colleges) if (x.assigned_to) by.set(x.assigned_to, (by.get(x.assigned_to) ?? 0) + 1);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{k.map(([l, v, tab, tone]) => <Link key={l} href={`/colleges?tab=${tab}`}><Kpi label={l} value={v} tone={tone} /></Link>)}</div>
      <Card title="Complete College Pipeline" bodyClass="p-2"><Pipeline c={c} /></Card>
      <Card title="Staff Allocation" bodyClass="p-3">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[...by.entries()].sort((a, b) => b[1] - a[1]).map(([n, v]) => <div key={n} className="rounded-[5px] border border-line p-3"><div className="text-xs text-muted">{n}</div><div className="text-2xl font-semibold text-navy">{v}</div><div className="text-[11px] text-muted">Allocated colleges</div></div>)}
          <div className="rounded-[5px] border border-dashed border-line p-3"><div className="text-xs text-muted">Unassigned</div><div className="text-2xl font-semibold text-amber-600">{c.colleges.filter((x) => !x.assigned_to).length}</div><Link href="/colleges?tab=colleges#allocate" className="text-[11px] text-brand underline">Allocate</Link></div>
        </div>
      </Card>
    </div>
  );
}

function pipeline(c: CCtx) {
  return <Pipeline c={c} />;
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
    <Card title={`Students & Alumni (${rows.length})`} bodyClass="p-0 overflow-x-auto">
      <nav className="flex flex-wrap gap-1.5 border-b border-line p-2 text-xs">
        {[["all", "All"], ["active", "Active Students"], ["alumni", "All Alumni"], ["placed", "Placed Alumni"], ["not_placed", "Non-Placed Alumni"]].map(([k, l]) => <Link key={k} href={`/colleges?tab=students&show=${k}`} className={`rounded-full border px-2.5 py-1 ${k === f ? "border-navy bg-navy text-white" : "border-line"}`}>{l}</Link>)}
      </nav>
      <div className="p-3">
        <DataGrid
          fileName="college-students"
          empty="No students in this view."
          columns={[{ key: "s", label: "Student" }, { key: "c", label: "College" }, { key: "co", label: "Course" }, { key: "st", label: "Status" }, { key: "p", label: "Placement" }]}
          rows={rows.map((s) => {
            const alum = isAlumni(s, c.today);
            const placed = isPlaced(s, c.applications);
            return {
              key: s.id,
              values: [`${s.full_name} ${s.enrollment_no}`, nameOf(c, s.college_id), s.course_name, alum ? "Alumni" : "Active student", placed ? `Placed ${s.extra?.placement?.company ?? ""}` : ""],
              cells: [
                <span key="s"><Link href={`/students/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link><div className="font-mono text-[11px] text-muted">{s.enrollment_no}</div></span>,
                <CollegeName key="c" c={c} id={s.college_id!} />,
                <span key="co" className="text-xs">{s.course_name ?? "—"}</span>,
                alum ? <Badge key="st" tone="slate">Alumni</Badge> : <Badge key="st" tone="green">Active student</Badge>,
                <span key="p" className="text-xs">{placed ? <Badge tone="green">Placed{s.extra?.placement?.company ? ` · ${s.extra.placement.company}` : ""}</Badge> : "—"}</span>,
              ],
            };
          })}
        />
      </div>
    </Card>
    </>
  );
}

function references(c: CCtx) {
  const f = typeof c.sp.show === "string" ? c.sp.show : "all";
  const q = typeof c.sp.q === "string" ? c.sp.q.toLowerCase() : "";
  const rows = c.refs.filter((r) => (f === "all" || r.person_type === f) && (!q || [r.person_name, r.department, r.reference_to, c.colleges.find((x) => x.id === r.college_id)?.name].some((v) => v?.toLowerCase().includes(q))));
  return (
    <>
    <div className={kpiRow}>
      <Stat label="Reference network" value={c.refs.length} />
      {REFERENCE_TYPES.slice(0, 4).map(([k, l]) => <Stat key={k} label={l} value={c.refs.filter((r) => r.person_type === k).length} tone="blue" />)}
      <Stat label="Colleges covered" value={new Set(c.refs.map((r) => r.college_id)).size} tone="green" />
    </div>
    <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <Card title={`All Colleges – References (${rows.length})`} bodyClass="p-0 overflow-x-auto">
        <nav className="flex flex-wrap gap-1.5 border-b border-line p-2 text-xs">
          {[["all", "All"], ...REFERENCE_TYPES].map(([k, l]) => <Link key={k} href={`/colleges?tab=references&show=${k}`} className={`rounded-full border px-2.5 py-1 ${k === f ? "border-navy bg-navy text-white" : "border-line"}`}>{l}</Link>)}
          <form className="ml-auto"><input type="hidden" name="tab" value="references" /><input name="q" defaultValue={q} placeholder="Search student, college, department" aria-label="Search references" className="input py-1 text-xs" /></form>
        </nav>
        <div className="p-3">
          <DataGrid
            fileName="college-references"
            empty="No references."
            columns={[{ key: "p", label: "Person" }, { key: "c", label: "College" }, { key: "d", label: "Dept · batch" }, { key: "r", label: "Reference to" }, { key: "t", label: "Type" }, { key: "x", label: "" }]}
            rows={rows.map((r) => {
              const type = REFERENCE_TYPES.find(([k]) => k === r.person_type)?.[1];
              const dept = [r.department, r.batch].filter(Boolean).join(" · ");
              return {
                key: r.id,
                values: [`${r.person_name} ${r.phone ?? ""}`, nameOf(c, r.college_id), dept, r.reference_to, type, ""],
                cells: [
                  <span key="p" className="font-medium">{r.student_id ? <Link href={`/students/${r.student_id}`} className="text-navy hover:text-brand">{r.person_name}</Link> : r.person_name}<div className="text-[11px] font-normal text-muted">{r.phone}</div></span>,
                  <CollegeName key="c" c={c} id={r.college_id} />,
                  <span key="d" className="text-xs">{dept || "—"}</span>,
                  <span key="r" className="text-xs text-emerald-700">{r.reference_to ?? "—"}</span>,
                  <Badge key="t" tone={r.person_type === "placed_alumni" ? "green" : r.person_type === "active_student" ? "blue" : "slate"}>{type}</Badge>,
                  <form key="x" action={deleteRowAction.bind(null, "college_references", r.id)}><button className="text-[11px] text-muted hover:text-red-600">Remove</button></form>,
                ],
              };
            })}
          />
        </div>
      </Card>
      <FormSection title="Add a reference" className="self-start">
        <form action={saveRowAction.bind(null, "college_references")}>
          <FormGroup title="Reference person" first>
            <FormGrid cols={2}>
              {sel(c)}
              <SelectField label="Student (optional)" name="student_id" blank="Not a registered student" options={c.students.map((s) => [s.id, `${s.full_name} · ${s.enrollment_no}`] as const)} />
              <TextField label="Person's name" name="person_name" required wide />
              <SelectField label="Type" name="person_type" options={REFERENCE_TYPES} />
              <SelectField label="Reference to" name="reference_to" options={["TPO", "HOD", "Principal", "Faculty", "Classmates"]} />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Academic & contact details">
            <FormGrid cols={2}>
              <TextField label="Department" name="department" placeholder="e.g. ECE" />
              <TextField label="Batch" name="batch" />
              <TextField label="Mobile" name="phone" />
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
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3"><Kpi label="Received" value={c.subs.length} /><Kpi label="Pending" value={pending.length} tone={pending.length ? "amber" : undefined} /><Kpi label="Verified" value={c.subs.filter((s) => s.status === "verified").length} tone="green" /></div>
      <Card title="Automatic College Data Collection" actions={<Link href="/college-register" target="_blank" className="text-xs underline">Public registration link ↗</Link>} bodyClass="p-3">
        <ul className="space-y-3">
          {pending.map((s) => {
            const m = matchCollege(c.colleges, s.college_name, s.city);
            return (
              <li key={s.id} className="rounded-[5px] border border-line p-3 text-[13px]">
                <div className="font-semibold text-navy">{s.college_name} <Badge tone="amber">Pending</Badge></div>
                <div className="text-xs text-muted">{[s.city, s.state].filter(Boolean).join(", ")} · Source: {SUBMISSION_SOURCES[s.source] ?? s.source}{s.submitted_by ? ` — ${s.submitted_by}` : ""} · {fmtDate(s.created_at)}</div>
                <div className="text-xs">Contact: <b>{s.contact_name ?? "—"}</b>{s.designation ? ` · ${s.designation}` : ""}{s.department ? ` – ${s.department}` : ""} · {s.phone ?? s.email ?? "—"}</div>
                <div className="mt-1 text-xs text-muted">{m ? <>Existing college found: <b>{m.name}</b> — merge contact</> : "New college — create master record"}</div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <form action={verifySubmissionAction.bind(null, s.id)} className="flex items-center gap-1">
                    <select name="college_id" defaultValue={m?.id ?? "__new"} aria-label="Merge into" className="input w-auto py-1 text-xs"><option value="__new">Create new college</option>{c.colleges.map((x) => <option key={x.id} value={x.id}>Merge into {x.name}</option>)}</select>
                    <button className="btn bg-navy px-2.5 py-1 text-xs text-white">Verify &amp; Merge</button>
                  </form>
                  <form action={rejectSubmissionAction.bind(null, s.id)} className="flex items-center gap-1"><input name="note" placeholder="Reason" aria-label="Reject reason" className="input w-32 py-1 text-xs" /><button className="btn-ghost py-1 text-xs">Reject</button></form>
                </div>
              </li>
            );
          })}
          {!pending.length && <Empty>No incoming data waiting for verification.</Empty>}
        </ul>
      </Card>
      <Card title="Processed" bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName="college-data-processed"
            empty="Nothing processed yet."
            columns={[{ key: "c", label: "College" }, { key: "ct", label: "Contact" }, { key: "s", label: "Source" }, { key: "r", label: "Result" }, { key: "b", label: "By" }]}
            rows={c.subs.filter((s) => s.status !== "pending").slice(0, 30).map((s) => ({
              key: s.id,
              values: [s.college_id ? nameOf(c, s.college_id) : s.college_name, s.contact_name, SUBMISSION_SOURCES[s.source] ?? s.source, `${s.status} ${s.note ?? ""}`, s.decided_by],
              cells: [
                s.college_id ? <CollegeName key="c" c={c} id={s.college_id} /> : s.college_name,
                <span key="ct" className="text-xs">{s.contact_name}</span>,
                <span key="s" className="text-xs">{SUBMISSION_SOURCES[s.source] ?? s.source}</span>,
                <span key="r"><Badge tone={s.status === "verified" ? "green" : "red"}>{s.status}</Badge>{s.note && <div className="text-[11px] text-muted">{s.note}</div>}</span>,
                <span key="b" className="text-xs">{s.decided_by}</span>,
              ],
            }))}
          />
        </div>
      </Card>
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
    <Card title="Student Strength & Target Planning" bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
        <DataGrid
          fileName="college-targets"
          minWidth="min-w-[60rem]"
          columns={[
            { key: "c", label: "College" }, { key: "s", label: "Staff" }, { key: "st", label: "Strength", align: "right" }, { key: "t", label: "Target", align: "right" },
            { key: "a", label: "Students", align: "right" }, { key: "al", label: "Alumni", align: "right" }, { key: "ac", label: "Achieved", align: "right" }, { key: "u", label: "Update" },
          ]}
          rows={c.colleges.map((x) => {
            const st = c.students.filter((s) => s.college_id === x.id);
            const achieved = x.target_students ? Math.round((st.length / x.target_students) * 1000) / 10 : 0;
            const act = st.filter((s) => !isAlumni(s, c.today)).length;
            const alum = st.filter((s) => isAlumni(s, c.today)).length;
            return {
              key: x.id,
              values: [`${x.name} ${x.city ?? ""}`, x.assigned_to, x.student_strength ?? 0, x.target_students ?? 0, act, alum, `${achieved}%`, ""],
              cells: [
                <span key="c"><CollegeName c={c} id={x.id} /><div className="text-[11px] text-muted">{x.city}</div></span>,
                <span key="s" className="text-xs">{x.assigned_to ?? "—"}</span>,
                <span key="st" className="tabular-nums">{(x.student_strength ?? 0).toLocaleString("en-IN")}</span>,
                <span key="t" className="tabular-nums">{(x.target_students ?? 0).toLocaleString("en-IN")}</span>,
                act, alum, `${achieved}%`,
                <form key="u" action={saveRowAction.bind(null, "colleges")} className="flex items-center gap-1">
                  <input type="hidden" name="id" value={x.id} />
                  <input type="hidden" name="name" value={x.name} />
                  {(["code", "city", "state", "affiliation", "college_type", "since", "status", "departments", "website"] as const).map((k) => <input key={k} type="hidden" name={k} value={(x[k] as string) ?? ""} />)}
                  <input name="student_strength" type="number" min={0} defaultValue={x.student_strength ?? 0} aria-label="Strength" className="input w-20 py-1 text-xs" />
                  <input name="target_students" type="number" min={0} defaultValue={x.target_students ?? 0} aria-label="Target" className="input w-20 py-1 text-xs" />
                  <button className="btn-navy px-2 py-1 text-xs">Save</button>
                </form>,
              ],
            };
          })}
        />
      </div>
    </Card>
    </>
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
      <Card title="Opportunities" bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName="college-opportunities"
            minWidth="min-w-[56rem]"
            empty="No opportunities yet."
            columns={[
              { key: "c", label: "College" }, { key: "o", label: "Opportunity" }, { key: "s", label: "Students", align: "right" }, { key: "v", label: "Value", align: "right" },
              { key: "e", label: "Expected" }, { key: "w", label: "Owner" }, { key: "st", label: "Status" },
            ]}
            footer={<>Pipeline {inr(c.opps.filter((o) => o.status !== "lost").reduce((a, o) => a + Number(o.value), 0))}</>}
            rows={c.opps.map((o) => ({
              key: o.id,
              values: [nameOf(c, o.college_id), `${o.title} ${o.kind}`, o.students, Number(o.value), o.expected_date, o.owner, o.status],
              cells: [
                <CollegeName key="c" c={c} id={o.college_id} />,
                <span key="o"><div className="font-medium">{o.title}</div><div className="text-[11px] text-muted">{o.kind}</div></span>,
                o.students,
                inr(Number(o.value)),
                <span key="e" className="text-xs">{fmtDate(o.expected_date)}</span>,
                <span key="w" className="text-xs">{o.owner ?? "—"}</span>,
                <span key="st">
                  <form action={saveRowAction.bind(null, "college_opportunities")} className="flex items-center gap-1">
                    {(["college_id", "kind", "title", "expected_date", "owner", "notes"] as const).map((k) => <input key={k} type="hidden" name={k} value={(o[k] as string) ?? ""} />)}
                    <input type="hidden" name="id" value={o.id} /><input type="hidden" name="students" value={o.students} /><input type="hidden" name="value" value={o.value} />
                    <select name="status" defaultValue={o.status} aria-label="Status" className="input w-auto py-1 text-xs">{Object.keys(tone).map((s) => <option key={s}>{s}</option>)}</select>
                    <button className="text-[11px] text-navy underline">Save</button>
                  </form>
                  <Badge tone={tone[o.status]}>{o.status}</Badge>
                </span>,
              ],
            }))}
          />
        </div>
        <form action={saveRowAction.bind(null, "college_opportunities")} className="border-t border-line p-4">
          <FormGroup title="Add an opportunity" first>
            <FormGrid cols={4}>
              {sel(c)}
              <SelectField label="Kind" name="kind" options={OPPORTUNITY_KINDS} />
              <TextField label="Opportunity" name="title" required wide />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Size & timing">
            <FormGrid cols={4}>
              <TextField label="Students" name="students" type="number" min={0} />
              <TextField label="Value (₹)" name="value" type="number" min={0} />
              <TextField label="Expected date" name="expected_date" type="date" />
            </FormGrid>
          </FormGroup>
          <input type="hidden" name="status" value="open" /><input type="hidden" name="owner" value={c.me} />
          <FormActions><button className="btn-primary">+ Add opportunity</button></FormActions>
        </form>
      </Card>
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
    <Card title={`Seminars & workshops (${c.events.length})`} bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
        <DataGrid
          fileName="college-seminars"
          minWidth="min-w-[60rem]"
          empty="No events yet."
          columns={[
            { key: "d", label: "Date" }, { key: "c", label: "College" }, { key: "e", label: "Event" }, { key: "s", label: "Speaker" },
            { key: "a", label: "Attendees", align: "right" }, { key: "l", label: "Leads", align: "right" }, { key: "st", label: "Status / update" },
          ]}
          rows={c.events.map((e) => ({
            key: e.id,
            values: [e.event_date, nameOf(c, e.college_id), `${e.title} ${e.kind}`, e.speaker, e.attendees, e.leads_generated, e.status],
            cells: [
              <span key="d" className="whitespace-nowrap">{fmtDate(e.event_date)}</span>,
              <CollegeName key="c" c={c} id={e.college_id} />,
              <span key="e"><div className="font-medium">{e.title}</div><div className="text-[11px] capitalize text-muted">{e.kind}</div></span>,
              <span key="s" className="text-xs">{e.speaker ?? "—"}</span>,
              e.attendees,
              e.leads_generated,
              <form key="st" action={saveRowAction.bind(null, "college_events")} className="flex flex-wrap items-center gap-1">
                {(["college_id", "kind", "title", "event_date", "speaker", "notes"] as const).map((k) => <input key={k} type="hidden" name={k} value={(e[k] as string) ?? ""} />)}
                <input type="hidden" name="id" value={e.id} />
                <input name="attendees" type="number" min={0} defaultValue={e.attendees} aria-label="Attendees" className="input w-16 py-1 text-xs" />
                <input name="leads_generated" type="number" min={0} defaultValue={e.leads_generated} aria-label="Leads generated" className="input w-14 py-1 text-xs" />
                <select name="status" defaultValue={e.status} aria-label="Status" className="input w-auto py-1 text-xs"><option value="planned">Planned</option><option value="done">Done</option><option value="cancelled">Cancelled</option></select>
                <button className="text-[11px] text-navy underline">Save</button>
              </form>,
            ],
          }))}
        />
      </div>
      <form action={saveRowAction.bind(null, "college_events")} className="border-t border-line p-4">
        <FormGroup title="Plan a seminar or workshop" first>
          <FormGrid cols={4}>
            {sel(c)}
            <SelectField label="Kind" name="kind" options={[["seminar", "Seminar"], ["workshop", "Workshop"], ["fdp", "Faculty development"], ["webinar", "Webinar"]]} />
            <TextField label="Title" name="title" required wide />
            <TextField label="Date" name="event_date" type="date" />
            <TextField label="Speaker" name="speaker" />
          </FormGrid>
        </FormGroup>
        <input type="hidden" name="status" value="planned" />
        <FormActions><button className="btn-primary">+ Plan event</button></FormActions>
      </form>
    </Card>
    </>
  );
}

function studentLeads(c: CCtx) {
  const rows = c.leads.filter((l) => l.college_id);
  return (
    <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <Card title={`Student leads from colleges (${rows.length})`} bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName="college-student-leads"
            empty="No student leads from colleges yet."
            columns={[{ key: "s", label: "Student" }, { key: "c", label: "College" }, { key: "st", label: "Stage" }, { key: "co", label: "Counsellor" }, { key: "a", label: "Added" }]}
            rows={rows.map((l) => ({
              key: l.id,
              values: [`${l.full_name} ${l.phone ?? ""}`, nameOf(c, l.college_id), stageLabel(l.stage), l.assigned_to, l.created_at?.slice(0, 10)],
              cells: [
                <span key="s"><Link href={`/leads?id=${l.id}`} className="font-medium text-navy hover:text-brand">{l.full_name}</Link><div className="text-[11px] text-muted">{l.phone}</div></span>,
                <CollegeName key="c" c={c} id={l.college_id!} />,
                <span key="st" className="text-xs">{stageLabel(l.stage)}</span>,
                <span key="co" className="text-xs">{l.assigned_to ?? "—"}</span>,
                <span key="a" className="text-xs">{fmtDate(l.created_at)}</span>,
              ],
            }))}
          />
        </div>
      </Card>
      <FormSection title="Add a student lead from a college" className="self-start">
        <form action={addCollegeLeadAction}>
          <FormGroup title="Student details" first>
            <FormGrid cols={2}>
              {sel(c)}
              <TextField label="Student name" name="full_name" required />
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

function admissions(c: CCtx) {
  return (
    <Card title="College-wise admissions" bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
        <DataGrid
          fileName="college-admissions"
          columns={[
            { key: "c", label: "College" }, { key: "l", label: "Student leads", align: "right" }, { key: "cv", label: "Converted", align: "right" },
            { key: "a", label: "Admissions", align: "right" }, { key: "f", label: "Fee collected", align: "right" }, { key: "b", label: "Balance", align: "right" },
          ]}
          footer={<>Collected {inr(c.students.filter((s) => s.college_id).reduce((a, s) => a + Number(s.paid), 0))} · Balance {inr(c.students.filter((s) => s.college_id).reduce((a, s) => a + Number(s.balance), 0))}</>}
          rows={c.colleges.map((x) => {
            const st = c.students.filter((s) => s.college_id === x.id);
            const ls = c.leads.filter((l) => l.college_id === x.id);
            const paid = st.reduce((a, s) => a + Number(s.paid), 0), bal = st.reduce((a, s) => a + Number(s.balance), 0);
            const conv = ls.filter((l) => l.stage === "enrolled").length;
            return { key: x.id, values: [x.name, ls.length, conv, st.length, paid, bal], cells: [<CollegeName key="c" c={c} id={x.id} />, ls.length, conv, st.length, inr(paid), inr(bal)] };
          })}
        />
      </div>
    </Card>
  );
}

function training(c: CCtx) {
  return (
    <Card title="Training by college" bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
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
      </div>
    </Card>
  );
}

function attendance(c: CCtx) {
  return (
    <Card title="Attendance by college (last 30 days)" bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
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
      </div>
    </Card>
  );
}

function internships(c: CCtx) {
  const ids = new Set(c.students.filter((s) => s.college_id).map((s) => s.id));
  const rows = c.letters.filter((l) => l.student_id && ids.has(l.student_id) && (l.template === "internship_offer" || l.template === "internship_completion"));
  return (
    <Card title={`Internships for college students (${rows.length})`} bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
        <DataGrid
          fileName="college-internships"
          empty={<>No internship letters issued to college students yet. <Link href="/documents" className="underline">Issue one</Link>.</>}
          columns={[{ key: "s", label: "Student" }, { key: "c", label: "College" }, { key: "l", label: "Letter" }, { key: "n", label: "Serial" }, { key: "i", label: "Issued" }]}
          rows={rows.map((l) => {
            const s = c.students.find((x) => x.id === l.student_id)!;
            const kind = l.template === "internship_offer" ? "Internship offer" : "Internship completion";
            return {
              key: l.id,
              values: [s.full_name, nameOf(c, s.college_id), kind, l.serial_no, l.issued_at?.slice(0, 10)],
              cells: [
                <Link key="s" href={`/students/${s.id}`} className="font-medium text-navy">{s.full_name}</Link>,
                <CollegeName key="c" c={c} id={s.college_id!} />,
                <span key="l" className="text-xs">{kind}</span>,
                <span key="n" className="font-mono text-xs">{l.serial_no}</span>,
                <span key="i" className="text-xs">{fmtDate(l.issued_at)}</span>,
              ],
            };
          })}
        />
      </div>
    </Card>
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
    <Card title="College finance" bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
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
      </div>
      <div className="border-t border-line p-3 text-xs font-semibold text-navy">Entries</div>
      <div className="px-3 pb-3">
        <DataGrid
          fileName="college-finance-entries"
          empty="No entries."
          columns={[{ key: "d", label: "Date" }, { key: "c", label: "College" }, { key: "de", label: "Description" }, { key: "t", label: "Type" }, { key: "a", label: "Amount", align: "right" }, { key: "r", label: "Reference" }]}
          rows={c.finance.map((f) => ({
            key: f.id,
            values: [(f.paid_on ?? f.due_date ?? f.created_at)?.slice(0, 10), nameOf(c, f.college_id), f.description, f.kind, Number(f.amount), f.reference],
            cells: [
              <span key="d" className="text-xs">{fmtDate(f.paid_on ?? f.due_date ?? f.created_at)}</span>,
              <CollegeName key="c" c={c} id={f.college_id} />,
              <span key="de" className="text-xs">{f.description}</span>,
              <Badge key="t" tone={f.kind === "payment" ? "green" : "blue"}>{f.kind}</Badge>,
              inr(Number(f.amount)),
              <span key="r" className="text-xs">{f.reference ?? "—"}</span>,
            ],
          }))}
        />
      </div>
      {c.admin && (
        <form action={saveRowAction.bind(null, "college_finance")} className="border-t border-line p-4">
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
              <TextField label="Due date" name="due_date" type="date" />
              <TextField label="Reference" name="reference" />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">+ Add entry</button></FormActions>
        </form>
      )}
    </Card>
    </>
  );
}

function documents(c: CCtx) {
  return (
    <Card title={`College documents (${c.docs.length})`} bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
        <DataGrid
          fileName="college-documents"
          empty="No documents yet."
          columns={[{ key: "c", label: "College" }, { key: "d", label: "Document" }, { key: "t", label: "Type" }, { key: "a", label: "Added" }, { key: "o", label: "" }]}
          rows={c.docs.map((d) => ({
            key: d.id,
            values: [nameOf(c, d.college_id), d.title, d.kind, `${d.created_at?.slice(0, 10)} ${d.uploaded_by ?? ""}`, ""],
            cells: [
              <CollegeName key="c" c={c} id={d.college_id} />,
              <span key="d" className="font-medium">{d.title}</span>,
              <span key="t" className="text-xs capitalize">{d.kind}</span>,
              <span key="a" className="text-xs">{fmtDate(d.created_at)} · {d.uploaded_by}</span>,
              <a key="o" href={`/api/college-docs/${d.id}`} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand underline">Open</a>,
            ],
          }))}
        />
      </div>
      <form action={uploadCollegeDocAction} className="border-t border-line p-4">
        <FormGroup title="Add a document" first>
          <FormGrid cols={4}>
            {sel(c)}
            <TextField label="Title" name="title" required />
            <SelectField label="Type" name="kind" options={[["mou", "MoU"], ["proposal", "Proposal"], ["brochure", "Brochure"], ["invoice", "Invoice"], ["other", "Other"]]} />
            <div>
              <label className="label" htmlFor="college-doc-file">File</label>
              <input id="college-doc-file" name="file" type="file" className="input py-1" />
            </div>
            <TextField label="Link" name="url" type="url" placeholder="…or https:// link" hint="Upload a file or give a link" wide />
          </FormGrid>
        </FormGroup>
        <FormActions><button className="btn-primary">Save document</button></FormActions>
      </form>
    </Card>
  );
}

function staffReports(c: CCtx) {
  const week = new Date(c.now - 7 * 86_400_000).toISOString();
  const names = [...new Set([...c.staff.filter((s) => s.active !== false).map((s) => s.full_name), ...c.colleges.map((x) => x.assigned_to).filter(Boolean)])] as string[];
  return (
    <Card title="Staff reports — college relations" bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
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
      </div>
    </Card>
  );
}

function reminders(c: CCtx) {
  const list = collegeReminders(c.colleges, c.tpos, c.mous, c.events, c.today, c.now).filter((r) => c.admin || r.owner === c.me);
  return (
    <Card title={`Reminders (${list.length})`} bodyClass="p-3">
      {list.length ? (
        <ul className="space-y-1.5">
          {list.map((r) => <li key={r.key} className={`flex justify-between gap-2 rounded-r-[5px] border-l-4 px-2 py-1.5 text-[13px] ${r.tone === "red" ? "border-red-600 bg-red-50" : r.tone === "amber" ? "border-amber-500 bg-amber-50" : "border-sky-600 bg-sky-50"}`}><Link href={cLink(r.college_id)} className="hover:underline">{r.title}</Link><span className="shrink-0 text-xs text-muted">{r.when.length > 10 ? istDateTime(r.when) : fmtDate(r.when)} · {r.owner ?? "—"}</span></li>)}
        </ul>
      ) : <Empty>No pending college activities.</Empty>}
    </Card>
  );
}

function feedback(c: CCtx) {
  const avg = c.feedback.length ? (c.feedback.reduce((a, f) => a + f.rating, 0) / c.feedback.length).toFixed(1) : "—";
  return (
    <Card title={`College feedback · average ${avg} / 5`} bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
        <DataGrid
          fileName="college-feedback"
          empty="No feedback yet."
          columns={[{ key: "d", label: "Date" }, { key: "c", label: "College" }, { key: "g", label: "Given by" }, { key: "r", label: "Rating" }, { key: "co", label: "Comments" }]}
          rows={c.feedback.map((f) => ({
            key: f.id,
            values: [f.on_date, nameOf(c, f.college_id), f.given_by, f.rating, f.comments],
            cells: [
              <span key="d" className="text-xs">{fmtDate(f.on_date)}</span>,
              <CollegeName key="c" c={c} id={f.college_id} />,
              <span key="g" className="text-xs">{f.given_by ?? "—"}</span>,
              <span key="r" className="text-amber-500">{"★".repeat(f.rating)}<span className="text-slate-300">{"★".repeat(5 - f.rating)}</span></span>,
              <span key="co" className="text-xs">{f.comments}</span>,
            ],
          }))}
        />
      </div>
      <form action={saveRowAction.bind(null, "college_feedback")} className="border-t border-line p-4">
        <FormGroup title="Add feedback" first>
          <FormGrid cols={4}>
            {sel(c)}
            <TextField label="Given by" name="given_by" placeholder="e.g. TPO / HOD" />
            <SelectField label="Rating" name="rating" options={[5, 4, 3, 2, 1].map((n) => [String(n), `${n} ★`] as const)} />
            <TextField label="Comments" name="comments" wide="full" />
          </FormGrid>
        </FormGroup>
        <input type="hidden" name="on_date" value={c.today} />
        <FormActions><button className="btn-primary">+ Add feedback</button></FormActions>
      </form>
    </Card>
  );
}

function settings() {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Public college registration" bodyClass="p-4 text-sm">
        <p>Share this link with colleges, or put it on the website. Entries arrive under <Link href="/colleges?tab=incoming" className="underline">Incoming Leads</Link> for verification before anything is added.</p>
        <div className="mt-2 rounded-[5px] border border-line bg-slate-50 px-3 py-2 font-mono text-xs">/college-register</div>
        <p className="mt-2 text-xs text-muted">Students and alumni can also share their college&apos;s TPO / HOD contact from the student portal (Requests &amp; Support).</p>
      </Card>
      <Card title="Pipeline stages" bodyClass="p-4">
        <ol className="list-decimal space-y-0.5 pl-5 text-[13px]">{COLLEGE_STAGES.map((s) => <li key={s.key}>{s.label}</li>)}</ol>
        <p className="mt-2 text-xs text-muted">Moving a college to “MoU Signed” marks it as a partner college. Allocate colleges to staff from the Colleges tab; staff log every call and meeting with remarks and a next action.</p>
      </Card>
    </div>
  );
}

export const COLLEGE_TABS: Record<string, (c: CCtx) => ReactNode> = {
  dashboard, pipeline, students, references, incoming, targets, opportunities, seminars, "student-leads": studentLeads, admissions, training, attendance, internships, finance, documents, "staff-reports": staffReports, reminders, feedback, settings,
};
