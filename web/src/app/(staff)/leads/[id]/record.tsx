import { GraduationCap, MessageCircle, Phone } from "lucide-react";
import Link from "@/components/link";
import { QuickSelect } from "@/components/quick-select";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, RecordHeader, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Flash } from "@/components/student360";
import { Badge, PageHeader, Stat } from "@/components/ui";
import { nowMs } from "@/lib/calendar";
import { fmtDate, istDateTime, todayISO } from "@/lib/format";
import { createLeadRepo } from "@/lib/leads";
import { waNumber } from "@/lib/messaging";
import { getRepo } from "@/lib/server";
import { getStore, isAdmin, requireStaff } from "@/lib/session";
import { FOLLOW_UP_OUTCOMES, LEAD_STAGES, PRIORITY_TONE, stageLabel, type LeadActivity } from "@/lib/types";
import { lastContact, leadDetails } from "@/lib/leads";
import { moveLeadAction } from "../../crm-actions";
import { allocateAction, archiveLeadAction, completeTaskAction, editLeadAction, restoreLeadAction } from "../actions";
import { AddLeadForm, AllocationFields, FeeForm, FollowUpForm, initials, srcTone, VisitForm } from "../parts";

/** One lead, laid out like ERP 360's lead record: one tab per part of the conversation towards admission. */
export const LEAD_RECORD_TABS = [
  { id: "overview", label: "Overview" },
  { id: "conversations", label: "Conversation History" },
  { id: "followup", label: "Add Follow-up" },
  { id: "visit", label: "Visit & Demo" },
  { id: "fee", label: "Fee Discussion" },
  { id: "allocation", label: "Allocation History" },
  { id: "admission", label: "Admission Conversion" },
  // Opened by the "Edit" button, as in ERP 360.
  { id: "details", label: "Edit Lead", hidden: true },
];

