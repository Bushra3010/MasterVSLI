import { GraduationCap, MessageCircle, Phone } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, RecordHeader, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Flash } from "@/components/student360";
import { Badge, PageHeader, Stat } from "@/components/ui";
import { nowMs } from "@/lib/calendar";
import { fmtDate, istDateTime } from "@/lib/format";
import { createLeadRepo } from "@/lib/leads";
import { waNumber } from "@/lib/messaging";
import { getRepo } from "@/lib/server";
import { getStore, isAdmin, requireStaff } from "@/lib/session";
import { FOLLOW_UP_OUTCOMES, LEAD_STAGES, PRIORITY_TONE, stageLabel, type LeadActivity } from "@/lib/types";
import { moveLeadAction, updateLeadAction } from "../../crm-actions";
import { allocateAction, archiveLeadAction, completeTaskAction, restoreLeadAction } from "../actions";
import { AllocationFields, FollowUpForm, initials, srcTone } from "../parts";

/** One lead, laid out like ERP 360's lead record: one tab per part of the conversation towards admission. */
export const LEAD_RECORD_TABS = [
  { id: "overview", label: "Overview" },
  { id: "conversations", label: "Conversation History" },
  { id: "followup", label: "Add Follow-up" },
  { id: "visit", label: "Visit & Demo" },
  { id: "fee", label: "Fee Discussion" },
  { id: "allocation", label: "Allocation History" },
  { id: "admission", label: "Admission Conversion" },
  { id: "tasks", label: "Tasks" },
  { id: "details", label: "Edit Lead" },
];

const dash = <span className="text-slate-300">—</span>;
const v = (x: ReactNode) => (x === null || x === undefined || x === "" ? dash : x);
const kindLabel = (k: string) => ({ follow_up: "Follow-up", stage: "Stage change", allocation: "Allocation", created: "Created", archive: "Archive", note: "Note" })[k] ?? k.replace(/_/g, " ");
const isVisit = (a: LeadActivity) => ["visit_scheduled", "visited"].includes(a.outcome ?? "") || /\b(visit|demo)/i.test(a.summary);
const isFee = (a: LeadActivity) => a.outcome === "admission_pending" || /\b(fee|fees|payment|emi|instal|discount|scholarship)/i.test(a.summary);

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

