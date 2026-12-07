import { FileText, Mail, MessageCircle, Phone, Trophy } from "lucide-react";
import Link from "@/components/link";
import type { ReactNode } from "react";
import { CheckField, FormActions, FormGrid, FormGroup, FormSection, RecordHeader, SelectField, TextField } from "@/components/form-sections";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, Empty, Field, ModuleTabs, PageHeader, Stat } from "@/components/ui";
import { daysBetween, fmtDate, todayISO } from "@/lib/format";
import { waNumber } from "@/lib/messaging";
import { getRepo } from "@/lib/server";
import { nowMs } from "@/lib/calendar";
import { createCollegeRepo } from "@/lib/colleges";
import { getStore, isAdmin, requireStaff } from "@/lib/session";
import type { CampusDrive, College, CollegeDocument, CollegeEvent, CollegeFeedback, CollegeFinance, CollegeOpportunity, CollegeReference, CollegeSubmission, Lead, Letter, Mou, StudentApplication, TpoContact, TpoInteraction } from "@/lib/types";
import { ACTIONS_COL, Actions, AddButton, College360, COLLEGE_TABS, OpenEdit, Register, type CCtx } from "./tabs";
import { collegeStageLabel } from "@/lib/types";
import { allocateCollegesAction, setContactStatusAction } from "./actions";
import { CollegeLoginButton } from "./college-login";
import { Flash } from "@/components/student360";
import { deleteRowAction, saveRowAction, uploadMouAction } from "../crm-actions";

export const metadata = { title: "College management" };

/** Section menu, in the order of the ERP 360 "College Management 360°" reference. */
const TABS: [string, string][] = [
  ["dashboard", "Dashboard"], ["pipeline", "Pipeline"], ["colleges", "Colleges"], ["contacts", "Contacts"], ["students", "Students & Alumni"], ["references", "References"],
  ["incoming", "Incoming Leads"], ["targets", "Student Strength"], ["activities", "Activities"], ["opportunities", "Opportunities"], ["mou", "MoU"], ["seminars", "Seminars"],
  ["student-leads", "Student Leads"], ["admissions", "Admissions"], ["training", "Training"], ["attendance", "Attendance"], ["internships", "Internships"], ["placements", "Placements"],
  ["finance", "Finance"], ["documents", "Documents"], ["portal", "College Portal"], ["reminders", "Reminders"], ["feedback", "Feedback"], ["settings", "Settings"],
  ["staff-reports", "Staff Reports"], ["reports", "Reports"],
];
/** Older links used these tab names. */
const ALIAS: Record<string, string> = { master: "colleges", tpo: "contacts", drives: "placements" };
const mouTone = (s: string, end?: string | null) => {
  if (s === "expired" || (end && end < todayISO())) return ["red", "Expired"] as const;
  if (s === "active" && end && daysBetween(todayISO(), end) <= 90) return ["amber", "Expiring"] as const;
  return [s === "active" ? "green" : "slate", s[0].toUpperCase() + s.slice(1)] as const;
};
const driveTone = (s: string) => (s === "completed" ? "green" : s === "ongoing" ? "blue" : s === "upcoming" ? "amber" : "slate") as "green" | "blue" | "amber" | "slate";
const dash = <span className="text-slate-300">—</span>;
const or = (v: ReactNode) => (v === null || v === undefined || v === "" ? dash : v);