const dash = <span className="text-slate-300">—</span>;
const v = (x: ReactNode) => (x === null || x === undefined || x === "" ? dash : x);
const kindLabel = (k: string) => ({ follow_up: "Follow-up", visit: "Visit & demo", fee: "Fee discussion", details: "Lead details", stage: "Stage change", allocation: "Allocation", created: "Created", archive: "Archive", note: "Note" })[k] ?? k.replace(/_/g, " ");
const isVisit = (a: LeadActivity) => a.kind === "visit" || (a.kind === "follow_up" && (["visit_scheduled", "visited"].includes(a.outcome ?? "") || /\b(visit|demo)/i.test(a.summary)));
const isFee = (a: LeadActivity) => a.kind === "fee" || (a.kind === "follow_up" && (a.outcome === "admission_pending" || /\b(fee|fees|payment|emi|instal|discount|scholarship)/i.test(a.summary)));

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
  const course = courses.find((c) => c.code === l.course_code);
  const overdue = Boolean(l.next_follow_up && Date.parse(l.next_follow_up) < now && !closed);
  const hasOutcome = (k: string) => FOLLOW_UP_OUTCOMES.some((o) => o.key === k);
  const details = leadDetails(allActs, l.id);
  const last = lastContact(allActs, l.id);
  const owner = l.assigned_to ?? null;

  const followUpPanel = (tab: string, outcome?: string, note?: string) =>
    closed ? (
      <p className="text-[13px] text-muted">This lead is {l.stage === "enrolled" ? "converted" : "closed"} — no further follow-up is needed.</p>
    ) : (
      <>
        {note && <p className="mb-2 text-[12px] text-muted">{note}</p>}
        <FollowUpForm leadId={l.id} back={back(tab)} taskId={open[0]?.id} outcome={outcome && hasOutcome(outcome) ? outcome : undefined} current={l.stage} counsellors={counsellors} owner={owner} />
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
            <b className="text-[#23354b]">{stageLabel(l.stage)} | {l.assigned_to ?? "Unassigned"}</b>
            {l.priority && l.priority !== "normal" && <Badge tone={PRIORITY_TONE[l.priority]}>{l.priority} priority</Badge>}
            {l.archived && <Badge tone="slate">Archived</Badge>}
            <Badge tone={srcTone(l.source)}>{l.source}</Badge>
            <span className="text-[#475569]">Last contact: {last ? <>{last.by_name} {istDateTime(last.created_at)} — {last.summary}</> : "— None"}</span>
            <span className={overdue ? "font-medium text-red-600" : "text-[#475569]"}>Next follow-up: <b>{l.next_follow_up ? istDateTime(l.next_follow_up) : "—"}</b></span>
          </span>
        }
      >
        <TabLink to="details" className="btn-ghost py-1 text-xs">Edit</TabLink>
        {admin && !l.archived && <TabLink to="allocation" className="btn-ghost py-1 text-xs">Allocate</TabLink>}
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
            ["Alternate mobile", details.alt_phone], ["City", l.city],
            ["Qualification", l.education], ["College / Company", details.org],
            ["Category", details.category ?? "Individual"], ["Priority", l.priority === "normal" ? "Medium" : l.priority],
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
        <Panel title={`Conversation history (${followUps.length})`}>
          <ActivityGrid list={followUps} fileName={`lead-${l.lead_no ?? l.id}-follow-ups`} empty="No recorded conversations" />
        </Panel>
        <Panel title="Add follow-up" id="follow-up">
          {l.next_follow_up && (
            <div className="mb-3 rounded-[5px] border border-amber-200 bg-amber-50 p-2 text-[13px]">
              <b className="font-medium text-navy">Next follow-up</b> <span className="text-orange-700">{istDateTime(l.next_follow_up)}</span> · {l.follow_up_note ?? "—"}
            </div>
          )}
          {followUpPanel("followup")}
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Visit & Demo */}
      <TabPanel id="visit" className="space-y-3">
        <Panel title="Visit & demo">
          {closed ? <p className="text-[13px] text-muted">This lead is closed.</p> : <VisitForm leadId={l.id} back={back("visit")} counsellors={counsellors} owner={owner} status={l.stage === "visit_scheduled" ? "visited" : "visit_scheduled"} />}
        </Panel>
        <Panel title={`Visits & demos (${visits.length})`}>
          <FieldTable rows={[
            ["Visit scheduled on", l.stage_dates?.visit_scheduled ? istDateTime(l.stage_dates.visit_scheduled) : null], ["Visited on", l.stage_dates?.visited ? istDateTime(l.stage_dates.visited) : null],
          ]} />
          <div className="mt-2"><ActivityGrid list={visits} fileName={`lead-${l.lead_no ?? l.id}-visits`} empty="No visit or demo recorded yet." /></div>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Fee Discussion */}
      <TabPanel id="fee" className="space-y-3">
        <Panel title="Fee discussion">
          <FeeForm leadId={l.id} back={back("fee")} counsellors={counsellors} owner={owner} fee={course?.fee} plan={l.fee_plan} />
        </Panel>
        <Panel title={`Fee discussions (${fees.length})`}>
          <ActivityGrid list={fees} fileName={`lead-${l.lead_no ?? l.id}-fees`} empty="No fee discussion recorded yet." />
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Allocation History (allocations and the lead's tasks) */}
      <TabPanel id="allocation" className="space-y-3">
        <Panel title={`Allocation history (${allocs.length})`}>
          <DataGrid
            fileName={`lead-${l.lead_no ?? l.id}-allocations`}
            minWidth="min-w-[48rem]"
            empty="No records"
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
        <Panel title={`Assigned tasks (${tasks.length})`}>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[48rem] text-[13px]">
              <thead><tr><th>Task</th><th>Counsellor</th><th>Due</th><th>Priority</th><th>Status</th><th>Complete / remarks</th></tr></thead>
              <tbody>
                {[...open, ...done].map((t) => (
                  <tr key={t.id} className={t.status === "pending" && t.due_at && Date.parse(t.due_at) < now ? "bg-red-50" : ""}>
                    <td className="px-2 py-1.5">{t.title}</td>
                    <td className="px-2 py-1.5">{t.status === "pending" ? t.assigned_to : t.completed_by ?? t.assigned_to}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-xs">{t.due_at ? istDateTime(t.due_at) : "—"}</td>
                    <td className="px-2 py-1.5"><Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge></td>
                    <td className="px-2 py-1.5"><Badge tone={t.status === "pending" ? "amber" : t.status === "completed" ? "green" : "slate"}>{t.status}</Badge></td>
                    <td className="px-2 py-1.5">
                      {t.status === "pending" ? (
                        <form action={completeTaskAction.bind(null, t.id)} className="flex items-center gap-1">
                          <input type="hidden" name="back" value={back("allocation")} />
                          <input name="remarks" placeholder="Task remark" aria-label="Task remark" className="input w-36 py-1 text-[11px]" />
                          <button className="rounded-[5px] border border-line px-2 py-1 text-[11px]">Done</button>
                        </form>
                      ) : <span className="text-xs">{t.remarks ?? "—"}</span>}
                    </td>
                  </tr>
                ))}
                {!tasks.length && <tr><td colSpan={6} className="px-2 py-2 text-muted">No records</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-muted">Completing a task does not close the lead; the lead stays open until its stage is closed.</p>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Admission Conversion */}
      <TabPanel id="admission" className="space-y-3">
        <Panel title="Admission conversion">
          {student ? (
            <p className="text-[13px]">Converted on {fmtDate(l.stage_dates?.enrolled)} — <Link href={`/students/${student.id}`} className="text-brand underline">{student.full_name} ({student.enrollment_no})</Link></p>
          ) : closed ? (
            <p className="text-[13px] text-muted">This lead is closed — not interested.</p>
          ) : (
            /* Saving opens the admission form with these details and the lead's name, mobile, email, city and course filled in. */
            <form action="/students/new">
              <input type="hidden" name="lead" value={l.id} />
              <FormGrid cols={3}>
                <QuickSelect label="Handled by" name="by" value={owner ?? ""} options={counsellors.map((c) => [c.full_name, c.full_name] as [string, string])} blank={owner ? false : "Me"} kind="counsellor" placeholder="Full name of the new person" />
                <SelectField label="Student category" name="category" value={details.category === "College" ? "college" : details.category === "Corporate" ? "corporate" : "normal"} options={[["normal", "Normal"], ["college", "College"], ["corporate", "Corporate"]]} />
                <TextField label="College / Company" name="org" value={details.org} />
                <TextField label="University / Employee ID" name="identity" />
                <TextField label="Joining date" name="joining" type="date" value={todayISO()} />
                <TextField label="Fee" name="fee" type="number" min={0} value={course?.fee ?? 90000} />
                <TextAreaField label="Notes" name="notes" wide="full" />
              </FormGrid>
              <FormActions note="Opens the admission form with these details filled in — nothing is typed twice.">
                <button className="btn-primary"><GraduationCap size={14} /> Save</button>
              </FormActions>
            </form>
          )}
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

      {/* ---------------------------------------------------------------- Edit Lead (opened by "Edit") */}
      <TabPanel id="details" className="space-y-3">
        <Panel title="Edit Lead">
          <AddLeadForm action={editLeadAction.bind(null, l.id)} lead={l} details={details} counsellors={counsellors} admin={admin} cols={3} />
        </Panel>
      </TabPanel>
    </RecordTabs>
  );
}
