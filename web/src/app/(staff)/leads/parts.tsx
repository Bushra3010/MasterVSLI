import Link from "@/components/link";
import { QuickSelect } from "@/components/quick-select";
import { GraduationCap, MessageCircle, Phone, X } from "lucide-react";
import { CheckField, FormActions, FormGrid, FormGroup, FormSection, RecordHeader, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { Badge, Empty } from "@/components/ui";
import { fmtDate, istDateTime, todayISO } from "@/lib/format";
import { waNumber } from "@/lib/messaging";
import { FOLLOW_UP_OUTCOMES, LEAD_PRIORITIES, LEAD_STAGES, PRIORITY_TONE, stageLabel, type Lead, type LeadActivity, type LeadAllocation, type LeadTask, type Staff } from "@/lib/types";
import { moveLeadAction, updateLeadAction } from "../crm-actions";
import { DataGrid } from "@/components/data-grid";
import { lastContact } from "@/lib/leads";
import { addLeadAction, allocateAction, archiveLeadAction, feeAction, followUpAction, visitAction } from "./actions";

export const SOURCES = ["Website", "WhatsApp", "Referral", "Instagram", "Google", "Walk-in", "Manual call", "College / TPO", "Bulk upload"];
export const srcTone = (s: string) => (s === "Website" ? "blue" : s === "WhatsApp" ? "green" : s === "Referral" ? "violet" : "slate") as "blue" | "green" | "violet" | "slate";
export const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
export const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 0);
/** The lead's own record page (tabs: Overview, Conversation History, Add Follow-up, …). */
export const leadHref = (id: string, tab?: string) => `/leads/${id}${tab ? `?tab=${tab}` : ""}`;

/** Deadline, priority and instructions — shared by every allocation form. */
export function AllocationFields({ counsellors, roundRobin = true, compact = false }: { counsellors: Staff[]; roundRobin?: boolean; compact?: boolean }) {
  return (
    <FormGrid cols={compact ? 2 : 4}>
      <QuickSelect label="Counsellor" name="to" required blank="Choose…" kind="counsellor" canRemove placeholder="Full name of the new person"
        options={[...(roundRobin ? [["__round_robin", "Round-robin (least loaded first)"] as [string, string]] : []), ...counsellors.map((c) => [c.full_name, c.full_name] as [string, string])]} />
      <TextField label="Deadline" name="deadline_date" type="date" min={todayISO()} />
      <TextField label="Time" name="deadline_time" type="time" value="18:00" />
      <SelectField label="Priority" name="priority" options={LEAD_PRIORITIES.map(([k, l]) => [k, l] as const)} />
      <TextField label="Instructions" name="instructions" maxLength={300} placeholder="e.g. Call before 1 PM, share DV fee" wide={compact ? true : "full"} />
    </FormGrid>
  );
}

export function LeadCard({ l, href, now }: { l: Lead; href: string; now: number }) {
  const overdue = l.next_follow_up && Date.parse(l.next_follow_up) < now && !["enrolled", "lost"].includes(l.stage);
  return (
    <div className="rounded-[5px] border border-line bg-white p-2 text-[12px] shadow-sm">
      <Link href={leadHref(l.id)} className="block truncate text-[13px] font-semibold text-brand hover:underline">{l.full_name}</Link>
      <div className="text-muted">{l.phone ?? "—"}</div>
      <div className="font-medium text-navy">{l.assigned_to ?? <span className="text-amber-700">Unassigned</span>}</div>
      <div className={`text-[11px] ${overdue ? "font-medium text-red-600" : "text-muted"}`}>{l.next_follow_up ? fmtDate(l.next_follow_up) : "No follow-up"}</div>
      {l.priority && l.priority !== "normal" && <Badge tone={PRIORITY_TONE[l.priority]}>{l.priority}</Badge>}
      <div className="mt-1 flex gap-3 text-[11px] font-semibold text-brand">
        <Link href={`${href}#follow-up`} className="hover:underline">Follow up</Link>
        <Link href={`${href}#allocate`} className="hover:underline">Allocate</Link>
      </div>
    </div>
  );
}