export default async function CollegesPage({ searchParams }: PageProps<"/colleges">) {
  const sp = await searchParams;
  const raw = typeof sp.tab === "string" ? ALIAS[sp.tab] ?? sp.tab : "dashboard";
  const tab = TABS.some(([k]) => k === raw) ? raw : "dashboard";
  const session = await requireStaff();
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const repo = await getRepo();
  const [interactions, colleges, tpos, mous, drives, students] = await Promise.all([
    repo.list<TpoInteraction>("tpo_interactions", { order: { column: "on_date", ascending: false } }),
    repo.list<College>("colleges", { order: { column: "name" } }),
    repo.list<TpoContact>("tpo_contacts", { order: { column: "name" } }),
    repo.list<Mou>("mous", { order: { column: "start_date", ascending: false } }),
    repo.list<CampusDrive>("campus_drives", { order: { column: "drive_date", ascending: false } }),
    repo.students({ status: "all" }),
  ]);
  const db = await getStore();
  const me = (await repo.staffForUser(session.userId, session.email))?.full_name ?? session.name;
  const [acts, subs, refs, opps, events, feedback, finance, docs, staff, courses, leads, letters, applications] = await Promise.all([
    createCollegeRepo(db).activities(),
    db.select<CollegeSubmission>("college_submissions", { order: { column: "created_at", ascending: false } }),
    db.select<CollegeReference>("college_references", { order: { column: "created_at", ascending: false } }),
    db.select<CollegeOpportunity>("college_opportunities", { order: { column: "created_at", ascending: false } }),
    db.select<CollegeEvent>("college_events", { order: { column: "event_date", ascending: false } }),
    db.select<CollegeFeedback>("college_feedback", { order: { column: "on_date", ascending: false } }),
    db.select<CollegeFinance>("college_finance", { order: { column: "created_at", ascending: false } }),
    db.select<CollegeDocument>("college_documents", { order: { column: "created_at", ascending: false } }),
    repo.staff(),
    repo.courses(),
    db.select<Lead>("leads", { order: { column: "created_at", ascending: false } }),
    db.select<Letter>("issued_letters"),
    db.select<StudentApplication>("student_applications"),
  ]);
  const ctx: CCtx = {
    sp, admin: isAdmin(session), me, now: nowMs(), today: todayISO(), colleges, tpos, mous, drives, students, leads: leads.filter((l) => !l.archived),
    acts, interactions, subs, refs, opps, events, feedback, finance, docs, staff, courses, letters, applications,
  };
  const cname = new Map(colleges.map((c) => [c.id, c.name]));
  const sel = colleges.find((c) => c.id === sp.id) ?? colleges[0];
  const studentsOf = (id: string) => students.filter((s) => s.college_id === id);
  const collegeSel = (v?: string) => (
    <SelectField label="College" name="college_id" value={v ?? sel?.id} required options={colleges.map((c) => [c.id, c.name] as const)} />
  );

  return (
    <>
      <PageHeader
        title="College Management 360°"
        subtitle="Colleges, pipeline, contacts, students & alumni, references, incoming data, student strength, MoUs, seminars, admissions, placements and staff reports in one place."
        tabs={<ModuleTabs label="College management sections" items={TABS.map(([k, l]) => ({ href: `/colleges?tab=${k}`, label: l, active: tab === k }))} />}
      />
      <Flash sp={sp} />
      {COLLEGE_TABS[tab] && COLLEGE_TABS[tab](ctx)}

      {tab === "colleges" && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Colleges" value={colleges.length} />
          <Stat label="Partners" value={colleges.filter((c) => c.status === "partner").length} tone="green" />
          <Stat label="Prospects" value={colleges.filter((c) => c.status === "prospect").length} tone="blue" />
          <Stat label="Unassigned" value={colleges.filter((c) => !c.assigned_to).length} tone="amber" />
          <Stat label="Active MoUs" value={mous.filter((m) => mouTone(m.status, m.end_date)[1] === "Active").length} tone="green" />
          <Stat label="Students" value={students.filter((s) => s.college_id).length} tone="blue" />
        </div>
      )}
      {tab === "colleges" && (
        <div className="space-y-5">
          <Register title="Colleges">
            <form className="flex gap-2"><input type="hidden" name="tab" value="master" /><input name="q" defaultValue={q} placeholder="Search college (name / location / code)" aria-label="Search colleges" className="input" /></form>
            <DataGrid
              fileName="college-master"
              minWidth="min-w-[60rem]"
              empty="No colleges match."
              toolbar={<AddButton />}
              columns={[
                { key: "college", label: "College Name" }, { key: "city", label: "City" }, { key: "uni", label: "University" }, { key: "code", label: "College Code" },
                { key: "type", label: "College Type" }, { key: "state", label: "State" },
                { key: "stage", label: "Stage", hidden: true }, { key: "staff", label: "Assigned Staff", hidden: true }, { key: "mou", label: "MoU", hidden: true },
                { key: "students", label: "Students", align: "right", hidden: true }, { key: "status", label: "Status", hidden: true },
                ACTIONS_COL,
              ]}
              rows={colleges.filter((c) => !q || [c.name, c.city, c.code].some((v) => v?.toLowerCase().includes(q))).map((c) => {
                const m = mous.find((x) => x.college_id === c.id);
                const [tone, label] = m ? mouTone(m.status, m.end_date) : (["slate", "None"] as const);
                const stage = collegeStageLabel(c.stage ?? (c.status === "partner" ? "mou_signed" : "new"));
                return {
                  key: c.id,
                  className: c.id === sel?.id ? "bg-orange-50" : undefined,
                  values: [c.name, c.city, c.affiliation, c.code, c.college_type, c.state, stage, c.assigned_to, label, studentsOf(c.id).length, c.status, ""],
                  cells: [
                    <Link key="c" href={`/colleges/${c.id}`} className="font-medium text-navy hover:text-brand">{c.name}</Link>,
                    <span key="ci" className="text-xs">{or(c.city)}</span>,
                    <span key="u" className="text-xs">{or(c.affiliation)}</span>,
                    <span key="co" className="font-mono text-[11px]">{or(c.code)}</span>,
                    <span key="t" className="text-xs">{or(c.college_type)}</span>,
                    <span key="st" className="text-xs">{or(c.state)}</span>,
                    <span key="s" className="text-xs">{stage}</span>,
                    <span key="a" className="text-xs">{c.assigned_to ?? <span className="text-amber-700">—</span>}</span>,
                    <Badge key="m" tone={tone}>{label}</Badge>,
                    studentsOf(c.id).length,
                    <Badge key="sx" tone={c.status === "partner" ? "green" : "slate"}>{c.status}</Badge>,
                    <Actions key="x">
                      <OpenEdit href={`/colleges/${c.id}?tab=basic`} />
                      <Link href={`/colleges?tab=master&id=${c.id}`} className="text-[11px] text-muted hover:text-brand" title="Show the College 360 panel here">360</Link>
                    </Actions>,
                  ],
                };
              })}
            />
            {ctx.admin && (
              <details id="allocate" className="border-t border-line pt-3">
                <summary className="cursor-pointer text-sm font-medium text-brand">Allocate colleges to staff</summary>
                <form action={allocateCollegesAction} className="mt-3">
                  <FormGroup title="Colleges to allocate" first>
                    <div className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto text-xs">{colleges.map((c) => <label key={c.id} className="flex items-center gap-1.5"><input type="checkbox" name="ids" value={c.id} defaultChecked={!c.assigned_to} /> {c.name} <span className="text-muted">({c.assigned_to ?? "unassigned"})</span></label>)}</div>
                  </FormGroup>
                  <FormGroup title="Staff member">
                    <FormGrid cols={2}>
                      <SelectField label="Allocate to" name="to" required blank="Allocate to…">
                        {staff.filter((x) => x.active !== false).map((x) => <option key={x.id}>{x.full_name}</option>)}
                      </SelectField>
                    </FormGrid>
                  </FormGroup>
                  <FormActions><button className="btn-primary">Allocate</button></FormActions>
                </form>
              </details>
            )}
          </Register>

          <FormSection id="add" title="Add college">
            <div className="px-4 pb-4"><CollegeForm /></div>
          </FormSection>

          {sel && (
            <section className="space-y-4" aria-label={`${sel.name} – College 360°`}>
              <div>
                <RecordHeader
                  name={<Link href={`/colleges/${sel.id}`} className="hover:text-brand hover:underline">{sel.name}</Link>}
                  code={sel.code ?? undefined}
                  photo={sel.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                  status={<Badge tone={sel.status === "partner" ? "green" : "slate"}>{sel.status === "partner" ? "Partner college" : sel.status}</Badge>}
                >
                  <Link href={`/colleges/${sel.id}`} className="btn-ghost text-xs">Open college record</Link>
                  <details className="relative"><summary className="btn-ghost cursor-pointer text-xs">Edit college</summary><div className="absolute right-0 z-20 mt-2 w-[min(32rem,85vw)] rounded-[9px] border border-[#dce4ed] bg-white p-4 shadow-lg"><CollegeForm c={sel} /></div></details>
                </RecordHeader>
                <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-[12px] text-[#475569]">
                  <span>Location: <b>{[sel.city, sel.state].filter(Boolean).join(", ") || "—"}</b></span>
                  <span>College Code: <b>{sel.code ?? "—"}</b></span>
                  <span>University: <b>{sel.affiliation ?? "—"}</b></span>
                  <span>College Type: <b>{sel.college_type ?? "—"}</b></span>
                  <span>Since: <b>{fmtDate(sel.since)}</b></span>
                </div>
              </div>
              <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                <College360 c={ctx} x={sel} />
                <div className="grid content-start gap-4">
                  <Card title="College Summary">
                    <dl>
                      <Field label="Students (registered)" value={studentsOf(sel.id).length} />
                      <Field label="Students in training" value={studentsOf(sel.id).filter((s) => s.status === "active").length} />
                      <Field label="Students completed" value={studentsOf(sel.id).filter((s) => s.status === "completed").length} />
                      <Field label="Placements (through us)" value={drives.filter((d) => d.college_id === sel.id).reduce((a, d) => a + d.selected, 0)} />
                      <Field label="Campus drives conducted" value={drives.filter((d) => d.college_id === sel.id && d.status === "completed").length} />
                    </dl>
                  </Card>
                  <Card title="MoU / Agreement Details">
                    {mous.filter((m) => m.college_id === sel.id).slice(0, 1).map((m) => {
                      const [tone, label] = mouTone(m.status, m.end_date);
                      return (
                        <dl key={m.id}>
                          <Field label="MoU status" value={<Badge tone={tone}>{label}</Badge>} />
                          <Field label="MoU ID" value={m.mou_no} />
                          <Field label="Start / expiry" value={`${fmtDate(m.start_date)} → ${fmtDate(m.end_date)}`} />
                          <Field label="Agreement type" value={m.agreement_type} />
                          <Field label="Renewal due in" value={m.end_date ? `${daysBetween(todayISO(), m.end_date)} days` : "—"} />
                        </dl>
                      );
                    })}
                    {!mous.some((m) => m.college_id === sel.id) && <Empty>No MoU yet. <Link href={`/colleges?tab=mou&id=${sel.id}`} className="text-brand hover:underline">Create one</Link>.</Empty>}
                  </Card>
                  <Card title={`TPO Contacts (${tpos.filter((t) => t.college_id === sel.id).length})`} actions={<Link href={`/colleges?tab=tpo&id=${sel.id}`} className="text-xs text-brand">+ Add TPO Contact</Link>}>
                    <ul className="space-y-3">{tpos.filter((t) => t.college_id === sel.id).map((t) => <TpoRow key={t.id} t={t} />)}</ul>
                  </Card>
                  <Card title="Recent & Upcoming Campus Drives" actions={<Link href={`/colleges?tab=drives&id=${sel.id}`} className="text-xs text-brand">+ Add Campus Drive</Link>}>
                    <ul className="space-y-2 text-[13px]">
                      {drives.filter((d) => d.college_id === sel.id).map((d) => (
                        <li key={d.id} className="flex justify-between gap-2"><span>{d.company} – {d.job_role}</span><span className="text-muted">{fmtDate(d.drive_date)}</span></li>
                      ))}
                    </ul>
                  </Card>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {tab === "contacts" && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="TPO contacts" value={tpos.length} />
          <Stat label="Primary" value={tpos.filter((t) => t.is_primary).length} tone="blue" />
          <Stat label="Connected" value={tpos.filter((t) => t.call_status === "connected").length} tone="green" />
          <Stat label="Not connected" value={tpos.filter((t) => t.call_status === "non_connected").length} tone="red" />
          <Stat label="Phone missing" value={tpos.filter((t) => !t.phone).length} tone="amber" />
          <Stat label="Follow-ups due" value={tpos.filter((t) => t.next_follow_up && t.next_follow_up <= todayISO()).length} tone="amber" />
        </div>
      )}
      {tab === "contacts" && (
        <Register title="Contacts">
          <DataGrid
            fileName="tpo-contacts"
            minWidth="min-w-[68rem]"
            empty="No TPO contacts yet."
            toolbar={<AddButton />}
            columns={[
              { key: "college", label: "College" }, { key: "contact", label: "Name" }, { key: "desig", label: "Designation" }, { key: "dept", label: "Department" },
              { key: "phone", label: "Mobile" }, { key: "alt", label: "Alternate Mobile" },
              { key: "email", label: "Official Email", hidden: true }, { key: "call", label: "Call status", hidden: true }, { key: "next", label: "Next follow-up", hidden: true }, { key: "status", label: "Status", hidden: true },
              ACTIONS_COL,
            ]}
            rows={tpos.map((t) => {
              const call = t.call_status === "connected" ? "Connected" : t.call_status === "non_connected" ? "Not connected" : "Not called";
              return {
                key: t.id,
                values: [cname.get(t.college_id), `${t.name}${t.is_primary ? " Primary" : ""}`, t.designation, t.department, t.phone ?? "Missing", t.alt_phone, t.email, call, t.next_follow_up, t.active ? "Active" : "Inactive", ""],
                cells: [
                  <Link key="c" href={`/colleges/${t.college_id}`} className="text-navy hover:text-brand">{cname.get(t.college_id)}</Link>,
                  <span key="n" className="font-medium">{t.name}{t.is_primary && <Badge tone="green">Primary</Badge>}</span>,
                  <span key="d" className="text-xs">{or(t.designation)}</span>,
                  <span key="dp" className="text-xs">{or(t.department)}</span>,
                  t.phone ? <span key="p" className="text-xs whitespace-nowrap">{t.phone}</span> : <Badge key="p" tone="red">Missing</Badge>,
                  <span key="al" className="text-xs whitespace-nowrap">{or(t.alt_phone)}</span>,
                  <span key="e" className="text-xs">{or(t.email)}</span>,
                  <span key="cs" className="text-xs">{call}</span>,
                  <span key="f" className="text-xs">{t.next_follow_up ? fmtDate(t.next_follow_up) : "—"}</span>,
                  <Badge key="s" tone={t.active ? "green" : "slate"}>{t.active ? "Active" : "Inactive"}</Badge>,
                  <div key="a" className="space-y-1 whitespace-nowrap text-xs">
                    <Actions>
                      <OpenEdit href={`/colleges/${t.college_id}?tab=contacts`} />
                      <Badge tone={t.call_status === "connected" ? "green" : t.call_status === "non_connected" ? "red" : "slate"}>{call}</Badge>
                      {t.next_follow_up && <span className="text-[11px] text-muted">next {fmtDate(t.next_follow_up)}</span>}
                    </Actions>
                    <div className="flex gap-1">
                      <form action={setContactStatusAction.bind(null, t.id, "connected")}><button className="rounded border border-emerald-300 px-1.5 text-[11px] text-emerald-700">Connected</button></form>
                      <form action={setContactStatusAction.bind(null, t.id, "non_connected")}><button className="rounded border border-red-200 px-1.5 text-[11px] text-red-700">No answer</button></form>
                    </div>
                    <div>
                      <Link href={`/colleges?tab=tpo&tpo=${t.id}`} className="text-xs text-brand hover:underline">History ({interactions.filter((i) => i.tpo_id === t.id).length})</Link>
                      {" · "}<CollegeLoginButton tpoId={t.id} />
                      {" · "}<form action={deleteRowAction.bind(null, "tpo_contacts", t.id)} className="inline"><button className="text-xs text-muted hover:text-brand">Delete</button></form>
                    </div>
                  </div>,
                ],
              };
            })}
          />
          <form id="add" action={saveRowAction.bind(null, "tpo_contacts")} className="border-t border-line pt-4">
            <FormGroup title="Add a TPO contact" first>
              <FormGrid cols={4}>
                {collegeSel()}
                <TextField label="Name" name="name" required />
                <TextField label="Designation" name="designation" placeholder="e.g. Training & Placement Officer" />
                <TextField label="Department" name="department" placeholder="e.g. ECE" />
              </FormGrid>
            </FormGroup>
            <FormGroup title="Contact details">
              <FormGrid cols={4}>
                <TextField label="Mobile" name="phone" />
                <TextField label="Alternate Mobile" name="alt_phone" />
                <TextField label="Official Email" name="email" type="email" />
                <TextField label="Next follow-up" name="next_follow_up" type="date" />
                <CheckField label="Primary contact" name="is_primary" />
              </FormGrid>
            </FormGroup>
            <input type="hidden" name="active" value="on" />
            <FormActions><button className="btn-primary">+ Add TPO Contact</button></FormActions>
          </form>
        </Register>
      )}

      {tab === "contacts" && (() => {
        const t = tpos.find((x) => x.id === sp.tpo) ?? tpos[0];
        if (!t) return null;
        const hist = interactions.filter((i) => i.tpo_id === t.id);
        return (
          <Card title={`Interaction history – ${t.name} (${cname.get(t.college_id)})`} className="mt-5" bodyClass="p-0 overflow-x-auto">
            <form action={saveRowAction.bind(null, "tpo_interactions")} className="border-b border-line p-4">
              <input type="hidden" name="tpo_id" value={t.id} />
              <FormGroup title="Log an interaction" first>
                <FormGrid cols={4}>
                  <TextField label="Date" name="on_date" type="date" value={todayISO()} />
                  <SelectField label="Mode" name="mode" options={[["call", "Call"], ["visit", "Campus visit"], ["email", "Email"], ["whatsapp", "WhatsApp"], ["meeting", "Meeting"]]} />
                  <TextField label="Next follow-up" name="next_follow_up" type="date" />
                  <TextField label="Summary" name="summary" required placeholder="What was discussed?" wide="full" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">+ Log interaction</button></FormActions>
            </form>
            <div className="p-3">
              <DataGrid
                fileName="tpo-interactions"
                empty="No interactions logged yet."
                columns={[{ key: "date", label: "Date" }, { key: "mode", label: "Mode" }, { key: "summary", label: "Summary" }, { key: "next", label: "Next follow-up" }, { key: "by", label: "By" }]}
                rows={hist.map((h) => ({
                  key: h.id,
                  values: [h.on_date, h.mode, h.summary, h.next_follow_up, h.by_name],
                  cells: [
                    <span key="d" className="whitespace-nowrap">{fmtDate(h.on_date)}</span>,
                    <span key="m" className="capitalize">{h.mode}</span>,
                    <span key="s" className="text-sm">{h.summary}</span>,
                    fmtDate(h.next_follow_up),
                    <span key="b" className="text-xs">{h.by_name ?? "—"}</span>,
                  ],
                }))}
              />
            </div>
          </Card>
        );
      })()}

      {tab === "mou" && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="MoUs & agreements" value={mous.length} />
          <Stat label="Active" value={mous.filter((m) => mouTone(m.status, m.end_date)[1] === "Active").length} tone="green" />
          <Stat label="Expiring (90 days)" value={mous.filter((m) => mouTone(m.status, m.end_date)[1] === "Expiring").length} tone="amber" />
          <Stat label="Expired" value={mous.filter((m) => mouTone(m.status, m.end_date)[1] === "Expired").length} tone="red" />
          <Stat label="In progress" value={mous.filter((m) => ["draft", "review", "shared"].includes(m.status)).length} tone="blue" />
          <Stat label="Signed copy on file" value={mous.filter((m) => m.document_path || m.document_url).length} />
        </div>
      )}
      {tab === "mou" && (
        <Register title="MoU">
          <DataGrid
            fileName="mou-list"
            minWidth="min-w-[64rem]"
            empty="No MoUs yet."
            toolbar={<AddButton />}
            columns={[
              { key: "college", label: "College" }, { key: "no", label: "MoU ID" }, { key: "type", label: "Agreement Type" }, { key: "start", label: "Start Date" },
              { key: "end", label: "Expiry Date" }, { key: "status", label: "Status" }, { key: "doc", label: "Document Link", hidden: true }, ACTIONS_COL,
            ]}
            rows={mous.map((m) => {
              const [tone, label] = mouTone(m.status, m.end_date);
              return {
                key: m.id,
                values: [cname.get(m.college_id), m.mou_no, m.agreement_type, m.start_date, m.end_date, label, m.document_path ? "Signed copy" : m.document_url ? "Link" : "", ""],
                cells: [
                  <Link key="c" href={`/colleges/${m.college_id}`} className="font-medium text-navy hover:text-brand">{cname.get(m.college_id)}</Link>,
                  <span key="no" className="font-mono text-xs">{or(m.mou_no)}</span>,
                  <span key="t" className="text-xs">{m.agreement_type}</span>,
                  fmtDate(m.start_date),
                  fmtDate(m.end_date),
                  <Badge key="s" tone={tone}>{label}</Badge>,
                  <span key="dl" className="text-xs">{m.document_path ? "Signed copy" : m.document_url ? "Link" : "—"}</span>,
                  <div key="d" className="space-y-1 whitespace-nowrap">
                    <Actions>
                      <OpenEdit href={`/colleges/${m.college_id}?tab=mou`} />
                      {m.document_path ? <a href={`/api/mou/${m.id}`} target="_blank" rel="noreferrer" className="text-xs text-brand hover:underline"><FileText size={12} className="inline" /> Signed copy</a> : m.document_url ? <a href={m.document_url} target="_blank" rel="noreferrer" className="text-xs text-brand hover:underline"><FileText size={12} className="inline" /> Link</a> : null}
                    </Actions>
                    <form action={uploadMouAction.bind(null, m.id)} className="flex items-center gap-1">
                      <input type="file" name="file" required accept=".pdf,image/*,.doc,.docx" aria-label="Signed MoU file" className="w-36 text-[10px]" />
                      <button className="text-[11px] text-brand hover:underline">Upload</button>
                    </form>
                    <form action={deleteRowAction.bind(null, "mous", m.id)}><button className="text-xs text-muted hover:text-brand">Delete</button></form>
                  </div>,
                ],
              };
            })}
          />
          <form id="add" action={saveRowAction.bind(null, "mous")} className="border-t border-line pt-4">
            <FormGroup title="Create an MoU" first>
              <FormGrid cols={4}>
                {collegeSel()}
                <TextField label="MoU ID" name="mou_no" />
                <SelectField label="Agreement Type" name="agreement_type" options={["MoU (Training + Placement)", "MoU (Training)", "MoU (Training + Internship)", "Agreement (Campus Drive)", "Agreement (Internship)", "MoU (CoE + Training)"]} />
                <SelectField label="Status" name="status" options={[["draft", "Draft"], ["review", "Internal review"], ["shared", "Shared with college"], ["active", "Signed & active"]]} />
              </FormGrid>
            </FormGroup>
            <FormGroup title="Term & documents">
              <FormGrid cols={4}>
                <TextField label="Start Date" name="start_date" type="date" />
                <TextField label="Expiry Date" name="end_date" type="date" />
                <TextField label="Document Link (optional)" name="document_url" wide />
                <TextField label="Scope of collaboration" name="scope" wide="full" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">+ Create MoU</button></FormActions>
          </form>
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-muted">
            Lifecycle: <Badge>Draft</Badge>→<Badge>Internal review</Badge>→<Badge>Shared with college</Badge>→<Badge tone="green">Signed &amp; active</Badge>→<Badge tone="amber">Renew before expiry</Badge>
            <span className="ml-auto">Renewal alerts are raised 90 days before the end date (Alerts &amp; Escalation).</span>
          </div>
        </Register>
      )}

      {tab === "placements" && (() => {
        const placed = students.filter((s) => s.college_id).flatMap((s) => {
          const apps = applications.filter((a) => a.student_id === s.id);
          const out = apps.map((a) => ({ key: a.id, s, company: a.company, role: a.role, pkg: a.package, status: a.status.replace("_", " "), date: a.applied_on }));
          const p = s.extra?.placement;
          if (p?.company && !apps.some((a) => a.status === "placed")) out.push({ key: `p-${s.id}`, s, company: p.company, role: p.designation, pkg: p.package, status: p.status ?? "Placed", date: p.doj ?? "" });
          return out;
        });
        return (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
              <Stat label="Total drives" value={drives.length} />
              <Stat label="Completed" value={drives.filter((d) => d.status === "completed").length} tone="green" />
              <Stat label="Ongoing" value={drives.filter((d) => d.status === "ongoing").length} tone="blue" />
              <Stat label="Upcoming" value={drives.filter((d) => d.status === "upcoming").length} tone="amber" />
              <Stat label="Registered" value={drives.reduce((a, d) => a + d.registered, 0)} />
              <Stat label="Shortlisted" value={drives.reduce((a, d) => a + d.shortlisted, 0)} tone="blue" />
              <Stat label="Selected" value={drives.reduce((a, d) => a + d.selected, 0)} tone="green" icon={<Trophy size={16} />} />
              <Stat label="Selection rate" value={`${Math.round((100 * drives.reduce((a, d) => a + d.selected, 0)) / Math.max(1, drives.reduce((a, d) => a + d.attended, 0)))}%`} tone="red" />
            </div>
            <Register title="Placements" className="mb-5">
              <DataGrid
                fileName="college-placements"
                minWidth="min-w-[56rem]"
                empty="No placement applications from college students yet."
                toolbar={<AddButton />}
                columns={[
                  { key: "c", label: "College" }, { key: "s", label: "Student Name" }, { key: "co", label: "Company" }, { key: "r", label: "Role" },
                  { key: "p", label: "Package" }, { key: "st", label: "Status" }, { key: "d", label: "Applied / Joining", hidden: true }, ACTIONS_COL,
                ]}
                rows={placed.map((x) => ({
                  key: x.key,
                  values: [cname.get(x.s.college_id!), x.s.full_name, x.company, x.role, x.pkg, x.status, x.date, ""],
                  cells: [
                    <Link key="c" href={`/colleges/${x.s.college_id}?tab=placements`} className="text-navy hover:text-brand">{cname.get(x.s.college_id!)}</Link>,
                    <Link key="s" href={`/students/${x.s.id}`} className="font-medium text-navy hover:text-brand">{x.s.full_name}</Link>,
                    <span key="co" className="text-xs">{x.company}</span>,
                    <span key="r" className="text-xs">{or(x.role)}</span>,
                    <span key="p" className="text-xs">{or(x.pkg)}</span>,
                    <Badge key="st" tone={/placed|selected/i.test(x.status) ? "green" : /reject/i.test(x.status) ? "red" : "blue"}>{x.status}</Badge>,
                    <span key="d" className="text-xs">{fmtDate(x.date)}</span>,
                    <OpenEdit key="x" href={`/students/${x.s.id}`} />,
                  ],
                }))}
              />
            </Register>
            <Card title="Campus Drives" bodyClass="p-0 overflow-x-auto">
              <table className="table">
                <thead><tr><th>Drive / company</th><th>College</th><th>Date</th><th>Mode</th><th>Registered</th><th>Attended</th><th>Shortlisted</th><th>Selected</th><th>Status / update</th></tr></thead>
                <tbody>
                  {drives.map((d) => (
                    <tr key={d.id}>
                      <td className="font-medium">{d.company} – {d.job_role}<div className="text-[11px] text-muted">{d.package} · {d.eligibility}</div></td>
                      <td>{cname.get(d.college_id)}</td>
                      <td>{fmtDate(d.drive_date)}</td>
                      <td><Badge tone="blue">{d.mode}</Badge></td>
                      <td colSpan={5}>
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
                </tbody>
              </table>
              <form id="add" action={saveRowAction.bind(null, "campus_drives")} className="border-t border-line p-4">
                <FormGroup title="Create a campus drive" first>
                  <FormGrid cols={4}>
                    {collegeSel()}
                    <TextField label="Company" name="company" required />
                    <TextField label="Role" name="job_role" />
                    <TextField label="Drive date" name="drive_date" type="date" />
                  </FormGrid>
                </FormGroup>
                <FormGroup title="Mode & eligibility">
                  <FormGrid cols={4}>
                    <SelectField label="Mode" name="mode" options={[["onsite", "Onsite"], ["online", "Online"], ["hybrid", "Hybrid"]]} />
                    <TextField label="Package" name="package" placeholder="e.g. 6 LPA" />
                    <TextField label="Eligibility" name="eligibility" placeholder="e.g. B.Tech ECE, 60%+" wide />
                  </FormGrid>
                </FormGroup>
                <input type="hidden" name="status" value="upcoming" />
                <FormActions><button className="btn-primary">+ Create Campus Drive</button></FormActions>
              </form>
            </Card>
          </>
        );
      })()}

      {tab === "portal" && (
        <Register title="College Portal" className="mb-5">
          <DataGrid
            fileName="college-portal-contacts"
            minWidth="min-w-[56rem]"
            empty="No college contacts yet."
            toolbar={<AddButton href="/colleges?tab=contacts#add" />}
            columns={[
              { key: "c", label: "College" }, { key: "n", label: "Contact Name" }, { key: "d", label: "Designation" }, { key: "e", label: "Email" },
              { key: "m", label: "Mobile" }, { key: "s", label: "Status" }, ACTIONS_COL,
            ]}
            rows={tpos.map((t) => ({
              key: t.id,
              values: [cname.get(t.college_id), t.name, t.designation, t.email, t.phone, t.active ? "Active" : "Inactive", ""],
              cells: [
                <Link key="c" href={`/colleges/${t.college_id}`} className="text-navy hover:text-brand">{cname.get(t.college_id)}</Link>,
                <span key="n" className="font-medium">{t.name}</span>,
                <span key="d" className="text-xs">{or(t.designation)}</span>,
                <span key="e" className="text-xs">{or(t.email)}</span>,
                <span key="m" className="text-xs whitespace-nowrap">{or(t.phone)}</span>,
                <Badge key="s" tone={t.active ? "green" : "slate"}>{t.active ? "Active" : "Inactive"}</Badge>,
                <Actions key="x"><OpenEdit href={`/colleges/${t.college_id}?tab=contacts`} /><CollegeLoginButton tpoId={t.id} /></Actions>,
              ],
            }))}
          />
        </Register>
      )}
      {tab === "portal" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="College Student Portal">
            <p className="mb-3 text-sm text-muted">Each college&apos;s students sign in to the same student portal (training progress, assessments, drives, certificates). Below is the live per-college report you can share with the TPO.</p>
            <ul className="space-y-2 text-sm">
              {["Student registration & profile", "Assigned training & learning progress", "Video completion & assessments (marks)", "Register for campus drives & internships", "Placement applications & interview updates", "Certificates, offer letters & documents"].map((f) => <li key={f} className="flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-500" /> {f}</li>)}
            </ul>
          </Card>
          <Card title="College-wise report" bodyClass="p-0 overflow-x-auto">
            <div className="p-3">
              <DataGrid
                fileName="college-wise-report"
                columns={[
                  { key: "c", label: "College" }, { key: "r", label: "Registered", align: "right" }, { key: "t", label: "In training", align: "right" },
                  { key: "d", label: "Completed", align: "right" }, { key: "s", label: "Selected (drives)", align: "right" },
                ]}
                rows={colleges.map((c) => {
                  const v = [studentsOf(c.id).length, studentsOf(c.id).filter((s) => s.status === "active").length, studentsOf(c.id).filter((s) => s.status === "completed").length, drives.filter((d) => d.college_id === c.id).reduce((a, d) => a + d.selected, 0)];
                  return { key: c.id, values: [c.name, ...v], cells: [<span key="c" className="font-medium">{c.name}</span>, ...v] };
                })}
              />
            </div>
          </Card>
        </div>
      )}
    </>
  );
}

function TpoRow({ t }: { t: TpoContact }): ReactNode {
  const wa = waNumber(t.phone);
  return (
    <li className="flex items-center gap-3">
      <span className="grid size-9 place-items-center rounded-full bg-navy-soft text-xs font-medium text-brand">{t.name.split(/\s+/).filter((w) => !w.endsWith(".")).map((w) => w[0]).slice(0, 2).join("")}</span>
      <div className="min-w-0 flex-1 text-[13px]">
        <div className="font-medium text-navy">{t.name} {t.is_primary && <Badge tone="green">Primary</Badge>}</div>
        <div className="text-[11px] text-muted">{t.designation}</div>
      </div>
      <div className="flex gap-1 text-muted">
        {t.phone && <a href={`tel:${t.phone}`} aria-label="Call" className="rounded border border-line p-1 hover:text-brand"><Phone size={13} /></a>}
        {t.email && <a href={`mailto:${t.email}`} aria-label="Email" className="rounded border border-line p-1 hover:text-brand"><Mail size={13} /></a>}
        {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="rounded border border-line p-1 text-emerald-600"><MessageCircle size={13} /></a>}
      </div>
    </li>
  );
}

function CollegeForm({ c }: { c?: College }) {
  const f = (k: keyof College) => (c?.[k] as string) ?? "";
  return (
    <form action={saveRowAction.bind(null, "colleges")} className="mt-3">
      {c && <input type="hidden" name="id" value={c.id} />}
      <FormGroup title="Basic Information" first>
        <FormGrid cols={2}>
          <TextField label="College Name" name="name" value={f("name")} required wide />
          <TextField label="College Code" name="code" value={f("code")} />
          <TextField label="College Type" name="college_type" value={f("college_type")} />
          <TextField label="University" name="affiliation" value={f("affiliation")} wide />
        </FormGrid>
      </FormGroup>
      <FormGroup title="Location & Partnership">
        <FormGrid cols={2}>
          <TextField label="City" name="city" value={f("city")} />
          <TextField label="State" name="state" value={f("state")} />
          <TextField label="Partner since" name="since" type="date" value={f("since")} />
          <SelectField label="Status" name="status" value={c?.status ?? "partner"} options={[["partner", "Partner"], ["prospect", "Prospect"], ["inactive", "Inactive"]]} />
        </FormGrid>
      </FormGroup>
      <FormGroup title="Strength & Source">
        <FormGrid cols={2}>
          <TextField label="Website" name="website" value={f("website")} />
          <TextField label="Information Source" name="source" value={f("source")} />
          <TextField label="Student Strength" name="student_strength" type="number" min={0} value={c?.student_strength ?? ""} />
          <TextField label="Target Students" name="target_students" type="number" min={0} value={c?.target_students ?? ""} />
        </FormGrid>
      </FormGroup>
      <FormActions><button className="btn-primary">{c ? "Save college" : "Add college"}</button></FormActions>
    </form>
  );
}