const Panel = ({ title, children, id }: { title: string; children: ReactNode; id?: string }) => (
  <section id={id} className="rounded-[9px] border border-[#dce4ed] bg-white p-4 shadow-sm">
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

/** Conversation register as an Excel-style grid. */
function ActivityGrid({ list, fileName, empty }: { list: LeadActivity[]; fileName: string; empty: string }) {
  return (
    <DataGrid
      fileName={fileName}
      minWidth="min-w-[44rem]"
      empty={empty}
      columns={[{ key: "when", label: "When" }, { key: "kind", label: "Type" }, { key: "summary", label: "Conversation / details" }, { key: "outcome", label: "Outcome" }, { key: "by", label: "By" }]}
      rows={list.map((a) => ({
        key: a.id,
        values: [a.created_at, kindLabel(a.kind), a.summary, a.outcome ? stageLabel(a.outcome) : "", a.by_name ?? "System"],
        cells: [
          <span key="w" className="whitespace-nowrap text-xs">{istDateTime(a.created_at)}</span>,
          <span key="k" className="text-xs font-medium">{kindLabel(a.kind)}</span>,
          <span key="s" className="text-xs text-[#515b73]">{a.summary}</span>,
          a.outcome ? <Badge key="o" tone="blue">{stageLabel(a.outcome)}</Badge> : "—",
          <span key="b" className="text-xs">{a.by_name ?? "System"}</span>,
        ],
      }))}
    />
  );
}

export async function LeadRecord({ id, sp, initial }: { id: string; sp: Record<string, string | string[] | undefined>; initial?: string }) {
  const session = await requireStaff();
  const admin = isAdmin(session);
  const repo = await getRepo();
  const lr = createLeadRepo(await getStore());
  const [meStaff, active, archived, allActs, allTasks, allAllocs, counsellors, courses, students] = await Promise.all([
    repo.staffForUser(session.userId, session.email),
    lr.leads(),
    lr.leads({ archived: true }),
    lr.activities(),
    lr.tasks(),
    lr.allocations(),
    lr.counsellors(),
    repo.courses(),
    repo.students({ status: "all" }),
  ]);
  const me = meStaff?.full_name ?? session.name;
  const l = [...active, ...archived].find((x) => x.id === id);
  // Staff who aren't admins work only on the leads allocated to them.
  if (!l || (!admin && l.assigned_to !== me)) notFound();
  if (l.archived && !admin) notFound();

  const now = nowMs();
  const self = `/leads/${l.id}`;
  const back = (tab: string) => `${self}?tab=${tab}`;
  const acts = allActs.filter((a) => a.lead_id === l.id);
  const tasks = allTasks.filter((t) => t.lead_id === l.id);
  const allocs = allAllocs.filter((a) => a.lead_id === l.id);
  const open = tasks.filter((t) => t.status === "pending");
  const done = tasks.filter((t) => t.status !== "pending");
  const closed = l.stage === "enrolled" || l.stage === "lost";
  const wa = waNumber(l.phone);
  const order = LEAD_STAGES.filter((s) => !["lost", "future_follow_up", "non_connected"].includes(s.key));
  const idx = order.findIndex((s) => s.key === l.stage);
  const visits = acts.filter(isVisit);
  const fees = acts.filter(isFee);
  const followUps = acts.filter((a) => a.kind === "follow_up");
  const student = l.student_id ? students.find((s) => s.id === l.student_id) : undefined;
  const courseCodes = courses.map((c) => c.code);
  const course = courses.find((c) => c.code === l.course_code);
  const overdue = Boolean(l.next_follow_up && Date.parse(l.next_follow_up) < now && !closed);
  const stageTone = l.stage === "lost" ? "red" : l.stage === "enrolled" ? "green" : "amber";
  const hasOutcome = (k: string) => FOLLOW_UP_OUTCOMES.some((o) => o.key === k);
  const visitPreset = l.stage === "visit_scheduled" ? "visited" : "visit_scheduled";
  const feePreset = "admission_pending";

  const followUpPanel = (tab: string, outcome?: string, note?: string) =>
    closed ? (
      <p className="text-[13px] text-muted">This lead is {l.stage === "enrolled" ? "converted" : "closed"} — no further follow-up is needed.</p>
    ) : (
      <>
        {note && <p className="mb-2 text-[12px] text-muted">{note}</p>}
        <FollowUpForm leadId={l.id} back={back(tab)} taskId={open[0]?.id} outcome={outcome && hasOutcome(outcome) ? outcome : undefined} />
      </>
    );

  return (
    <RecordTabs tabs={LEAD_RECORD_TABS} initial={initial}>
      <PageHeader
        title="Lead Management 360°"
        subtitle={`${l.full_name} · ${l.lead_no ?? "—"} · ${stageLabel(l.stage)}${l.assigned_to ? ` · ${l.assigned_to}` : ""}`}
        actions={
          <>
            <Link href="/leads?tab=all" className="btn-ghost">All leads</Link>
            <Link href={`/leads?tab=all&id=${l.id}`} className="btn-ghost">Quick view</Link>
            {!closed && <Link href={`/students/new?lead=${l.id}`} className="btn-save"><GraduationCap size={14} /> Convert to Admission</Link>}
          </>
        }
        tabs={<RecordTabStrip label="Lead sections" />}
      />
      <RecordHeader
        name={l.full_name}
        code={l.lead_no ?? "—"}
        photo={<span className="grid size-full place-items-center bg-brand-soft text-base font-medium text-brand">{initials(l.full_name)}</span>}
        status={
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge tone={stageTone}>{stageLabel(l.stage)}</Badge>
            {l.priority && l.priority !== "normal" && <Badge tone={PRIORITY_TONE[l.priority]}>{l.priority} priority</Badge>}
            {l.archived && <Badge tone="slate">Archived</Badge>}
            <span className="text-[#475569]">Counsellor: <b>{l.assigned_to ?? "Unassigned"}</b></span>
            <Badge tone={srcTone(l.source)}>{l.source}</Badge>
            <span className={overdue ? "font-medium text-red-600" : "text-[#475569]"}>Next follow-up: <b>{l.next_follow_up ? istDateTime(l.next_follow_up) : "—"}</b></span>
          </span>
        }
      >
        {l.phone && <a href={`tel:${l.phone}`} className="btn-ghost py-1 text-xs"><Phone size={13} /> Call</a>}
        {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="btn-ghost py-1 text-xs"><MessageCircle size={13} /> WhatsApp</a>}
      </RecordHeader>
      <Flash sp={sp} />

      {/* ---------------------------------------------------------------- Overview */}
      <TabPanel id="overview" className="space-y-3">
        <h2 className="text-[16px] font-bold text-[#23354b]">Complete lead overview</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat label="Stage" value={stageLabel(l.stage)} tone={l.stage === "enrolled" ? "green" : l.stage === "lost" ? "red" : "navy"} />
          <Stat label="Conversations" value={followUps.length} />
          <Stat label="Open tasks" value={open.length} tone={open.length ? "amber" : "navy"} />
          <Stat label="Visits & demos" value={visits.length} />
          <Stat label="Allocations" value={allocs.length} />
          <Stat label="Days since enquiry" value={Math.max(0, Math.floor((now - Date.parse(l.created_at)) / 86_400_000))} />
        </div>

        <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
          <ol className="flex items-start justify-between">
            {order.map((s, k) => (
              <li key={s.key} className="flex flex-1 flex-col items-center text-center text-[11px]">
                <span className={`grid size-6 place-items-center rounded-full text-white ${idx >= 0 && k < idx ? "bg-emerald-500" : k === idx ? "bg-orange-500" : "bg-slate-300"}`}>{k + 1}</span>
                <span className={k === idx ? "font-medium text-orange-600" : "text-muted"}>{s.label}</span>
                {l.stage_dates?.[s.key] && <span className="text-[10px] text-muted">{fmtDate(l.stage_dates[s.key])}</span>}
              </li>
            ))}
          </ol>
          {!closed && (
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer text-muted">Move stage directly</summary>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {LEAD_STAGES.filter((s) => s.key !== l.stage && s.key !== "enrolled").map((s) => (
                  <form key={s.key} action={moveLeadAction.bind(null, l.id, s.key)}><button className="rounded-[5px] border border-line px-2 py-1 hover:bg-slate-50">Mark {s.label}</button></form>
                ))}
              </div>
            </details>
          )}
        </section>

        <div className="grid gap-3 lg:grid-cols-3">
          <SummaryCard title="Next follow-up">
            {l.next_follow_up ? (
              <div className="mt-1 text-[13px]">
                <div className={overdue ? "font-medium text-red-600" : "text-orange-700"}>{istDateTime(l.next_follow_up)}{overdue && " · Overdue"}</div>
                <div className="text-muted">Action: {l.follow_up_note ?? "—"}</div>
              </div>
            ) : <p className="mt-1 text-[13px] text-muted">No follow-up scheduled.</p>}
            {!closed && <div className="mt-2"><TabLink to="followup">Add follow-up</TabLink></div>}
          </SummaryCard>
          <SummaryCard title={`Recent conversations (${acts.length})`}>
            <ul className="mt-1 space-y-1 text-[13px]">
              {acts.slice(0, 5).map((a) => <li key={a.id}>{a.summary} <span className="text-muted">· {fmtDate(a.created_at)}</span></li>)}
              {!acts.length && <li className="text-muted">No activity yet.</li>}
            </ul>
          </SummaryCard>
          <SummaryCard title={`Open tasks (${open.length})`}>
            <ul className="mt-1 space-y-1 text-[13px]">
              {open.slice(0, 5).map((t) => <li key={t.id} className={t.due_at && Date.parse(t.due_at) < now ? "text-red-700" : ""}>{t.title} <span className="text-muted">· {t.assigned_to} · {t.due_at ? istDateTime(t.due_at) : "—"}</span></li>)}
              {!open.length && <li className="text-emerald-700">Nothing pending</li>}
            </ul>
          </SummaryCard>
        </div>

        {l.allocation_note && <div className="rounded-[9px] border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">Instructions: {l.allocation_note}{l.allocation_deadline ? ` · by ${istDateTime(l.allocation_deadline)}` : ""}</div>}

        <Block title="Contact details" to="details">
          <FieldTable rows={[
            ["Full name", l.full_name], ["Lead ID", l.lead_no],
            ["Mobile", l.phone], ["Email", l.email],
            ["Location", l.city], ["Education", l.education],
          ]} />
        </Block>
        <Block title="Enquiry & allocation" to="allocation">
          <FieldTable rows={[
            ["Source", l.source], ["Enquiry date", fmtDate(l.created_at)],
            ["Counsellor", l.assigned_to ?? "Unassigned"], ["Priority", l.priority ?? "normal"],
            ["Allocated on", l.allocated_at ? istDateTime(l.allocated_at) : null], ["Allocated by", l.allocated_by],
            ["Deadline", l.allocation_deadline ? istDateTime(l.allocation_deadline) : null], ["Referred by student", l.referred_by_student ? "Yes" : null],
          ]} />
        </Block>
        <Block title="Course & preferences" to="details">
          <FieldTable rows={[
            ["Course", course ? `${course.code} · ${course.name}` : l.course_code], ["Batch preference", l.batch_pref],
            ["Mode", l.mode_pref], ["Fee plan", l.fee_plan],
            ["Remarks", l.remarks],
          ]} />
        </Block>
        <Block title="Admission" to="admission">
          <FieldTable rows={[
            ["Stage", stageLabel(l.stage)], ["Converted on", fmtDate(l.stage_dates?.enrolled)],
            ["Student", student ? <Link href={`/students/${student.id}`} className="text-brand underline">{student.full_name} ({student.enrollment_no})</Link> : null], ["Archived", l.archived ? `${fmtDate(l.archived_at)} — ${l.archive_reason ?? ""}` : null],
          ]} />
        </Block>

        {admin && !l.archived && (
          <Panel title="Archive this lead">
            <form action={archiveLeadAction.bind(null, l.id)} className="flex gap-2 text-xs">
              <input type="hidden" name="back" value={back("overview")} />
              <input name="reason" placeholder="Reason for archiving" aria-label="Archive reason" className="input flex-1 py-1.5" />
              <button className="btn-ghost py-1.5">Archive lead</button>
            </form>
            <p className="mt-1 text-[11px] text-muted">Archived leads keep all their conversations and can be restored.</p>
          </Panel>
        )}
        {admin && l.archived && (
          <Panel title="Archived lead">
            <p className="mb-2 text-[13px]">{l.archive_reason ?? "Archived"}{l.duplicate_of && <> · Duplicate of <Link href={`/leads/${l.duplicate_of}`} className="underline">original</Link></>}</p>
            <form action={restoreLeadAction.bind(null, l.id)}>
              <input type="hidden" name="back" value={back("overview")} />
              <button className="btn-ghost py-1.5 text-xs">Restore</button>
            </form>
          </Panel>
        )}
      </TabPanel>

      {/* ---------------------------------------------------------------- Conversation History */}
      <TabPanel id="conversations" className="space-y-3">
        <Panel title={`Conversation history (${acts.length})`}>
          <ActivityGrid list={acts} fileName={`lead-${l.lead_no ?? l.id}-conversations`} empty="No activity yet." />
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Add Follow-up */}
      <TabPanel id="followup" className="space-y-3">
        <Panel title="Complete follow-up" id="follow-up">
          {l.next_follow_up && (
            <div className="mb-3 rounded-[5px] border border-amber-200 bg-amber-50 p-2 text-[13px]">
              <b className="font-medium text-navy">Next follow-up</b> <span className="text-orange-700">{istDateTime(l.next_follow_up)}</span> · Action: {l.follow_up_note ?? "—"}
            </div>
          )}
          {followUpPanel("followup", undefined, "Conversation remarks and the next action are mandatory (except when closing the lead). The outcome moves the lead's stage.")}
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Visit & Demo */}
      <TabPanel id="visit" className="space-y-3">
        <Panel title="Visit & demo">
          <FieldTable rows={[
            ["Current stage", stageLabel(l.stage)], ["Next follow-up", l.next_follow_up ? istDateTime(l.next_follow_up) : null],
            ["Visit scheduled on", l.stage_dates?.visit_scheduled ? istDateTime(l.stage_dates.visit_scheduled) : null], ["Visited on", l.stage_dates?.visited ? istDateTime(l.stage_dates.visited) : null],
            ["Mode preference", l.mode_pref], ["Batch preference", l.batch_pref],
          ]} />
        </Panel>
        <Panel title={`Visit & demo conversations (${visits.length})`}>
          <ActivityGrid list={visits} fileName={`lead-${l.lead_no ?? l.id}-visits`} empty="No visit or demo recorded yet — schedule one with the follow-up below." />
        </Panel>
        <Panel title={l.stage === "visit_scheduled" ? "Record the visit" : "Schedule a visit / demo"}>
          {followUpPanel("visit", visitPreset, "A visit or demo is recorded as a follow-up: choose “Visit scheduled” with the visit date as the next date, or “Visited the institute” after the visit.")}
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Fee Discussion */}
      <TabPanel id="fee" className="space-y-3">
        <Panel title="Fee discussion">
          <FieldTable rows={[
            ["Course", course ? `${course.code} · ${course.name}` : l.course_code], ["Fee plan", l.fee_plan],
            ["Batch preference", l.batch_pref], ["Mode", l.mode_pref],
            ["Admission pending since", l.stage_dates?.admission_pending ? fmtDate(l.stage_dates.admission_pending) : null], ["Stage", stageLabel(l.stage)],
          ]} />
          <div className="mt-2"><TabLink to="details">Edit fee plan</TabLink></div>
        </Panel>
        <Panel title={`Fee conversations (${fees.length})`}>
          <ActivityGrid list={fees} fileName={`lead-${l.lead_no ?? l.id}-fees`} empty="No fee discussion recorded yet — follow-ups that mention the fee, or move the lead to Admission pending, appear here." />
        </Panel>
        <Panel title="Record a fee discussion">
          {followUpPanel("fee", feePreset, "Record what was discussed about the fee (plan, instalments, discount). “Admission pending (fee / documents)” moves the lead towards admission.")}
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Allocation History */}
      <TabPanel id="allocation" className="space-y-3">
        <Panel title={`Allocation history (${allocs.length})`}>
          <DataGrid
            fileName={`lead-${l.lead_no ?? l.id}-allocations`}
            minWidth="min-w-[48rem]"
            empty="Not allocated yet."
            columns={[{ key: "when", label: "When" }, { key: "fromto", label: "From → To" }, { key: "mode", label: "Type" }, { key: "deadline", label: "Deadline" }, { key: "priority", label: "Priority" }, { key: "ins", label: "Instructions" }, { key: "by", label: "By" }]}
            rows={allocs.map((a) => ({
              key: a.id,
              values: [a.created_at, `${a.from_staff ? `${a.from_staff} → ` : ""}${a.to_staff}`, a.mode, a.deadline ?? "", a.priority, a.instructions ?? "", a.allocated_by ?? ""],
              cells: [
                <span key="w" className="whitespace-nowrap text-xs">{istDateTime(a.created_at)}</span>,
                <span key="f" className="text-xs">{a.from_staff ? `${a.from_staff} → ` : ""}<b>{a.to_staff}</b></span>,
                <span key="m" className="text-xs capitalize">{a.mode}</span>,
                <span key="d" className="whitespace-nowrap text-xs">{a.deadline ? istDateTime(a.deadline) : "—"}</span>,
                <Badge key="p" tone={PRIORITY_TONE[a.priority]}>{a.priority}</Badge>,
                <span key="i" className="text-xs">{a.instructions ?? "—"}</span>,
                <span key="b" className="text-xs">{a.allocated_by ?? "—"}</span>,
              ],
            }))}
          />
        </Panel>
        {admin && !l.archived && (
          <Panel title={`${l.assigned_to ? "Reallocate" : "Allocate"} this lead`} id="allocate">
            <form action={allocateAction}>
              <input type="hidden" name="mode" value="individual" />
              <input type="hidden" name="ids" value={l.id} />
              <input type="hidden" name="back" value={back("allocation")} />
              <AllocationFields counsellors={counsellors} roundRobin={false} compact />
              <FormActions>
                <button className="btn-primary">{l.assigned_to ? "Reallocate" : "Allocate"}</button>
              </FormActions>
            </form>
          </Panel>
        )}
      </TabPanel>

      {/* ---------------------------------------------------------------- Admission Conversion */}
      <TabPanel id="admission" className="space-y-3">
        <Panel title="Admission conversion">
          <FieldTable rows={[
            ["Admission status", <Badge key="s" tone={stageTone}>{l.stage === "enrolled" ? "Converted" : l.stage === "lost" ? "Closed — not interested" : ["visited", "admission_pending"].includes(l.stage) ? "Ready for admission" : "In follow-up"}</Badge>],
            ["Stage", stageLabel(l.stage)],
            ["Enquiry date", fmtDate(l.created_at)], ["Converted on", fmtDate(l.stage_dates?.enrolled)],
            ["Student", student ? <Link key="st" href={`/students/${student.id}`} className="text-brand underline">{student.full_name} ({student.enrollment_no})</Link> : null], ["Course", l.course_code],
          ]} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {!closed && <Link href={`/students/new?lead=${l.id}`} className="btn bg-orange-500 text-white hover:bg-orange-600"><GraduationCap size={14} /> Convert to Admission</Link>}
            {student && <Link href={`/students/${student.id}`} className="btn-ghost">Open student record</Link>}
          </div>
          <p className="mt-2 text-xs text-muted">Converting opens the admission form with the lead&apos;s name, mobile, email, city and course already filled in — nothing is typed twice.</p>
        </Panel>
        <Panel title="Stage timeline">
          <DataGrid
            fileName={`lead-${l.lead_no ?? l.id}-stages`}
            empty="No stage dates."
            columns={[{ key: "stage", label: "Stage" }, { key: "date", label: "Reached on" }]}
            rows={LEAD_STAGES.filter((s) => l.stage_dates?.[s.key]).map((s) => ({
              key: s.key,
              values: [s.label, l.stage_dates[s.key]],
              cells: [<span key="s" className={s.key === l.stage ? "font-medium text-orange-700" : ""}>{s.label}</span>, <span key="d" className="text-xs">{istDateTime(l.stage_dates[s.key])}</span>],
            }))}
          />
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Tasks */}
      <TabPanel id="tasks" className="space-y-3">
        <Panel title={`Open tasks (${open.length})`}>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[40rem] text-[13px]">
              <thead><tr><th>Task</th><th>Counsellor</th><th>Due</th><th>Priority</th><th>Complete</th></tr></thead>
              <tbody>
                {open.map((t) => (
                  <tr key={t.id} className={t.due_at && Date.parse(t.due_at) < now ? "bg-red-50" : ""}>
                    <td className="px-2 py-1.5">{t.title}</td>
                    <td className="px-2 py-1.5">{t.assigned_to}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-xs">{t.due_at ? istDateTime(t.due_at) : "—"}</td>
                    <td className="px-2 py-1.5"><Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge></td>
                    <td className="px-2 py-1.5">
                      <form action={completeTaskAction.bind(null, t.id)} className="flex items-center gap-1">
                        <input type="hidden" name="back" value={back("tasks")} />
                        <input name="remarks" placeholder="Task remark" aria-label="Task remark" className="input w-36 py-1 text-[11px]" />
                        <button className="rounded-[5px] border border-line px-2 py-1 text-[11px]">Done</button>
                      </form>
                    </td>
                  </tr>
                ))}
                {!open.length && <tr><td colSpan={5} className="px-2 py-2 text-muted">No open tasks.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-muted">Completing a task does not close the lead; the lead stays open until its stage is closed.</p>
        </Panel>
        <Panel title={`Completed & cancelled tasks (${done.length})`}>
          <DataGrid
            fileName={`lead-${l.lead_no ?? l.id}-tasks`}
            empty="No completed tasks."
            columns={[{ key: "task", label: "Task" }, { key: "status", label: "Status" }, { key: "by", label: "By" }, { key: "when", label: "When" }, { key: "remarks", label: "Remarks" }]}
            rows={done.map((t) => ({
              key: t.id,
              values: [t.title, t.status, t.completed_by ?? t.assigned_to, t.completed_at ?? t.created_at, t.remarks ?? ""],
              cells: [
                t.title,
                <Badge key="s" tone={t.status === "completed" ? "green" : "slate"}>{t.status}</Badge>,
                t.completed_by ?? t.assigned_to,
                <span key="w" className="whitespace-nowrap text-xs">{istDateTime(t.completed_at ?? t.created_at)}</span>,
                <span key="r" className="text-xs">{t.remarks ?? "—"}</span>,
              ],
            }))}
          />
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Edit Lead */}
      <TabPanel id="details" className="space-y-3">
        <Panel title="Student & course details">
          <form action={updateLeadAction.bind(null, l.id)}>
            <FormGroup title="Contact details" first>
              <FormGrid cols={2}>
                {([["phone", "Mobile"], ["email", "Email"], ["city", "Location"], ["education", "Education"]] as const).map(([k, label]) => (
                  <TextField key={k} label={label} name={k} value={(l[k] as string) ?? ""} />
                ))}
              </FormGrid>
            </FormGroup>
            <FormGroup title="Course & preferences">
              <FormGrid cols={2}>
                {([["batch_pref", "Batch preference"], ["mode_pref", "Mode"], ["fee_plan", "Fee plan"]] as const).map(([k, label]) => (
                  <TextField key={k} label={label} name={k} value={(l[k] as string) ?? ""} />
                ))}
                <SelectField label="Course" name="course_code" value={l.course_code ?? ""} blank="—" options={courseCodes} />
                <TextAreaField label="Remarks" name="remarks" value={l.remarks ?? ""} />
              </FormGrid>
            </FormGroup>
            <FormActions note={`${l.lead_no ?? ""} · the name, source and stage are changed through follow-ups and allocation.`}>
              <Link href={self} className="btn-ghost">Cancel</Link>
              <button className="btn-primary">Save details</button>
            </FormActions>
          </form>
        </Panel>
      </TabPanel>
    </RecordTabs>
  );
}