/** ERP 360 lead sources first, then the ones this ERP already records. */
export const REF_SOURCES = ["Website", "WhatsApp", "Referral", "Walk-in", "Social media", "College seminar", "Corporate enquiry", "Other"];
export const LEAD_CATEGORIES = ["Individual", "College", "Corporate"];
/** ERP 360 priority list: High / Medium / Low ("Medium" is stored as normal). */
export const PRIORITY_OPTIONS: [string, string][] = [["high", "High"], ["normal", "Medium"], ["low", "Low"]];
const withCurrent = (list: string[], v?: string | null) => (v && !list.includes(v) ? [...list, v] : list);

/**
 * ERP 360 "Add Lead" (and "Edit Lead" when `lead` is given): Name, Mobile, Email, Alternate mobile, City, Qualification,
 * College / Company, Category, Source, Counsellor, Next follow-up, Priority.
 */
export function AddLeadForm({ counsellors, admin, me, lead, details = {}, action, cols = 2, buttonLabel = "Save" }: {
  courses?: string[]; counsellors: Staff[]; admin: boolean; me?: string; lead?: Lead; details?: Partial<Record<string, string>>;
  action?: (form: FormData) => void | Promise<void>; cols?: 1 | 2 | 3 | 4; buttonLabel?: string;
}) {
  const next = lead?.next_follow_up ? istDateTime(lead.next_follow_up).slice(0, 10) : lead ? "" : todayISO();
  const owner = lead ? lead.assigned_to ?? "__none" : admin ? "__none" : me ?? "__none";
  return (
    <form id={lead ? undefined : "add"} action={action ?? addLeadAction}>
      <FormGrid cols={cols}>
        <TextField label="Name" name="full_name" required value={lead?.full_name} />
        <TextField label="Mobile" name="phone" value={lead?.phone} hint={lead ? undefined : "Checked against all leads and registered students."} />
        <TextField label="Email" name="email" type="email" value={lead?.email} data-optional="" />
        <TextField label="Alternate mobile" name="alt_phone" value={details.alt_phone} data-optional="" hint="Optional." />
        <TextField label="City" name="city" value={lead?.city} />
        <TextField label="Qualification" name="education" value={lead?.education} />
        <TextField label="College / Company" name="org" value={details.org} />
        <SelectField label="Category" name="category" value={details.category ?? "Individual"} options={withCurrent(LEAD_CATEGORIES, details.category)} />
        <QuickSelect canRemove={admin} label="Source" name="source" value={lead?.source ?? "Website"} blank={false} placeholder="New source" options={withCurrent(REF_SOURCES, lead?.source).map((x) => [x, x] as [string, string])} />
        {admin || !lead ? (
          <QuickSelect label="Counsellor" name="assigned_to" value={owner} blank={false} kind="counsellor" canRemove={admin} placeholder="Full name of the new person"
            options={[["__none", "Unassigned"] as [string, string], ...counsellors.map((s) => [s.full_name, s.full_name] as [string, string])]} />
        ) : <TextField label="Counsellor" name="counsellor_view" value={lead.assigned_to ?? "Unassigned"} readOnly />}
        <TextField label="Next follow-up" name="next_follow_up" type="date" value={next} />
        <SelectField label="Priority" name="priority" value={lead?.priority === "urgent" ? "urgent" : lead?.priority ?? "normal"} options={lead?.priority === "urgent" ? [...PRIORITY_OPTIONS, ["urgent", "Urgent"]] : PRIORITY_OPTIONS} />
        {admin && !lead && <div className="sm:col-span-2"><CheckField label="Save even if the mobile number already exists" name="allow_duplicate" inline /></div>}
      </FormGrid>
      <FormActions>
        <button className="btn-primary">{buttonLabel}</button>
      </FormActions>
    </form>
  );
}

const METHODS = ["Phone call", "WhatsApp", "Email", "Visit"];
const RESULTS = ["Connected", "Not answered", "Busy", "Message sent", "Replied", "Wrong number"];

