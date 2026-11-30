import Link from "next/link";
import type { ReactNode } from "react";
import { DataGrid } from "@/components/data-grid";
import { CheckField, FormActions, FormGrid, FormGroup, RecordEditor, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { Kpi } from "@/components/student360";
import { Badge, Card, Empty, Stat } from "@/components/ui";
import { addDays, fmtDate, istDate, istDateTime } from "@/lib/format";
import type { LeadRepo } from "@/lib/leads";
import {
  LEAD_STAGES,
  OPEN_STAGES,
  PRIORITY_TONE,
  stageLabel,
  type Course,
  type DailyLeadReport,
  type Lead,
  type LeadActivity,
  type LeadAllocation,
  type LeadSettings,
  type LeadTask,
  type Staff,
  type StudentListItem,
} from "@/lib/types";
import { allocateAction, bulkUploadAction, completeTaskAction, generateReportAction, mergeDuplicateAction, restoreLeadAction, saveCounsellorAction, saveLeadSettingsAction } from "./actions";
import { AllocationFields, LeadCard, leadHref, pct, SOURCES, srcTone } from "./parts";

export interface Ctx {
  sp: Record<string, string | string[] | undefined>;
  admin: boolean;
  me: string;
  now: number;
  today: string;
  leads: Lead[];
  allLeads: Lead[];
  archived: Lead[];
  acts: LeadActivity[];
  tasks: LeadTask[];
  allocs: LeadAllocation[];
  staff: Staff[];
  counsellors: Staff[];
  students: StudentListItem[];
  courses: Course[];
  settings: LeadSettings;
  lr: LeadRepo;
  linkTo: (id: string) => string;
}

const isOpen = (l: Lead) => OPEN_STAGES.includes(l.stage);
const due = (t: LeadTask, now: number) => t.status === "pending" && t.due_at && Date.parse(t.due_at) < now;
const name = (c: Ctx, id: string) => c.allLeads.find((l) => l.id === id);

function LeadLink({ c, id }: { c: Ctx; id: string }) {
  const l = name(c, id);
  return l ? <Link href={leadHref(l.id)} className="font-medium text-navy hover:text-brand">{l.full_name}<div className="text-[11px] font-normal text-muted">{l.phone}</div></Link> : <span className="text-muted">—</span>;
}

function Pipeline({ c, leads }: { c: Ctx; leads: Lead[] }) {
  return (
    <div className="overflow-x-auto pb-2" data-testid="pipeline">
      <div className="grid min-w-[1100px] grid-cols-5 gap-2">
        {LEAD_STAGES.map((s) => {
          const col = leads.filter((l) => l.stage === s.key);
          return (
            <div key={s.key} className={`flex flex-col rounded-[5px] border border-t-4 border-line bg-slate-100/70 ${s.bar}`}>
              <div className={`px-2 py-1.5 text-[13px] font-semibold ${s.head}`}>{s.label} ({col.length})</div>
              <div className="max-h-[340px] flex-1 space-y-2 overflow-y-auto px-1.5 pb-1.5">
                {col.map((l) => <LeadCard key={l.id} l={l} href={c.linkTo(l.id)} now={c.now} />)}
                {!col.length && <p className="p-1 text-[11px] text-muted">No leads.</p>}
              </div>
              {c.admin && <Link href={`/leads?tab=allocation&stage=${s.key}#stage`} className="m-1.5 rounded-[5px] border border-line bg-white px-2 py-1 text-center text-[11px] font-medium text-navy hover:bg-slate-50">Allocate stage</Link>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ReportTable({ r }: { r: DailyLeadReport }) {
  const cols = ["allocated", "attended", "pending", "connected", "non_connected", "interested", "scheduled", "visited", "converted"] as const;
  const head = ["Allocated", "Attended", "Pending", "Connected", "Non-connected", "Interested", "Scheduled", "Visited", "Converted"];
  return (
    <table className="table">
      <thead><tr><th>Counsellor</th>{head.map((h) => <th key={h} className="text-right">{h}</th>)}</tr></thead>
      <tbody>
        {r.rows.map((x) => <tr key={x.name}><td className="font-medium">{x.name}</td>{cols.map((k) => <td key={k} className="text-right tabular-nums">{x[k]}</td>)}</tr>)}
        <tr className="bg-slate-50 font-semibold"><td>Total</td>{cols.map((k) => <td key={k} className="text-right tabular-nums">{r.total[k]}</td>)}</tr>
      </tbody>
    </table>
  );
}

function ReportKpis({ r }: { r: DailyLeadReport }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
      <Kpi label="Allocated" value={r.total.allocated} />
      <Kpi label="Attended" value={r.total.attended} />
      <Kpi label="Connected" value={r.total.connected} tone="green" />
      <Kpi label="Non-connected" value={r.total.non_connected} tone="red" />
      <Kpi label="Interested" value={r.total.interested} />
      <Kpi label="Visit scheduled" value={r.total.scheduled} />
      <Kpi label="Visited" value={r.total.visited} />
      <Kpi label="Converted" value={r.total.converted} tone="green" />
    </div>
  );
}

// ---------------------------------------------------------------- views ----
async function dashboard(c: Ctx) {
  const dup = c.admin ? (await c.lr.duplicateGroups()).length : 0;
  const myTasks = c.admin ? c.tasks : c.tasks.filter((t) => t.assigned_to === c.me);
  const todayF = myTasks.filter((t) => t.status === "pending" && t.due_at && istDate(t.due_at) === c.today).length;
  const overdue = myTasks.filter((t) => due(t, c.now)).length;
  const r = await c.lr.dailyReport(c.today);
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Link href="/leads?tab=all"><Kpi label="Total leads" value={c.leads.length} /></Link>
        <Link href="/leads?tab=allocation#unassigned"><Kpi label="Unassigned" value={c.leads.filter((l) => !l.assigned_to && isOpen(l)).length} tone="amber" /></Link>
        <Link href="/leads?tab=followups"><Kpi label="Today follow-ups" value={todayF} /></Link>
        <Link href="/leads?tab=followups"><Kpi label="Overdue" value={overdue} tone={overdue ? "red" : undefined} /></Link>
        {c.admin && <Link href="/leads?tab=duplicates"><Kpi label="Duplicates" value={dup} tone={dup ? "amber" : undefined} /></Link>}
        <Link href="/leads?tab=admissions"><Kpi label="Converted" value={c.leads.filter((l) => l.stage === "enrolled").length} tone="green" /></Link>
      </div>
      <Card title="Complete Lead Pipeline" className="mb-5" bodyClass="p-2"><Pipeline c={c} leads={c.leads} /></Card>
      <Card title={`Today's lead activity — ${fmtDate(c.today)}`} actions={<Link href="/leads?tab=report" className="text-xs underline">Daily report →</Link>} bodyClass="p-0 overflow-x-auto">
        <ReportTable r={r} />
        <div className="border-t border-line px-3 py-2 text-sm">Daily allocated lead completion: <b>{r.completion}%</b></div>
      </Card>
    </>
  );
}

function all(c: Ctx) {
  const q = typeof c.sp.q === "string" ? c.sp.q.trim().toLowerCase() : "";
  const f = (k: string) => (typeof c.sp[k] === "string" ? (c.sp[k] as string) : "");
  const shown = c.leads.filter(
    (l) =>
      (!f("source") || l.source === f("source")) &&
      (!f("stage") || l.stage === f("stage")) &&
      (!f("counsellor") || (f("counsellor") === "__none" ? !l.assigned_to : l.assigned_to === f("counsellor"))) &&
      (!q || [l.full_name, l.phone, l.email, l.lead_no].some((v) => v?.toLowerCase().includes(q))),
  );
  // Bulk allocation: the `ids` checkboxes sit in the grid, which sits inside the allocation form.
  const rows = (
    <div className="p-3">
      <DataGrid
        fileName="leads"
        minWidth="min-w-[72rem]"
        empty="No leads match."
        columns={[
          ...(c.admin ? [{ key: "sel", label: "" }] : []),
          { key: "no", label: "Lead ID" }, { key: "name", label: "Name" }, { key: "source", label: "Source" }, { key: "course", label: "Course" },
          { key: "stage", label: "Stage" }, { key: "counsellor", label: "Counsellor" }, { key: "priority", label: "Priority" },
          { key: "next", label: "Next follow-up" }, { key: "added", label: "Added" }, { key: "quick", label: "" },
        ]}
        rows={shown.map((l) => ({
          key: l.id,
          values: [
            ...(c.admin ? [""] : []),
            l.lead_no, `${l.full_name} ${l.phone ?? ""}`, l.source, l.course_code, stageLabel(l.stage), l.assigned_to ?? "Unassigned",
            l.priority ?? "normal", l.next_follow_up ?? "", l.created_at, "",
          ],
          cells: [
            ...(c.admin ? [<input key="sel" type="checkbox" name="ids" value={l.id} aria-label={`Select ${l.full_name}`} />] : []),
            <span key="no" className="font-mono text-xs">{l.lead_no}</span>,
            <span key="name"><Link href={leadHref(l.id)} className="font-medium text-navy hover:text-brand">{l.full_name}</Link><div className="text-[11px] text-muted">{l.phone}</div></span>,
            <Badge key="src" tone={srcTone(l.source)}>{l.source}</Badge>,
            l.course_code ?? "—",
            stageLabel(l.stage),
            l.assigned_to ?? <span key="u" className="text-amber-700">Unassigned</span>,
            l.priority && l.priority !== "normal" ? <Badge key="p" tone={PRIORITY_TONE[l.priority]}>{l.priority}</Badge> : "—",
            <span key="nf" className="whitespace-nowrap text-xs">{l.next_follow_up ? istDateTime(l.next_follow_up) : "—"}</span>,
            <span key="ad" className="whitespace-nowrap">{fmtDate(l.created_at)}</span>,
            <Link key="q" href={c.linkTo(l.id)} className="whitespace-nowrap text-[11px] text-muted hover:text-brand">Quick view</Link>,
          ],
        }))}
      />
    </div>
  );
  return (
    <>
      <form className="mb-3 flex flex-wrap gap-2">
        <input type="hidden" name="tab" value="all" />
        <input name="q" defaultValue={q} placeholder="Search name / mobile / email / lead ID" aria-label="Search leads" className="input max-w-xs" />
        <select name="stage" defaultValue={f("stage")} aria-label="Stage" className="input w-auto"><option value="">All stages</option>{LEAD_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
        <select name="source" defaultValue={f("source")} aria-label="Source" className="input w-auto"><option value="">All sources</option>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select>
        {c.admin && <select name="counsellor" defaultValue={f("counsellor")} aria-label="Counsellor" className="input w-auto"><option value="">All counsellors</option><option value="__none">Unassigned</option>{c.counsellors.map((s) => <option key={s.id}>{s.full_name}</option>)}</select>}
        <button className="btn-ghost">Filter</button>
        <span className="self-center text-xs text-muted">{shown.length} lead{shown.length === 1 ? "" : "s"}</span>
      </form>
      {c.admin ? (
        <form action={allocateAction}>
          <input type="hidden" name="mode" value="bulk" />
          <Card className="mb-3" bodyClass="p-4">
            <FormGroup title="Bulk allocation — tick leads below" first>
              <AllocationFields counsellors={c.counsellors} />
            </FormGroup>
            <FormActions><button className="btn-primary">Allocate selected</button></FormActions>
          </Card>
          <Card bodyClass="p-0 overflow-x-auto">{rows}</Card>
        </form>
      ) : <Card bodyClass="p-0 overflow-x-auto">{rows}</Card>}
    </>
  );
}

function pipeline(c: Ctx) {
  return <Pipeline c={c} leads={c.leads} />;
}

function allocation(c: Ctx) {
  const unassigned = c.leads.filter((l) => !l.assigned_to && isOpen(l));
  const stage = typeof c.sp.stage === "string" ? c.sp.stage : "lead";
  const open = c.leads.filter(isOpen);
  const load = (n: string) => c.tasks.filter((t) => t.assigned_to === n && t.status === "pending").length;
  return (
    <div className="space-y-5">
      <Card title="Counsellor load" bodyClass="p-3">
        <div className="flex flex-wrap gap-2">
          {c.counsellors.map((s) => {
            const n = load(s.full_name);
            const cap = s.lead_capacity ?? 30;
            return <div key={s.id} className="rounded-[5px] border border-line px-3 py-2 text-xs"><b className="text-navy">{s.full_name}</b> · {n} open tasks / capacity {cap}{n >= cap && <Badge tone="red">Full</Badge>}</div>;
          })}
        </div>
      </Card>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Individual allocation / reallocation" bodyClass="p-4">
          <form action={allocateAction}>
            <input type="hidden" name="mode" value="individual" />
            <FormGroup title="Lead" first>
              <FormGrid cols={1}>
                <SelectField label="Lead" name="ids" required blank="Choose a lead…">
                  {open.map((l) => <option key={l.id} value={l.id}>{l.full_name} · {l.phone} · {stageLabel(l.stage)} · {l.assigned_to ?? "Unassigned"}</option>)}
                </SelectField>
              </FormGrid>
            </FormGroup>
            <FormGroup title="Allocation">
              <AllocationFields counsellors={c.counsellors} roundRobin={false} compact />
            </FormGroup>
            <FormActions><button className="btn-primary">Allocate lead</button></FormActions>
          </form>
        </Card>
        <Card title="Allocate entire pipeline stage" bodyClass="p-4">
          <form id="stage" action={allocateAction}>
            <input type="hidden" name="mode" value="stage" />
            <FormGroup title="Stage" first>
              <FormGrid cols={2}>
                <SelectField label="Stage" name="stage" value={stage} options={LEAD_STAGES.map((s) => [s.key, `${s.label} (${c.leads.filter((l) => l.stage === s.key).length})`] as const)} />
                <CheckField label="Only leads not yet allocated" name="only_unassigned" checked />
              </FormGrid>
            </FormGroup>
            <FormGroup title="Allocation">
              <AllocationFields counsellors={c.counsellors} compact />
            </FormGroup>
            <FormActions><button className="btn-primary">Allocate stage</button></FormActions>
          </form>
        </Card>
      </div>
      <form id="unassigned" action={allocateAction}>
        <input type="hidden" name="mode" value="bulk" />
        <Card title={`Unassigned leads (${unassigned.length})`} bodyClass="p-0 overflow-x-auto">
          <div className="border-b border-line p-4">
            <FormGroup title="Allocate the ticked leads" first>
              <AllocationFields counsellors={c.counsellors} />
            </FormGroup>
            <FormActions><button className="btn-primary">Allocate selected</button></FormActions>
          </div>
          <div className="p-3">
            <DataGrid
              fileName="unassigned-leads"
              empty="Every open lead is allocated."
              columns={[{ key: "sel", label: "" }, { key: "lead", label: "Lead" }, { key: "source", label: "Source" }, { key: "stage", label: "Stage" }, { key: "added", label: "Added" }]}
              rows={unassigned.map((l) => ({
                key: l.id,
                values: ["", `${l.full_name} ${l.phone ?? ""}`, l.source, stageLabel(l.stage), l.created_at],
                cells: [
                  <input key="sel" type="checkbox" name="ids" value={l.id} defaultChecked aria-label={`Select ${l.full_name}`} />,
                  <LeadLink key="l" c={c} id={l.id} />,
                  l.source,
                  stageLabel(l.stage),
                  fmtDate(l.created_at),
                ],
              }))}
            />
          </div>
        </Card>
      </form>
      <p className="text-xs text-muted">Allocation instructions, deadline and priority are shown to the counsellor on the lead and as a task in their workspace. See <Link href="/leads?tab=history" className="underline">Allocation History</Link>.</p>
    </div>
  );
}

async function workspace(c: Ctx) {
  const mine = c.allLeads.filter((l) => l.assigned_to === c.me);
  const tasks = c.tasks.filter((t) => t.assigned_to === c.me);
  const pending = tasks.filter((t) => t.status === "pending");
  const overdue = pending.filter((t) => due(t, c.now));
  const todays = pending.filter((t) => t.due_at && istDate(t.due_at) === c.today);
  const completed = tasks.filter((t) => t.status === "completed" && t.completed_at && istDate(t.completed_at) === c.today);
  const newly = mine.filter((l) => l.allocated_at && c.now - Date.parse(l.allocated_at) < 86_400_000 && !c.acts.some((a) => a.lead_id === l.id && a.by_name === c.me && a.kind === "follow_up" && a.created_at >= l.allocated_at!));
  const visits = mine.filter((l) => l.stage === "visit_scheduled" && l.next_follow_up && Date.parse(l.next_follow_up) - c.now < 2 * 86_400_000 && Date.parse(l.next_follow_up) > c.now);
  const missed = mine.filter((l) => isOpen(l) && l.next_follow_up && Date.parse(l.next_follow_up) < c.now);
  const r = await c.lr.dailyReport(c.today);
  const myRow = r.rows.find((x) => x.name === c.me);
  const notes = [
    ...newly.map((l) => ({ k: `n-${l.id}`, tone: "blue" as const, text: `New allocation: ${l.full_name}${l.allocation_note ? ` — ${l.allocation_note}` : ""}`, id: l.id })),
    ...visits.map((l) => ({ k: `v-${l.id}`, tone: "amber" as const, text: `Upcoming visit: ${l.full_name} · ${istDateTime(l.next_follow_up)}`, id: l.id })),
    ...missed.map((l) => ({ k: `m-${l.id}`, tone: "red" as const, text: `Missed follow-up: ${l.full_name} (was due ${istDateTime(l.next_follow_up)})`, id: l.id })),
    ...overdue.map((t) => ({ k: `o-${t.id}`, tone: "red" as const, text: `Overdue task: ${t.title} — ${name(c, t.lead_id)?.full_name ?? ""}`, id: t.lead_id })),
  ];
  const taskTable = (list: LeadTask[], done = false) => (
    <table className="table">
      <thead><tr><th>Lead</th><th>Task</th><th>Due</th><th>{done ? "Remarks" : "Action"}</th></tr></thead>
      <tbody>
        {list.map((t) => (
          <tr key={t.id} className={due(t, c.now) ? "bg-red-50" : ""}>
            <td><LeadLink c={c} id={t.lead_id} /></td>
            <td className="text-xs">{t.title}{t.priority !== "normal" && <> <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge></>}</td>
            <td className="whitespace-nowrap text-xs">{t.due_at ? istDateTime(t.due_at) : "—"}</td>
            <td className="text-xs">
              {done ? t.remarks : (
                <div className="flex flex-wrap items-center gap-1">
                  <Link href={leadHref(t.lead_id, "followup")} className="btn-navy px-2 py-1 text-[11px]">Follow up</Link>
                  <form action={completeTaskAction.bind(null, t.id)} className="flex items-center gap-1">
                    <input type="hidden" name="back" value="/leads?tab=workspace" />
                    <input name="remarks" placeholder="Task remark" aria-label="Task remark" className="input w-28 py-1 text-[11px]" />
                    <button className="rounded-[5px] border border-line px-2 py-1 text-[11px]">Done</button>
                  </form>
                </div>
              )}
            </td>
          </tr>
        ))}
        {!list.length && <tr><td colSpan={4} className="text-center text-muted">Nothing here.</td></tr>}
      </tbody>
    </table>
  );
  return (
    <div className="space-y-5">
      {c.admin && (
        <form className="flex flex-wrap items-center gap-2 text-xs">
          <input type="hidden" name="tab" value="workspace" />
          <span className="text-muted">View workspace of</span>
          <select name="as" defaultValue={c.me} aria-label="Counsellor" className="input w-auto py-1">{c.counsellors.map((s) => <option key={s.id}>{s.full_name}</option>)}</select>
          <button className="btn-ghost py-1">Open</button>
        </form>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="My assigned leads" value={mine.filter(isOpen).length} />
        <Kpi label="Newly allocated" value={newly.length} tone={newly.length ? "amber" : undefined} />
        <Kpi label="Today's follow-ups" value={todays.length} />
        <Kpi label="Pending tasks" value={pending.length} />
        <Kpi label="Overdue tasks" value={overdue.length} tone={overdue.length ? "red" : undefined} />
        <Kpi label="Completed today" value={completed.length} tone="green" />
      </div>
      <Card title={`Notifications (${notes.length})`} bodyClass="p-3">
        {notes.length ? <ul className="space-y-1.5">{notes.map((n) => <li key={n.k} className={`rounded-r-[5px] border-l-4 px-2 py-1 text-[13px] ${n.tone === "red" ? "border-red-600 bg-red-50" : n.tone === "amber" ? "border-amber-500 bg-amber-50" : "border-sky-600 bg-sky-50"}`}><Link href={leadHref(n.id)} className="hover:underline">{n.text}</Link></li>)}</ul> : <Empty>No notifications.</Empty>}
      </Card>
      <Card title={`Today's follow-ups & pending tasks (${pending.length})`} bodyClass="p-0 overflow-x-auto">{taskTable([...overdue, ...pending.filter((t) => !overdue.includes(t))])}</Card>
      <Card title="My pipeline" bodyClass="p-2"><Pipeline c={c} leads={mine} /></Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`Completed tasks today (${completed.length})`} bodyClass="p-0 overflow-x-auto">{taskTable(completed, true)}</Card>
        <Card title="My daily performance" bodyClass="p-3">
          {myRow ? (
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              {(["allocated", "attended", "pending", "connected", "non_connected", "interested", "scheduled", "visited", "converted"] as const).map((k) => (
                <div key={k} className="rounded-[5px] border border-line p-2"><div className="text-muted capitalize">{k.replace("_", "-")}</div><div className="text-lg font-semibold text-navy">{myRow[k]}</div></div>
              ))}
            </div>
          ) : <Empty>No activity recorded today.</Empty>}
        </Card>
      </div>
    </div>
  );
}

function followups(c: Ctx) {
  const list = c.tasks.filter((t) => t.status === "pending" && (c.admin || t.assigned_to === c.me)).sort((a, b) => (a.due_at ?? "9").localeCompare(b.due_at ?? "9"));
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Open follow-ups" value={list.length} />
        <Stat label="Overdue" value={list.filter((t) => due(t, c.now)).length} tone={list.some((t) => due(t, c.now)) ? "red" : "navy"} />
        <Stat label="Due today" value={list.filter((t) => t.due_at && istDate(t.due_at) === c.today).length} tone="amber" />
        <Stat label="No date" value={list.filter((t) => !t.due_at).length} />
      </div>
      <Card title={`Follow-up management (${list.length} open)`} bodyClass="p-3">
        <DataGrid
          fileName="follow-ups"
          minWidth="min-w-[56rem]"
          empty="No open follow-ups."
          columns={[{ key: "due", label: "Due" }, { key: "lead", label: "Lead" }, { key: "stage", label: "Stage" }, { key: "action", label: "Next action" }, { key: "counsellor", label: "Counsellor" }, { key: "go", label: "" }]}
          rows={list.map((t) => {
            const l = name(c, t.lead_id);
            return {
              key: t.id,
              className: due(t, c.now) ? "bg-red-50" : "",
              values: [t.due_at ?? "", l ? `${l.full_name} ${l.phone ?? ""}` : "", l ? stageLabel(l.stage) : "", t.title, t.assigned_to, ""],
              cells: [
                <span key="d" className="whitespace-nowrap text-xs">{t.due_at ? istDateTime(t.due_at) : "No date"}{due(t, c.now) && <div className="font-medium text-red-600">Overdue</div>}</span>,
                <LeadLink key="l" c={c} id={t.lead_id} />,
                <span key="s" className="text-xs">{l ? stageLabel(l.stage) : "—"}</span>,
                <span key="a" className="text-xs">{t.title}</span>,
                <span key="c" className="text-xs">{t.assigned_to}</span>,
                <Link key="g" href={leadHref(t.lead_id, "followup")} className="text-xs font-medium text-brand underline">Complete</Link>,
              ],
            };
          })}
        />
      </Card>
    </>
  );
}

async function report(c: Ctx) {
  const date = typeof c.sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.sp.date) ? c.sp.date : c.today;
  const r = await c.lr.dailyReport(date);
  const view = c.admin ? r : { ...r, rows: r.rows.filter((x) => x.name === c.me) };
  const register = c.acts.filter((a) => istDate(a.created_at) === date && (c.admin || a.by_name === c.me));
  const saved = c.admin ? await c.lr.savedReports() : [];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form className="flex items-end gap-2">
          <input type="hidden" name="tab" value="report" />
          <label className="text-[11px] text-muted">Report date<input name="date" type="date" defaultValue={date} max={c.today} className="input mt-0.5 py-1.5" /></label>
          <button className="btn-ghost">Show</button>
        </form>
        {c.admin && (
          <div className="flex flex-wrap gap-2">
            <form action={generateReportAction}><input type="hidden" name="date" value={date} /><button className="btn-navy">Generate &amp; save report</button></form>
            <a href={`/api/export/lead-report?date=${date}`} className="btn-ghost">Export report (CSV)</a>
          </div>
        )}
      </div>
      <h2 className="text-lg font-semibold text-navy">Daily Lead Management Report · {fmtDate(date)}</h2>
      <ReportKpis r={view} />
      <Card title="Counsellor-wise report" bodyClass="p-0 overflow-x-auto">
        <ReportTable r={view} />
        <div className="border-t border-line px-3 py-2 text-sm">Daily allocated lead completion: <b>{c.admin ? r.completion : pct(view.rows[0]?.attended ?? 0, view.rows[0]?.allocated ?? 0)}%</b> <span className="text-xs text-muted">(allocated vs attended)</span></div>
      </Card>
      <Card title={`Detailed activity register (${register.length})`} bodyClass="p-3">
        <DataGrid
          fileName={`lead-activity-${date}`}
          minWidth="min-w-[52rem]"
          empty="No activity on this date."
          columns={[{ key: "time", label: "Time" }, { key: "staff", label: "Staff" }, { key: "lead", label: "Lead" }, { key: "activity", label: "Activity" }, { key: "outcome", label: "Outcome" }]}
          rows={register.map((a) => ({
            key: a.id,
            values: [istDateTime(a.created_at).slice(11), a.by_name ?? "System", name(c, a.lead_id)?.full_name, `${a.kind.replace("_", "-")} — ${a.summary}`, a.outcome ? stageLabel(a.outcome) : ""],
            cells: [
              <span key="t" className="whitespace-nowrap text-xs">{istDateTime(a.created_at).slice(11)}</span>,
              <span key="s" className="text-xs">{a.by_name ?? "System"}</span>,
              <LeadLink key="l" c={c} id={a.lead_id} />,
              <span key="a" className="text-xs"><b className="capitalize">{a.kind.replace("_", "-")}</b> — {a.summary}</span>,
              <span key="o" className="text-xs">{a.outcome ? stageLabel(a.outcome) : "—"}</span>,
            ],
          }))}
        />
      </Card>
      {c.admin && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Automatic report to Super Admin" bodyClass="p-3">
            <form action={saveLeadSettingsAction}>
              <FormGroup title="Schedule" first>
                <FormGrid cols={2}>
                  <TextField label="Send at (IST)" name="report_time" type="time" value={c.settings.report_time} />
                  <TextField label="Email to" name="report_email" type="email" value={c.settings.report_email ?? ""} placeholder="e.g. superadmin@…" />
                </FormGrid>
              </FormGroup>
              <p className="mt-2 text-[11px] text-muted">The report is generated automatically every day after this time and saved below; it is emailed when email sending is configured.</p>
              <FormActions><button className="btn-primary">Save</button></FormActions>
            </form>
          </Card>
          <Card title="Saved daily reports" bodyClass="p-3">
            <DataGrid
              fileName="saved-lead-reports"
              empty="No saved reports yet."
              columns={[{ key: "date", label: "Date" }, { key: "alloc", label: "Allocated", align: "right" }, { key: "att", label: "Attended", align: "right" }, { key: "conv", label: "Converted", align: "right" }, { key: "comp", label: "Completion", align: "right" }]}
              rows={saved.map((s) => ({
                key: s.report_date,
                values: [s.report_date, s.data.total.allocated, s.data.total.attended, s.data.total.converted, `${s.data.completion}%`],
                cells: [
                  <Link key="d" href={`/leads?tab=report&date=${s.report_date}`} className="text-navy underline">{fmtDate(s.report_date)}</Link>,
                  s.data.total.allocated, s.data.total.attended, s.data.total.converted, `${s.data.completion}%`,
                ],
              }))}
            />
          </Card>
        </div>
      )}
    </div>
  );
}

function calendar(c: Ctx) {
  const days = Array.from({ length: 14 }, (_, i) => addDays(c.today, i));
  const tasks = c.tasks.filter((t) => t.status === "pending" && t.due_at && (c.admin || t.assigned_to === c.me));
  const overdue = tasks.filter((t) => istDate(t.due_at!) < c.today);
  return (
    <div className="space-y-3">
      {overdue.length > 0 && <Card title={`Overdue (${overdue.length})`} bodyClass="p-3"><ul className="space-y-1 text-[13px]">{overdue.map((t) => <li key={t.id} className="text-red-700"><LeadLink c={c} id={t.lead_id} /> — {t.title} · {istDateTime(t.due_at)}</li>)}</ul></Card>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
        {days.map((d) => {
          const list = tasks.filter((t) => istDate(t.due_at!) === d);
          return (
            <div key={d} className={`min-h-28 rounded-[5px] border border-line bg-white p-2 ${d === c.today ? "ring-2 ring-brand/30" : ""}`}>
              <div className="text-[11px] font-semibold text-navy">{fmtDate(d)}</div>
              <ul className="mt-1 space-y-1">
                {list.map((t) => {
                  const l = name(c, t.lead_id);
                  return <li key={t.id} className={`rounded px-1.5 py-1 text-[11px] ${l?.stage === "visit_scheduled" ? "bg-orange-50 text-orange-900" : "bg-sky-50 text-sky-900"}`}><Link href={leadHref(t.lead_id)} className="hover:underline"><b>{istDateTime(t.due_at).slice(11)}</b> {l?.full_name}{l?.stage === "visit_scheduled" ? " · Visit" : ""}</Link><div className="text-muted">{t.assigned_to}</div></li>;
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function upload(c: Ctx) {
  return (
    <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
      <Card title="Bulk lead upload" bodyClass="p-4">
        <form action={bulkUploadAction}>
          <FormGroup title="Lead rows" first>
            <FormGrid cols={2}>
              <div>
                <label className="label" htmlFor="lead-upload-file">Excel sheet saved as CSV (max 2 MB, 2,000 rows)</label>
                <input id="lead-upload-file" name="file" type="file" accept=".csv,text/csv" className="input" />
              </div>
              <SelectField label="Default source" name="source" value="Bulk upload" options={SOURCES} />
              <TextAreaField label="…or paste rows (first line = header)" name="csv" rows={6} className="font-mono text-xs" placeholder={"name,phone,email,city,source,course,remarks\nRohit Gupta,9876543210,rohit@example.com,Bengaluru,Website,DV,Weekend batch"} />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Allocate the new leads (optional)">
            <AllocationFields counsellors={c.counsellors} />
            <p className="mt-1 text-[11px] text-muted">Leave Counsellor empty to keep them unassigned.</p>
          </FormGroup>
          <FormActions><button className="btn-primary">Upload leads</button></FormActions>
        </form>
      </Card>
      <Card title="How duplicates are removed" bodyClass="p-4 text-sm">
        <ul className="list-disc space-y-1 pl-5 text-[13px]">
          <li>Columns: <b>name</b> and <b>phone</b> are required; email, city, source, course and remarks are optional.</li>
          <li>Mobile numbers are compared on their last 10 digits.</li>
          <li>Rows repeating a number in the same file are skipped.</li>
          <li>Numbers already used by a lead or a registered student are skipped.</li>
          <li>Rows without a name or a 10-digit mobile are skipped.</li>
        </ul>
        <Link href="/api/export/lead-template" prefetch={false} className="mt-3 inline-block text-xs font-medium text-brand underline">Download the CSV template</Link>
      </Card>
    </div>
  );
}

async function duplicates(c: Ctx) {
  const groups = await c.lr.duplicateGroups();
  return (
    <Card title={`Duplicate management (${groups.length})`} bodyClass="p-3">
      <DataGrid
        fileName="duplicate-leads"
        minWidth="min-w-[52rem]"
        empty="No duplicates found."
        columns={[{ key: "phone", label: "Mobile" }, { key: "leads", label: "Leads with this number" }, { key: "student", label: "Registered student" }, { key: "act", label: "Action" }]}
        rows={groups.map((g) => ({
          key: g.phone,
          values: [g.phone, g.leads.map((l) => `${l.full_name} ${l.lead_no ?? ""}`).join(" · "), g.student ? `${g.student.full_name} ${g.student.enrollment_no}` : "", ""],
          cells: [
            <span key="p" className="font-mono text-xs">{g.phone}</span>,
            <ul key="l" className="space-y-1">{g.leads.map((l, i) => <li key={l.id} className="text-xs"><Link href={leadHref(l.id)} className="font-medium text-navy underline">{l.full_name}</Link> · {l.lead_no} · {stageLabel(l.stage)} · {l.assigned_to ?? "Unassigned"} {i === 0 && <Badge tone="green">Original</Badge>}</li>)}</ul>,
            <span key="s" className="text-xs">{g.student ? <Link href={`/students/${g.student.id}`} className="text-brand underline">{g.student.full_name} ({g.student.enrollment_no})</Link> : "—"}</span>,
            <div key="a" className="flex flex-col gap-1">
              {g.leads.slice(1).map((d) => <form key={d.id} action={mergeDuplicateAction.bind(null, d.id, g.leads[0].id)}><button className="rounded-[5px] border border-line px-2 py-1 text-[11px] hover:bg-slate-50">Merge {d.lead_no} into original</button></form>)}
              {g.student && g.leads.length === 1 && <span className="text-[11px] text-muted">Already a student — archive the lead from its details.</span>}
            </div>,
          ],
        }))}
      />
    </Card>
  );
}

function counsellors(c: Ctx) {
  const active = c.staff.filter((s) => s.active !== false);
  return (
    <Card title="Counsellor management" bodyClass="p-0 overflow-x-auto">
      <div className="p-3">
        <DataGrid
          fileName="counsellors"
          columns={[{ key: "staff", label: "Staff" }, { key: "role", label: "Role" }, { key: "open", label: "Open leads", align: "right" }, { key: "tasks", label: "Pending tasks", align: "right" }, { key: "conv", label: "Converted", align: "right" }]}
          rows={c.staff.map((s) => {
            const mine = c.allLeads.filter((l) => l.assigned_to === s.full_name);
            const open = mine.filter(isOpen).length;
            const pending = c.tasks.filter((t) => t.assigned_to === s.full_name && t.status === "pending").length;
            const conv = mine.filter((l) => l.stage === "enrolled").length;
            return {
              key: s.id,
              className: s.active === false ? "text-muted" : "",
              values: [s.full_name, [s.designation, s.counsellor ? "Counsellor" : null, s.active === false ? "Deactivated" : null].filter(Boolean).join(" · "), open, pending, conv],
              cells: [
                <div key="n" className="font-medium text-navy">{s.full_name}</div>,
                <span key="r" className="text-[11px] text-muted">{s.designation ?? "—"} {s.active === false && <Badge tone="slate">Deactivated</Badge>}</span>,
                open, pending, conv,
              ],
            };
          })}
        />
      </div>
      <div className="border-t border-line p-4">
        <FormGroup title="Counsellor settings" first>
          {c.staff.map((s) => (
            <RecordEditor key={s.id} title={s.full_name} meta={[s.designation, s.counsellor ? "Counsellor" : null, `Capacity ${s.lead_capacity ?? 30}`].filter(Boolean).join(" · ")} badge={s.active === false ? <Badge tone="slate">Deactivated</Badge> : undefined}>
              <form action={saveCounsellorAction.bind(null, s.id)}>
                <FormGroup title="Allocation settings" first>
                  <FormGrid cols={4}>
                    <CheckField label="Counsellor" name="counsellor" checked={Boolean(s.counsellor)} />
                    <CheckField label="Active" name="active" checked={s.active !== false} />
                    <TextField label="Capacity" name="lead_capacity" type="number" min={1} max={500} value={s.lead_capacity ?? 30} />
                    <SelectField label="On deactivation move open leads to" name="move_to" blank="On deactivation keep leads" options={active.filter((x) => x.id !== s.id).map((x) => [x.full_name, `Move open leads to ${x.full_name}`] as const)} />
                  </FormGrid>
                </FormGroup>
                <FormActions><button className="btn-primary">Save</button></FormActions>
              </form>
            </RecordEditor>
          ))}
        </FormGroup>
      </div>
      <p className="border-t border-line px-3 py-2 text-[11px] text-muted">Deactivated staff keep all their history; they just stop receiving allocations. Staff log in with their own account, and every action is recorded under their name.</p>
    </Card>
  );
}

function admissions(c: Ctx) {
  const pending = c.leads.filter((l) => ["visited", "admission_pending"].includes(l.stage));
  const done = c.leads.filter((l) => l.stage === "enrolled");
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Card title={`Ready for admission (${pending.length})`} bodyClass="p-3">
        <DataGrid
          fileName="ready-for-admission"
          empty="No leads waiting for admission."
          columns={[{ key: "lead", label: "Lead" }, { key: "stage", label: "Stage" }, { key: "course", label: "Course" }, { key: "counsellor", label: "Counsellor" }, { key: "go", label: "" }]}
          rows={pending.map((l) => ({
            key: l.id,
            values: [`${l.full_name} ${l.phone ?? ""}`, stageLabel(l.stage), l.course_code, l.assigned_to, ""],
            cells: [
              <LeadLink key="l" c={c} id={l.id} />,
              <span key="s" className="text-xs">{stageLabel(l.stage)}</span>,
              l.course_code ?? "—",
              <span key="c" className="text-xs">{l.assigned_to ?? "—"}</span>,
              <Link key="g" href={`/students/new?lead=${l.id}`} className="btn bg-orange-500 px-2 py-1 text-xs text-white">Convert to admission</Link>,
            ],
          }))}
        />
      </Card>
      <Card title={`Converted (${done.length})`} bodyClass="p-3">
        <DataGrid
          fileName="converted-leads"
          empty="No conversions yet."
          columns={[{ key: "lead", label: "Lead" }, { key: "source", label: "Source" }, { key: "dates", label: "Lead → Converted" }, { key: "student", label: "Student" }]}
          rows={done.map((l) => {
            const no = l.student_id ? c.students.find((s) => s.id === l.student_id)?.enrollment_no : undefined;
            return {
              key: l.id,
              values: [l.full_name, l.source, `${l.stage_dates.lead ?? ""} → ${l.stage_dates.enrolled ?? ""}`, no ?? ""],
              cells: [
                <Link key="l" href={leadHref(l.id)} className="font-medium text-navy hover:text-brand">{l.full_name}</Link>,
                l.source,
                <span key="d" className="text-xs">{fmtDate(l.stage_dates.lead)} → {fmtDate(l.stage_dates.enrolled)}</span>,
                l.student_id ? <Link key="s" href={`/students/${l.student_id}`} className="text-brand hover:underline">{no ?? "Open"}</Link> : "—",
              ],
            };
          })}
        />
      </Card>
      <p className="text-xs text-muted xl:col-span-2">Converting opens the admission form with the lead&apos;s name, mobile, email, city and course already filled in — nothing is typed twice.</p>
    </div>
  );
}

function analytics(c: Ctx) {
  const L = c.allLeads;
  const reached = (k: string) => L.filter((l) => l.stage_dates?.[k] || l.stage === k).length;
  const funnel = ["lead", "connected", "interested", "visit_scheduled", "visited", "admission_pending", "enrolled"];
  return (
    <div className="space-y-5">
      <Card title="Stage funnel" bodyClass="p-3">
        <div className="space-y-1.5">
          {funnel.map((k) => {
            const n = k === "lead" ? L.length : reached(k);
            return <div key={k} className="flex items-center gap-2 text-xs"><span className="w-32 shrink-0">{stageLabel(k)}</span><div className="h-4 flex-1 rounded bg-slate-100"><div className="h-4 rounded bg-brand" style={{ width: `${pct(n, L.length)}%` }} /></div><span className="w-20 text-right tabular-nums">{n} · {pct(n, L.length)}%</span></div>;
          })}
        </div>
      </Card>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Source analysis" bodyClass="p-3">
          <DataGrid
            fileName="lead-sources"
            columns={[{ key: "src", label: "Source" }, { key: "n", label: "Leads", align: "right" }, { key: "int", label: "Interested", align: "right" }, { key: "vis", label: "Visited", align: "right" }, { key: "conv", label: "Converted", align: "right" }, { key: "pct", label: "Conversion", align: "right" }]}
            rows={[...new Set(L.map((l) => l.source))].map((src) => {
              const ls = L.filter((l) => l.source === src);
              const enr = ls.filter((l) => l.stage === "enrolled").length;
              const vals = [src, ls.length, ls.filter((l) => l.stage_dates?.interested).length, ls.filter((l) => l.stage_dates?.visited).length, enr, `${pct(enr, ls.length)}%`];
              return { key: src, values: vals, cells: [<Badge key="s" tone={srcTone(src)}>{src}</Badge>, ...vals.slice(1)] };
            })}
          />
        </Card>
        <Card title="Counsellor conversion" bodyClass="p-3">
          <DataGrid
            fileName="counsellor-conversion"
            columns={[{ key: "c", label: "Counsellor" }, { key: "n", label: "Leads", align: "right" }, { key: "fu", label: "Follow-ups done", align: "right" }, { key: "vis", label: "Visited", align: "right" }, { key: "conv", label: "Converted", align: "right" }, { key: "pct", label: "Conversion", align: "right" }]}
            rows={c.staff.flatMap((s) => {
              const ls = L.filter((l) => l.assigned_to === s.full_name);
              if (!ls.length) return [];
              const enr = ls.filter((l) => l.stage === "enrolled").length;
              const vals = [s.full_name, ls.length, c.acts.filter((a) => a.by_name === s.full_name && a.kind === "follow_up").length, ls.filter((l) => l.stage_dates?.visited).length, enr, `${pct(enr, ls.length)}%`];
              return [{ key: s.id, values: vals, cells: vals }];
            })}
          />
        </Card>
      </div>
    </div>
  );
}

function history(c: Ctx) {
  return (
    <Card title={`Allocation history (${c.allocs.length})`} bodyClass="p-3">
      <DataGrid
        fileName="allocation-history"
        minWidth="min-w-[64rem]"
        empty="No allocations yet."
        columns={[{ key: "when", label: "When" }, { key: "lead", label: "Lead" }, { key: "fromto", label: "From → To" }, { key: "mode", label: "Type" }, { key: "dl", label: "Deadline · priority" }, { key: "ins", label: "Instructions" }, { key: "by", label: "By" }]}
        rows={c.allocs.slice(0, 300).map((a) => ({
          key: a.id,
          values: [a.created_at, name(c, a.lead_id)?.full_name, `${a.from_staff ? `${a.from_staff} → ` : ""}${a.to_staff}`, a.mode, `${a.deadline ?? ""} ${a.priority}`, a.instructions, a.allocated_by],
          cells: [
            <span key="w" className="whitespace-nowrap text-xs">{istDateTime(a.created_at)}</span>,
            <LeadLink key="l" c={c} id={a.lead_id} />,
            <span key="f" className="text-xs">{a.from_staff ? `${a.from_staff} → ` : ""}<b>{a.to_staff}</b></span>,
            <span key="m" className="text-xs capitalize">{a.mode}</span>,
            <span key="d" className="text-xs">{a.deadline ? istDateTime(a.deadline) : "—"} · <Badge tone={PRIORITY_TONE[a.priority]}>{a.priority}</Badge></span>,
            <span key="i" className="text-xs">{a.instructions ?? "—"}</span>,
            <span key="b" className="text-xs">{a.allocated_by}</span>,
          ],
        }))}
      />
    </Card>
  );
}

function audit(c: Ctx) {
  const who = typeof c.sp.staff === "string" ? c.sp.staff : "";
  const list = c.acts.filter((a) => !who || a.by_name === who).slice(0, 400);
  const names = [...new Set(c.acts.map((a) => a.by_name).filter(Boolean))] as string[];
  return (
    <>
      <form className="mb-3 flex gap-2">
        <input type="hidden" name="tab" value="audit" />
        <select name="staff" defaultValue={who} aria-label="Staff" className="input w-auto"><option value="">Everyone</option>{names.map((n) => <option key={n}>{n}</option>)}</select>
        <button className="btn-ghost">Filter</button>
      </form>
      <Card title={`Audit trail — every lead action with who did it (${list.length})`} bodyClass="p-3">
        <DataGrid
          fileName="lead-audit"
          minWidth="min-w-[56rem]"
          empty="No lead actions recorded."
          columns={[{ key: "when", label: "When" }, { key: "staff", label: "Staff" }, { key: "lead", label: "Lead" }, { key: "action", label: "Action" }, { key: "details", label: "Details" }]}
          rows={list.map((a) => {
            const details = `${a.summary}${a.outcome ? ` (${stageLabel(a.outcome)})` : ""}`;
            return {
              key: a.id,
              values: [a.created_at, a.by_name ?? "System", name(c, a.lead_id)?.full_name, a.kind.replace("_", "-"), details],
              cells: [
                <span key="w" className="whitespace-nowrap text-xs">{istDateTime(a.created_at)}</span>,
                <span key="s" className="text-xs">{a.by_name ?? "System"}</span>,
                <LeadLink key="l" c={c} id={a.lead_id} />,
                <span key="a" className="text-xs capitalize">{a.kind.replace("_", "-")}</span>,
                <span key="d" className="text-xs">{details}</span>,
              ],
            };
          })}
        />
      </Card>
    </>
  );
}

function archive(c: Ctx) {
  return (
    <Card title={`Archived leads (${c.archived.length})`} bodyClass="p-3">
      <DataGrid
        fileName="archived-leads"
        minWidth="min-w-[48rem]"
        empty="Nothing archived. History is never deleted — archived leads keep all their conversations."
        columns={[{ key: "lead", label: "Lead" }, { key: "stage", label: "Stage" }, { key: "archived", label: "Archived" }, { key: "reason", label: "Reason" }, { key: "act", label: "" }]}
        rows={c.archived.map((l) => ({
          key: l.id,
          values: [`${l.full_name} ${l.lead_no ?? ""} ${l.phone ?? ""}`, stageLabel(l.stage), l.archived_at ?? "", `${l.archive_reason ?? ""}${l.duplicate_of ? " Duplicate of original" : ""}`, ""],
          cells: [
            <span key="l"><Link href={leadHref(l.id)} className="font-medium text-navy hover:text-brand">{l.full_name}</Link><div className="text-[11px] text-muted">{l.lead_no} · {l.phone}</div></span>,
            <span key="s" className="text-xs">{stageLabel(l.stage)}</span>,
            <span key="a" className="text-xs">{fmtDate(l.archived_at)}</span>,
            <span key="r" className="text-xs">{l.archive_reason ?? "—"}{l.duplicate_of && <div className="text-muted">Duplicate of <Link href={leadHref(l.duplicate_of)} className="underline">original</Link></div>}</span>,
            <form key="f" action={restoreLeadAction.bind(null, l.id)}><button className="text-xs font-medium text-brand underline">Restore</button></form>,
          ],
        }))}
      />
    </Card>
  );
}

export const TAB_VIEWS: Record<string, (c: Ctx) => ReactNode | Promise<ReactNode>> = {
  dashboard, all, pipeline, allocation, workspace, followups, report, calendar, upload, duplicates, counsellors, admissions, analytics, history, audit, archive,
};