/**
 * ERP 360 "Add Follow-up": Date, Time, Contacted by, Method, Outcome, Stage, Next date, Next time and
 * Discussion / commitment / reason. The discussion is mandatory, and so is the next date unless the lead is closed.
 */
export function FollowUpForm({ leadId, back, taskId, outcome, current, counsellors = [], owner }: { leadId: string; back: string; taskId?: string; outcome?: string; current?: string | null; counsellors?: Staff[]; owner?: string | null }) {
  const today = todayISO();
  // Start on the lead's current stage, so saving a follow-up never moves a lead back; the counsellor picks the next stage.
  const stage = outcome ?? (FOLLOW_UP_OUTCOMES.some((o) => o.key === current) ? current! : "connected");
  return (
    <form key={`${leadId}-${stage}`} action={followUpAction.bind(null, leadId)}>
      <input type="hidden" name="back" value={back} />
      {taskId && <input type="hidden" name="task_id" value={taskId} />}
      <input type="hidden" name="next_action" value="" />
      <FormGrid cols={3}>
        <TextField label="Date" name="contact_date" type="date" value={today} max={today} />
        <TextField label="Time" name="contact_time" type="time" value="10:00" />
        <QuickSelect label="Contacted by" name="by" value={owner ?? ""} options={counsellors.map((c) => [c.full_name, c.full_name] as [string, string])} blank={owner ? false : "Me"} kind="counsellor" placeholder="Full name of the new person" />
        <SelectField label="Method" name="method" value="Phone call" options={METHODS} />
        <SelectField label="Outcome" name="result" value="Connected" options={RESULTS} />
        <SelectField label="Stage (move the lead to)" name="outcome" required value={stage} options={FOLLOW_UP_OUTCOMES.map((o) => [o.key, stageLabel(o.stage)] as const)} />
        <TextField label="Next date" name="next_date" type="date" value={today} min={today} />
        <TextField label="Next time" name="next_time" type="time" value="11:00" />
        <div />
        <TextAreaField label="Discussion / commitment / reason" name="remarks" required minLength={5} wide="full" />
      </FormGrid>
      <FormActions note="The stage moves the lead in the pipeline; the next date becomes a follow-up task (not needed when the lead is closed).">
        <button className="btn-primary">Save follow-up</button>
      </FormActions>
    </form>
  );
}

/** ERP 360 "Visit & Demo": Handled by, Visit status, Visit date, Notes. */
export function VisitForm({ leadId, back, counsellors, owner, status }: { leadId: string; back: string; counsellors: Staff[]; owner?: string | null; status: "visit_scheduled" | "visited" }) {
  return (
    <form action={visitAction.bind(null, leadId)}>
      <input type="hidden" name="back" value={back} />
      <FormGrid cols={3}>
        <QuickSelect label="Handled by" name="by" value={owner ?? ""} options={counsellors.map((c) => [c.full_name, c.full_name] as [string, string])} blank={owner ? false : "Me"} kind="counsellor" placeholder="Full name of the new person" />
        <SelectField label="Visit status" name="visit_status" value={status} options={[["visit_scheduled", "Visit scheduled"], ["visited", "Visited"]]} />
        <TextField label="Visit date" name="visit_date" type="date" value={todayISO()} required />
        <TextAreaField label="Notes" name="notes" wide="full" />
      </FormGrid>
      <FormActions><button className="btn-primary">Save</button></FormActions>
    </form>
  );
}

/** ERP 360 "Fee Discussion": Handled by, Fee, GST %, Plan, Notes. */
export function FeeForm({ leadId, back, counsellors, owner, fee, plan }: { leadId: string; back: string; counsellors: Staff[]; owner?: string | null; fee?: number | null; plan?: string | null }) {
  return (
    <form action={feeAction.bind(null, leadId)}>
      <input type="hidden" name="back" value={back} />
      <FormGrid cols={4}>
        <QuickSelect label="Handled by" name="by" value={owner ?? ""} options={counsellors.map((c) => [c.full_name, c.full_name] as [string, string])} blank={owner ? false : "Me"} kind="counsellor" placeholder="Full name of the new person" />
        <TextField label="Fee" name="fee" type="number" min={1} value={fee ?? 90000} required />
        <TextField label="GST %" name="gst" type="number" min={0} max={28} value={18} />
        <SelectField label="Plan" name="plan" value={plan && ["Installments", "Full payment", "Pay after placement"].includes(plan) ? plan : "Installments"} options={["Installments", "Full payment", "Pay after placement"]} />
        <TextAreaField label="Notes" name="notes" wide="full" />
      </FormGrid>
      <FormActions><button className="btn-primary">Save</button></FormActions>
    </form>
  );
}

/** The ERP 360 lead list: [select] · Name / Mobile · Stage · Counsellor · Last contact / Discussion · Next follow-up · Action. */
export function LeadTable({ leads, acts, admin, select = false, fileName = "leads", empty = "No records", next }: {
  leads: Lead[]; acts: LeadActivity[]; admin: boolean; select?: boolean; fileName?: string; empty?: string;
  /** Overrides the "Next follow-up" cell (e.g. a task's due time and action). */
  next?: (l: Lead) => { at?: string | null; note?: string | null };
}) {
  return (
    <DataGrid
      fileName={fileName}
      minWidth="min-w-[60rem]"
      empty={empty}
      columns={[
        ...(select ? [{ key: "sel", label: "" }] : []),
        { key: "name", label: "Name / Mobile" }, { key: "stage", label: "Stage" }, { key: "counsellor", label: "Counsellor" },
        { key: "last", label: "Last contact / Discussion" }, { key: "next", label: "Next follow-up" }, { key: "act", label: "Action" },
      ]}
      rows={leads.map((l) => {
        const last = lastContact(acts, l.id);
        const n = next ? next(l) : { at: l.next_follow_up, note: l.follow_up_note };
        return {
          key: l.id,
          values: [...(select ? [""] : []), `${l.full_name} ${l.phone ?? ""} ${l.lead_no ?? ""}`, stageLabel(l.stage), l.assigned_to ?? "Unassigned", last ? `${last.created_at} ${last.by_name ?? ""} ${last.summary}` : "Not contacted", `${n.at ?? ""} ${n.note ?? ""}`, ""],
          cells: [
            ...(select ? [<input key="sel" type="checkbox" name="ids" value={l.id} aria-label={`Select ${l.full_name}`} />] : []),
            <span key="n"><Link href={leadHref(l.id)} className="font-medium text-brand hover:underline">{l.full_name}</Link><div className="text-[11px] text-muted">{l.phone ?? "—"}</div></span>,
            <span key="s" className="text-xs">{stageLabel(l.stage)}</span>,
            <span key="c" className="text-xs">{l.assigned_to ?? <span className="text-amber-700">Unassigned</span>}</span>,
            <span key="l" className="text-xs">{last ? <>{istDateTime(last.created_at)} {last.by_name}<div className="text-muted">{last.summary}</div></> : "Not contacted"}</span>,
            <span key="x" className="whitespace-nowrap text-xs">{n.at ? istDateTime(n.at) : "—"}{n.note && <div className="whitespace-normal text-muted">{n.note}</div>}</span>,
            <span key="a" className="flex gap-1.5">
              <Link href={leadHref(l.id, "followup")} className="rounded-[5px] border border-line bg-white px-2 py-0.5 text-[11px] font-medium text-navy hover:bg-slate-50">Follow up</Link>
              {admin && <Link href={leadHref(l.id, "allocation")} className="rounded-[5px] border border-line bg-white px-2 py-0.5 text-[11px] font-medium text-navy hover:bg-slate-50">Allocate</Link>}
            </span>,
          ],
        };
      })}
    />
  );
}

export function LeadDrawer({ l, acts, tasks, allocs, closeHref, courses, counsellors, admin, back, now }: {
  l: Lead; acts: LeadActivity[]; tasks: LeadTask[]; allocs: LeadAllocation[]; closeHref: string; courses: string[]; counsellors: Staff[]; admin: boolean; back: string; now: number;
}) {
  const wa = waNumber(l.phone);
  const order = LEAD_STAGES.filter((s) => !["lost", "future_follow_up", "non_connected"].includes(s.key));
  const idx = order.findIndex((s) => s.key === l.stage);
  const open = tasks.filter((t) => t.status === "pending");
  const closed = l.stage === "enrolled" || l.stage === "lost";
  return (
    <aside className="fixed inset-y-0 right-0 z-30 w-full overflow-y-auto border-l-4 border-brand bg-white shadow-2xl sm:w-[460px]" aria-label="Lead details">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-medium text-navy">Lead Details – {l.full_name}</h2>
        <span className="flex items-center gap-3">
          <Link href={leadHref(l.id)} className="text-xs font-medium text-brand hover:underline">Open full record →</Link>
          <Link href={closeHref} aria-label="Close" className="text-muted hover:text-brand"><X size={18} /></Link>
        </span>
      </div>
      <div className="space-y-4 p-4 text-[13px]">
        <div>
          <RecordHeader
            name={l.full_name}
            code={l.lead_no}
            photo={<span className="grid size-full place-items-center bg-brand-soft text-base font-medium text-brand">{initials(l.full_name)}</span>}
            status={
              <span className="flex flex-wrap items-center gap-1.5">
                <Badge tone={l.stage === "lost" ? "red" : l.stage === "enrolled" ? "green" : "amber"}>{stageLabel(l.stage)}</Badge>
                {l.priority && l.priority !== "normal" && <Badge tone={PRIORITY_TONE[l.priority]}>{l.priority} priority</Badge>}
                {l.archived && <Badge tone="slate">Archived</Badge>}
              </span>
            }
          />
          <div className="text-muted">{l.phone} · {l.email}</div>
          <div className="text-[11px] text-muted">Source {l.source} · Counsellor <b>{l.assigned_to ?? "Unassigned"}</b></div>
          {l.allocation_note && <div className="mt-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900">Instructions: {l.allocation_note}{l.allocation_deadline ? ` · by ${istDateTime(l.allocation_deadline)}` : ""}</div>}
        </div>

        <ol className="flex items-start justify-between">
          {order.map((s, k) => (
            <li key={s.key} className="flex flex-1 flex-col items-center text-center text-[10px]">
              {/* Click a step to move the lead there (Converted happens through "Convert to Admission"). */}
              {!closed && k !== idx && s.key !== "enrolled" ? (
                <form action={moveLeadAction.bind(null, l.id, s.key)} className="contents">
                  <button title={`Move to ${s.label}`} className="flex flex-col items-center rounded hover:bg-orange-50">
                    <span className={`grid size-5 place-items-center rounded-full text-white ${idx >= 0 && k < idx ? "bg-emerald-500" : "bg-slate-300 hover:bg-orange-400"}`}>{k + 1}</span>
                    <span className="text-muted underline decoration-dotted">{s.label}</span>
                  </button>
                </form>
              ) : (
                <>
                  <span className={`grid size-5 place-items-center rounded-full text-white ${idx >= 0 && k < idx ? "bg-emerald-500" : k === idx ? "bg-orange-500" : "bg-slate-300"}`}>{k + 1}</span>
                  <span className={k === idx ? "font-medium text-orange-600" : "text-muted"}>{s.label}</span>
                </>
              )}
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap gap-2">
          {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="btn border border-emerald-300 bg-emerald-50 text-emerald-800"><MessageCircle size={14} /> WhatsApp</a>}
          {l.phone && <a href={`tel:${l.phone}`} className="btn border border-blue-300 bg-blue-50 text-blue-800"><Phone size={14} /> Call</a>}
          {!closed && <Link href={`/students/new?lead=${l.id}`} className="btn bg-orange-500 text-white hover:bg-orange-600"><GraduationCap size={14} /> Convert to Admission</Link>}
        </div>
        {!closed && (
          <details className="text-xs">
            <summary className="cursor-pointer text-muted">Move stage directly</summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {LEAD_STAGES.filter((s) => s.key !== l.stage && s.key !== "enrolled").map((s) => (
                <form key={s.key} action={moveLeadAction.bind(null, l.id, s.key)}><button className="rounded-[5px] border border-line px-2 py-1 hover:bg-slate-50">Mark {s.label}</button></form>
              ))}
            </div>
          </details>
        )}

        {l.next_follow_up && (
          <div className="rounded-[5px] border border-amber-200 bg-amber-50 p-3">
            <div className="font-medium text-navy">Next follow-up</div>
            <div className="text-orange-700">{istDateTime(l.next_follow_up)}</div>
            <div className="text-xs text-muted">Action: {l.follow_up_note ?? "—"}</div>
          </div>
        )}

        {!closed && (
          <FormSection id="follow-up" title="Complete follow-up">
            <FollowUpForm leadId={l.id} back={back} taskId={open[0]?.id} current={l.stage} counsellors={counsellors} owner={l.assigned_to} />
          </FormSection>
        )}

        {open.length > 0 && (
          <section>
            <h3 className="mb-1 font-medium text-navy">Open tasks ({open.length})</h3>
            <ul className="space-y-1 text-xs">{open.map((t) => <li key={t.id} className="flex justify-between gap-2 rounded border border-line px-2 py-1"><span>{t.title} · <b>{t.assigned_to}</b></span><span className={t.due_at && Date.parse(t.due_at) < now ? "text-red-600" : "text-muted"}>{t.due_at ? istDateTime(t.due_at) : "—"}</span></li>)}</ul>
          </section>
        )}

        {admin && !l.archived && (
          <FormSection id="allocate" title={`${l.assigned_to ? "Reallocate" : "Allocate"} this lead`}>
            <form action={allocateAction}>
              <input type="hidden" name="mode" value="individual" />
              <input type="hidden" name="ids" value={l.id} />
              <input type="hidden" name="back" value={back} />
              <AllocationFields counsellors={counsellors} roundRobin={false} compact />
              <FormActions>
                <button className="btn-primary">{l.assigned_to ? "Reallocate" : "Allocate"}</button>
              </FormActions>
            </form>
          </FormSection>
        )}

        <section>
          <h3 className="mb-2 font-medium text-navy">Conversation history ({acts.length})</h3>
          <ul className="space-y-2">
            {acts.map((a) => (
              <li key={a.id} className="rounded-[5px] border border-line p-2">
                <div className="flex justify-between gap-2 text-xs"><b className="font-medium capitalize text-navy">{a.kind.replace("_", "-")}</b><span className="text-muted">{istDateTime(a.created_at)} · {a.by_name ?? "System"}</span></div>
                <div className="text-xs text-[#515b73]">{a.summary}</div>
                {a.outcome && <Badge tone="blue">{stageLabel(a.outcome)}</Badge>}
              </li>
            ))}
            {!acts.length && <Empty>No activity yet.</Empty>}
          </ul>
        </section>

        {allocs.length > 0 && (
          <section>
            <h3 className="mb-1 font-medium text-navy">Allocation history</h3>
            <ul className="space-y-1 text-[11px] text-muted">{allocs.map((a) => <li key={a.id}>{istDateTime(a.created_at)} · {a.from_staff ? `${a.from_staff} → ` : ""}<b className="text-navy">{a.to_staff}</b> ({a.mode}) by {a.allocated_by}</li>)}</ul>
          </section>
        )}

        <FormSection title="Student & course details">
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
                <SelectField label="Course" name="course_code" value={l.course_code ?? ""} blank="—" options={courses} />
                <TextAreaField label="Remarks" name="remarks" value={l.remarks ?? ""} />
              </FormGrid>
            </FormGroup>
            <FormActions>
              <button className="btn-primary">Save details</button>
            </FormActions>
          </form>
        </FormSection>

        {admin && !l.archived && (
          <form action={archiveLeadAction.bind(null, l.id)} className="flex gap-2 border-t border-line pt-3 text-xs">
            <input name="reason" placeholder="Reason for archiving" aria-label="Archive reason" className="input flex-1 py-1.5" />
            <button className="btn-ghost py-1.5">Archive lead</button>
          </form>
        )}
      </div>
    </aside>
  );
}
