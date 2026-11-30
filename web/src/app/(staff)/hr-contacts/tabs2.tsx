import Link from "next/link";
import { CheckField, FormActions, FormGrid, FormGroup, FormSection, RecordHeader, SelectField, TextField } from "@/components/form-sections";
import { FormTabs } from "@/components/form-tabs";
import { Kpi } from "@/components/student360";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, Empty } from "@/components/ui";
import { company360, contributionFor, dailyReport, pipelineFor, SEQUENCE } from "@/lib/hr-drives";
import { companyRoster, excelRecipients } from "@/lib/hr";
import { fmtDate, istDateTime } from "@/lib/format";
import {
  CONFIRMATIONS,
  SENTIMENTS,
  sentimentTone,
  SUBMISSION_STATUSES,
  submissionTone,
  type Drive,
} from "@/lib/types";
import { chip, type HCtx } from "./tabs";
import { DriveTable, TaskTable, upcomingDrives } from "./tabs3";
import { addFeedbackAction, approveSubmissionAction, closeFeedbackAction, completeTaskAction, prepareSubmissionAction, saveDriveConfigAction, syncSequenceAction } from "./actions";

const hLink = (id: string) => `/hr-contacts/${id}`;
const dateOf = (iso?: string | null) => (iso ? iso.slice(0, 10) : null);

const hrNameOf = (c: HCtx, id?: string | null) => (id ? c.contacts.find((h) => h.id === id)?.full_name ?? "" : "");

function HrOf({ c, id }: { c: HCtx; id?: string | null }) {
  const x = id ? c.contacts.find((h) => h.id === id) : undefined;
  return x ? <Link href={hLink(x.id)} className="text-navy hover:text-brand">{x.full_name}</Link> : <span className="text-muted">—</span>;
}

/** §9 + §10 + §11: upcoming drives, their 7-day "confirm with HR" reminders, one drive's configuration and its sequence. */
export function drives(c: HCtx) {
  const sel = typeof c.sp.drive === "string" ? c.drives.find((d) => d.id === c.sp.drive) : undefined;
  const upcoming = upcomingDrives(c);
  const confirmSteps = c.tasks.filter((t) => t.step === "reconfirm");

  return (
    <div className="space-y-5">
      <Card title={`Upcoming drives (${upcoming.length})`} bodyClass="p-3">
        <DriveTable
          c={c}
          rows={upcoming}
          fileName="hr-upcoming-drives"
          toolbar={<Link href="/hr-contacts?tab=create-drive" className="btn-primary py-1 text-xs">Add drive</Link>}
        />
      </Card>

      <Card title={`7-day reminders (${confirmSteps.filter((t) => t.status === "pending").length} pending)`} bodyClass="p-3">
        <TaskTable c={c} rows={confirmSteps} fileName="hr-7-day-reminders" back="/hr-contacts?tab=drives" empty="No “confirm with HR” reminders yet. They are created with each drive that has an interview date." />
      </Card>

      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi label="Upcoming drives" value={upcoming.length} />
        <Kpi label="Within 7 days" value={upcoming.filter((d) => (dateOf(d.drive_date) ?? "") <= new Date(c.now + 7 * 86_400_000).toISOString().slice(0, 10)).length} tone="amber" />
        <Kpi label="Confirmed" value={c.drives.filter((d) => d.confirmation === "confirmed").length} tone="green" />
        <Kpi label="Completed" value={c.drives.filter((d) => (dateOf(d.drive_date) ?? "") < c.today).length} />
      </div>

      {sel && <DriveConfig c={c} d={sel} />}
      {sel && <DriveSequence c={c} d={sel} />}
    </div>
  );
}

/** §10 Everything the company needs agreed before the sheet goes out. */
function DriveConfig({ c, d }: { c: HCtx; d: Drive }) {
  const recipients = excelRecipients(c.contacts, c.history, d.company);
  return (
    <form action={saveDriveConfigAction.bind(null, d.id)}>
      <input type="hidden" name="back" value={`/hr-contacts?tab=drives&drive=${d.id}`} />
      <FormSection title={`${d.company} — drive configuration`}>
        <FormTabs
          tabs={[
            {
              id: `${d.id}-contacts`,
              label: "Contacts & Status",
              content: (
                <FormGroup title="Contacts & status" first>
                  <FormGrid cols={3}>
                    <SelectField label="Current HR" name="hr_id" value={d.hr_id ?? ""} blank>
                      {c.contacts.map((h) => <option key={h.id} value={h.id}>{h.full_name}{h.current_company ? ` — ${h.current_company}` : ""}</option>)}
                    </SelectField>
                    <SelectField label="Assigned coordinator" name="coordinator" value={d.coordinator ?? ""} blank>
                      {c.staff.filter((s) => s.active !== false).map((s) => <option key={s.id}>{s.full_name}</option>)}
                    </SelectField>
                    <SelectField label="Drive status" name="confirmation" value={d.confirmation ?? "pending"} options={CONFIRMATIONS} />
                  </FormGrid>
                </FormGroup>
              ),
            },
            {
              id: `${d.id}-criteria`,
              label: "Candidate Criteria",
              content: (
                <FormGroup title="Candidate criteria" first>
                  <FormGrid cols={3}>
                    <TextField label="Vacancies" name="vacancies" type="number" value={d.vacancies ?? 0} />
                    <TextField label="Qualification" name="qualification" value={d.qualification} />
                    <TextField label="Branches" name="branches" value={d.branches} />
                    <TextField label="Passout" name="passout" value={d.passout} />
                    <TextField label="Experience" name="experience" value={d.experience} />
                  </FormGrid>
                </FormGroup>
              ),
            },
            {
              id: `${d.id}-deadlines`,
              label: "Deadlines & Reminders",
              content: (
                <FormGroup title="Deadlines & reminders" first>
                  <FormGrid cols={4}>
                    <TextField label="Interest closes" name="interest_close_date" type="date" value={dateOf(d.interest_close_at)} />
                    <TextField label="Interest close time" name="interest_close_time" type="time" value="10:00" />
                    <TextField label="Excel due" name="excel_due_date" type="date" value={dateOf(d.excel_due_at)} />
                    <TextField label="Excel due time" name="excel_due_time" type="time" value="12:00" />
                    <TextField label="Reminder lead time (days)" name="reminder_lead_days" type="number" min={1} max={60} value={d.reminder_lead_days ?? 7} />
                  </FormGrid>
                </FormGroup>
              ),
            },
            {
              id: `${d.id}-sheet`,
              label: "Sheet & Sending",
              content: (
                <FormGroup title="Sheet & sending" first>
                  <FormGrid cols={3}>
                    <TextField label="Excel format" name="excel_format" value={d.excel_format} />
                    <SelectField label="Sending mode" name="sending_mode" value={d.sending_mode ?? "after_approval"} options={[["after_approval", "After approval"], ["automatic", "Automatic"]]} />
                    <CheckField label="Student consent mandatory" name="consent_required" value="1" checked={d.consent_required !== false} />
                    <TextField label="JD attachment link" name="jd_url" value={d.jd_url} wide />
                  </FormGrid>
                </FormGroup>
              ),
            },
          ]}
        />
        <FormActions note={recipients.length ? `Sheet will go to ${recipients.map((h) => h.email).join(", ")}` : `No current HR with a verified email at ${d.company}`}>
          <button className="btn-primary">Save configuration</button>
        </FormActions>
      </FormSection>
    </form>
  );
}

/** §11 The generated sequence, with the company's own deadline flagged where it overrides. */
function DriveSequence({ c, d }: { c: HCtx; d: Drive }) {
  const mine = c.tasks.filter((t) => t.drive_id === d.id).sort((a, b) => a.due_on.localeCompare(b.due_on));
  const order = new Map(SEQUENCE.map((s, i) => [s.step, i]));
  return (
    <Card
      title={`Reminder sequence — ${d.company} (${mine.filter((t) => t.status === "done").length}/${mine.length} done)`}
      bodyClass="p-0"
      actions={<form action={syncSequenceAction.bind(null, d.id)}><input type="hidden" name="back" value={`/hr-contacts?tab=drives&drive=${d.id}`} /><button className="text-xs text-brand hover:underline">Regenerate</button></form>}
    >
      <ul className="divide-y divide-line">
        {mine.sort((a, b) => (order.get(a.step) ?? 0) - (order.get(b.step) ?? 0)).map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
            <div className="min-w-0">
              <div className="text-[13px] text-navy">{t.title}{t.hard_deadline && <Badge tone="red">Company deadline</Badge>}</div>
              <div className="text-[11px] text-muted">{t.detail}</div>
            </div>
            <div className="flex shrink-0 items-center gap-3 text-xs">
              <span className={t.due_on < c.today && t.status === "pending" ? "text-red-600" : "text-muted"}>{fmtDate(t.due_on)}</span>
              <span className="text-muted">{t.assigned_to ?? "—"}</span>
              {t.status === "done"
                ? <Badge tone="green">Done</Badge>
                : <form action={completeTaskAction.bind(null, t.id)}><input type="hidden" name="back" value={`/hr-contacts?tab=drives&drive=${d.id}`} /><button className="btn-navy py-1 text-[11px]">Mark done</button></form>}
            </div>
          </li>
        ))}
        {!mine.length && <li className="p-4"><Empty>No sequence yet — set the interview date and save the configuration.</Empty></li>}
      </ul>
    </Card>
  );
}

/** §12 Everything outstanding, by staff member. */
export function activities(c: HCtx) {
  const only = typeof c.sp.staff === "string" ? c.sp.staff : "";
  const rows = (only ? c.tasks.filter((t) => t.assigned_to === only) : c.tasks).filter((t) => t.status !== "skipped");
  const owners = [...new Set(c.tasks.map((t) => t.assigned_to).filter(Boolean))] as string[];
  const driveName = (id?: string | null) => c.drives.find((d) => d.id === id)?.company ?? "—";
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Allocated" value={rows.length} />
        <Kpi label="Completed" value={rows.filter((t) => t.status === "done").length} tone="green" />
        <Kpi label="Pending" value={rows.filter((t) => t.status === "pending").length} tone="amber" />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Link href="/hr-contacts?tab=activities" className={chip(!only)}>All staff</Link>
        {owners.map((o) => <Link key={o} href={`/hr-contacts?tab=activities&staff=${encodeURIComponent(o)}`} className={chip(only === o)}>{o}</Link>)}
      </div>
      <Card title={`Pending activities (${rows.filter((t) => t.status === "pending").length})`} bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName="hr-pending-activities"
            empty="Nothing allocated. Configure a drive to generate its reminder sequence."
            columns={[{ key: "c", label: "Company — activity" }, { key: "o", label: "Owner" }, { key: "d", label: "Due" }, { key: "s", label: "Status" }, { key: "a", label: "" }]}
            rows={rows.sort((a, b) => a.due_on.localeCompare(b.due_on)).map((t) => {
              const st = t.status === "done" ? "Done" : t.due_on < c.today ? "Overdue" : "Pending";
              return {
                key: t.id,
                values: [`${driveName(t.drive_id)} — ${t.title}`, t.assigned_to, t.due_on, st, ""],
                cells: [
                  <span key="c"><span className="font-medium text-navy">{driveName(t.drive_id)}</span> — {t.title}</span>,
                  <span key="o" className="text-xs">{t.assigned_to ?? "—"}</span>,
                  <span key="d" className={`text-xs ${t.due_on < c.today && t.status === "pending" ? "text-red-600" : ""}`}>{fmtDate(t.due_on)}</span>,
                  <Badge key="s" tone={t.status === "done" ? "green" : t.due_on < c.today ? "red" : "amber"}>{st}</Badge>,
                  t.status === "pending" ? <form key="a" action={completeTaskAction.bind(null, t.id)}><input type="hidden" name="back" value="/hr-contacts?tab=activities" /><button className="text-xs text-muted hover:text-brand">Mark done</button></form> : null,
                ],
              };
            })}
          />
        </div>
      </Card>
    </div>
  );
}

/** §13 Student interest per drive and the Excel sheet sent to the company. */
export function interest(c: HCtx) {
  const open = c.drives.filter((d) => (dateOf(d.drive_date) ?? "") >= c.today);
  const sel = typeof c.sp.drive === "string" ? c.drives.find((d) => d.id === c.sp.drive) : open[0];
  const yes = sel ? c.responses.filter((r) => r.drive_id === sel.id && r.response === "yes") : [];
  const subs = sel ? c.subs.filter((s) => s.drive_id === sel.id) : [];
  const recipients = sel ? excelRecipients(c.contacts, c.history, sel.company) : [];
  const student = (id: string) => c.students.find((s) => s.id === id);
  // The sheet goes to a current HR with a verified email; if the drive names its HR, that HR must be one of them.
  const to = (sel?.hr_id && recipients.find((h) => h.id === sel.hr_id)) || recipients[0];
  const matched = Boolean(to) && (!sel?.hr_id || recipients.some((h) => h.id === sel.hr_id));
  const deadline = sel?.excel_due_at ?? sel?.interest_close_at ?? null;
  const draft = sel && to
    ? `mailto:${to.email}?subject=${encodeURIComponent(`${sel.company}${sel.job_role ? ` — ${sel.job_role}` : ""}: interested student profiles`)}&body=${encodeURIComponent(`Dear ${to.full_name},\n\nPlease find attached the profiles of ${yes.length} student${yes.length === 1 ? "" : "s"} interested in the ${sel.job_role ?? ""} drive${sel.drive_date ? ` on ${fmtDate(sel.drive_date)}` : ""}.\n\nRegards,\n${c.me}\nMasterVLSI`)}`
    : "";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 text-xs">
        {open.map((d) => (
          <Link key={d.id} href={`/hr-contacts?tab=interest&drive=${d.id}`} className={chip(sel?.id === d.id)}>{d.company}</Link>
        ))}
        {!open.length && <Empty>No upcoming drives.</Empty>}
      </div>

      {sel && (
        <>
          <Card title={`Profile sharing — ${sel.company}${sel.job_role ? ` · ${sel.job_role}` : ""}`} bodyClass="p-3">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Kpi label="Recipient" value={<span className="text-sm">{to ? <>{to.full_name}<div className="text-[11px] font-normal text-muted">{to.email}</div></> : "No eligible recipient"}</span>} />
              <Kpi label="Deadline" value={<span className="text-sm">{deadline ? istDateTime(deadline) : "—"}</span>} />
              <Kpi label="Interested" value={yes.length} />
              <Kpi label="Recipient match" value={<span className="text-sm">{matched ? "Matched" : "Review required"}</span>} tone={matched ? "green" : "red"} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a href={`/api/export/drive?drive=${sel.id}`} className="btn-navy py-1.5 text-xs">Export student CSV</a>
              {to ? <a href={draft} className="btn-primary py-1.5 text-xs">Prepare email draft</a> : <span className="text-[11px] text-red-700">No current HR with a verified email — no draft can be prepared.</span>}
              <span className="text-[11px] text-muted">The draft opens in your mail app; attach the exported CSV. To send through the approval flow, use “Prepare sheet” below.</span>
            </div>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2">
            <Kpi label="Interest closes" value={sel.interest_close_at ? istDateTime(sel.interest_close_at) : "—"} />
            <Kpi label="Sending mode" value={sel.sending_mode === "automatic" ? "Automatic" : "After approval"} />
          </div>

          <Card title={`Automatically generated Excel preview — ${sel.company} (${yes.length})`} bodyClass="p-0 overflow-x-auto">
            <div className="p-3">
              <DataGrid
                fileName={`excel-preview-${sel.company}`}
                empty="No student has registered interest yet."
                columns={[{ key: "i", label: "Student ID" }, { key: "n", label: "Name" }, { key: "c", label: "Course" }, { key: "a", label: "Attendance", align: "right" }, { key: "co", label: "Consent" }]}
                rows={yes.slice(0, 25).map((r) => {
                  const s = student(r.student_id);
                  return {
                    key: r.student_id,
                    values: [s?.enrollment_no ?? r.student_id.slice(0, 8), s?.full_name, s?.course_name, s ? `${s.attendance_pct}%` : "", s?.placement_consent ? "Accepted" : "Missing"],
                    cells: [
                      <span key="i" className="font-mono text-xs">{s?.enrollment_no ?? r.student_id.slice(0, 8)}</span>,
                      <span key="n" className="text-[13px]">{s?.full_name ?? "—"}</span>,
                      <span key="c" className="text-xs">{s?.course_name ?? "—"}</span>,
                      <span key="a" className="text-xs">{s ? `${s.attendance_pct}%` : "—"}</span>,
                      <Badge key="co" tone={s?.placement_consent ? "green" : "red"}>{s?.placement_consent ? "Accepted" : "Missing"}</Badge>,
                    ],
                  };
                })}
              />
            </div>
          </Card>

          <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
            <Card title={`Submissions (${subs.length})`} bodyClass="p-0 overflow-x-auto">
              <div className="p-3">
                <DataGrid
                  fileName="hr-sheet-submissions"
                  empty="No sheet prepared for this drive yet."
                  columns={[{ key: "r", label: "Recipient" }, { key: "s", label: "Students", align: "right" }, { key: "sc", label: "Scheduled" }, { key: "st", label: "Status" }, { key: "a", label: "" }]}
                  rows={subs.map((s) => {
                    const st = SUBMISSION_STATUSES.find(([k]) => k === s.status)?.[1] ?? s.status;
                    return {
                      key: s.id,
                      values: [`${s.recipient_email ?? ""} ${s.file_name ?? ""}`, s.student_count, s.scheduled_at, st, ""],
                      cells: [
                        <span key="r" className="text-xs">{s.recipient_email}<div className="text-[11px] text-muted">{s.file_name}</div></span>,
                        s.student_count,
                        <span key="sc" className="text-xs">{s.scheduled_at ? istDateTime(s.scheduled_at) : "—"}</span>,
                        <Badge key="st" tone={submissionTone(s.status)}>{st}</Badge>,
                        s.status === "awaiting_approval" ? (
                          <form key="a" action={approveSubmissionAction.bind(null, s.id)}>
                            <input type="hidden" name="back" value={`/hr-contacts?tab=interest&drive=${sel.id}`} />
                            <button className="text-xs text-brand hover:underline">Approve</button>
                          </form>
                        ) : null,
                      ],
                    };
                  })}
                />
              </div>
            </Card>
            <form action={prepareSubmissionAction.bind(null, sel.id)}>
              <input type="hidden" name="back" value={`/hr-contacts?tab=interest&drive=${sel.id}`} />
              <FormSection title="Prepare the student sheet">
                <p className="mb-2 text-[11px] text-muted">Only a current HR at {sel.company} with a verified official email can receive it.</p>
                <FormGrid cols={1}>
                  <SelectField label="Recipient" name="hr_id">
                    {recipients.map((h) => <option key={h.id} value={h.id}>{h.full_name} — {h.email}</option>)}
                    {!recipients.length && <option value="">No eligible recipient</option>}
                  </SelectField>
                </FormGrid>
                <FormActions><button className="btn-primary" disabled={!recipients.length}>Prepare sheet</button></FormActions>
              </FormSection>
            </form>
          </div>
        </>
      )}
    </div>
  );
}

/** §14 + §15: completed drives, what each HR has delivered over time, and the funnel overall. */
export function placements(c: HCtx) {
  const all = new Set(c.drives.map((d) => d.id));
  const p = pipelineFor(all, c.responses, c.apps);
  const stages: [string, number, ("green" | "amber" | "red" | undefined)?][] = [
    ["Interested", p.interested], ["Profiles shared", p.profiles_shared], ["Shortlisted", p.shortlisted],
    ["Call letters", p.call_letters], ["Attended", p.attended], ["Selected", p.selected, "green"],
    ["Offered", p.offered, "green"], ["Joined", p.joined, "green"],
  ];
  const drops: [string, number][] = [
    ["Profiles not shared", p.not_shared], ["Call-letter no-show", p.no_show],
    ["Not selected", p.not_selected], ["Offer not joined", p.not_joined],
  ];
  const withDrives = c.contacts.filter((h) => c.drives.some((d) => d.hr_id === h.id));
  const done = c.drives.filter((d) => (dateOf(d.drive_date) ?? "9") < c.today).sort((a, b) => (b.drive_date ?? "").localeCompare(a.drive_date ?? ""));

  return (
    <div className="space-y-5">
      <Card title={`Completed drives (${done.length})`} bodyClass="p-3">
        <DataGrid
          fileName="hr-completed-drives"
          minWidth="min-w-[48rem]"
          empty="No drive has taken place yet."
          columns={[
            { key: "c", label: "Company / role" }, { key: "h", label: "HR" }, { key: "d", label: "Date" }, { key: "i", label: "Interested", align: "right" },
            { key: "a", label: "Attended", align: "right" }, { key: "s", label: "Selected", align: "right" }, { key: "j", label: "Joined", align: "right" },
          ]}
          rows={done.map((d) => {
            const k = pipelineFor(new Set([d.id]), c.responses, c.apps);
            const v = [k.interested, k.attended, k.selected, k.joined];
            return {
              key: d.id,
              values: [`${d.company} ${d.job_role ?? ""}`, hrNameOf(c, d.hr_id), dateOf(d.drive_date), ...v],
              cells: [
                <Link key="c" href={`/hr-contacts?tab=drives&drive=${d.id}`} className="hover:text-brand"><div className="text-[13px] font-medium text-navy">{d.company}</div><div className="text-[11px] text-muted">{d.job_role}</div></Link>,
                <span key="h" className="text-xs"><HrOf c={c} id={d.hr_id} /></span>,
                <span key="d" className="text-xs">{fmtDate(d.drive_date)}</span>,
                ...v,
              ],
            };
          })}
        />
      </Card>

      <Card title={`HR lifetime contribution (${withDrives.length})`} bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName="hr-lifetime-contribution"
            minWidth="min-w-[52rem]"
            empty="No drive is linked to an HR yet. Set the HR on a drive under Drives."
            columns={[
              { key: "h", label: "HR" }, { key: "d", label: "Drives", align: "right" }, { key: "i", label: "Interested", align: "right" }, { key: "a", label: "Attended", align: "right" },
              { key: "se", label: "Selected", align: "right" }, { key: "j", label: "Joined", align: "right" },
              { key: "s", label: "Shared", align: "right", hidden: true }, { key: "sl", label: "Shortlisted", align: "right", hidden: true },
            ]}
            rows={withDrives.map((h) => {
              const k = contributionFor(h.id, c.drives, c.responses, c.apps);
              const v = [k.drives, k.interested, k.attended, k.selected, k.joined, k.shared, k.shortlisted];
              return {
                key: h.id,
                values: [`${h.full_name} ${h.hr_code ?? ""}`, ...v],
                cells: [<span key="h"><Link href={hLink(h.id)} className="font-medium text-navy hover:text-brand">{h.full_name}</Link><div className="text-[11px] text-muted">{h.hr_code}</div></span>, ...v],
              };
            })}
          />
        </div>
      </Card>

      <Card title="Complete placement pipeline" bodyClass="p-3">
        <div className="grid gap-2 sm:grid-cols-4 xl:grid-cols-8">
          {stages.map(([l, v, tone]) => <Kpi key={l} label={l} value={v} tone={tone} />)}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-4">
          {drops.map(([l, v]) => <Kpi key={l} label={l} value={v} tone={v ? "red" : undefined} />)}
        </div>
      </Card>
    </div>
  );
}

/** §16 Company 360°: current and previous HRs, drives, funnel and our alumni inside. */
export function companyProfile(c: HCtx) {
  const q = typeof c.sp.company === "string" ? c.sp.company : "";
  const all = [...new Set([...c.contacts.map((h) => h.current_company), ...c.history.map((h) => h.company), ...c.drives.map((d) => d.company)].filter(Boolean))] as string[];
  const { current, previous } = companyRoster(c.contacts, c.history, q);
  const recipients = excelRecipients(c.contacts, c.history, q);
  const v = q ? company360(q, { contacts: c.contacts, drives: c.drives, responses: c.responses, apps: c.apps }) : null;

  return (
    <div className="space-y-5">
      <Card title="Company 360°" bodyClass="p-3">
        <form className="flex flex-wrap gap-2">
          <input type="hidden" name="tab" value="companies" />
          <select name="company" defaultValue={q} aria-label="Company" className="input w-auto min-w-56 py-1.5">
            <option value="">Choose a company…</option>
            {all.sort().map((x) => <option key={x}>{x}</option>)}
          </select>
          <button className="btn-navy py-1.5 text-xs whitespace-nowrap">Open</button>
        </form>
      </Card>

      {!q && <Empty>Pick a company to see its HRs, drives and alumni.</Empty>}

      {q && v && (
        <>
          <RecordHeader
            name={q}
            code="Company 360°"
            status={<Badge tone={current.length ? "green" : "slate"}>{current.length ? `${current.length} current HR${current.length === 1 ? "" : "s"}` : "No current HR"}</Badge>}
          />
          <div className="grid gap-3 sm:grid-cols-4 xl:grid-cols-8">
            <Kpi label="Current HRs" value={current.length} tone="green" />
            <Kpi label="Previous HRs" value={previous.length} />
            <Kpi label="Completed drives" value={v.completed} />
            <Kpi label="Upcoming drives" value={v.upcoming} />
            <Kpi label="Student interests" value={v.pipeline.interested} />
            <Kpi label="Selected" value={v.pipeline.selected} tone="green" />
            <Kpi label="Joined" value={v.pipeline.joined} tone="green" />
            <Kpi label="Alumni working" value={v.alumni.length} />
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
            <Card title="HRs at this company" bodyClass="p-0 overflow-x-auto">
              <div className="p-3">
                <DataGrid
                  fileName={`company-hrs-${q}`}
                  empty="No HR on file for this company."
                  columns={[{ key: "n", label: "HR name" }, { key: "c", label: "Current company" }, { key: "e", label: "Latest email" }, { key: "o", label: "Owner" }, { key: "s", label: "Status" }]}
                  rows={[...current.map((h) => [h, "Current HR"] as const), ...previous.map((h) => [h, "Previous HR"] as const)].map(([h, label]) => {
                    const owner = [h.assigned_to, h.alt_assigned_to].filter(Boolean).join(", ");
                    return {
                      key: h.id,
                      values: [`${h.full_name} ${h.hr_code ?? ""}`, h.current_company, h.email ?? "missing", owner, label],
                      cells: [
                        <span key="n"><Link href={hLink(h.id)} className="font-medium text-navy hover:text-brand">{h.full_name}</Link><div className="text-[11px] text-muted">{h.hr_code}</div></span>,
                        <span key="c" className="text-xs">{h.current_company ?? "—"}</span>,
                        <span key="e" className="text-xs">{h.email ?? <span className="text-red-600">missing</span>}</span>,
                        <span key="o" className="text-xs">{owner || "—"}</span>,
                        <Badge key="s" tone={label === "Current HR" ? "green" : "slate"}>{label}</Badge>,
                      ],
                    };
                  })}
                />
              </div>
            </Card>
            <Card title="Placement Excel recipient" bodyClass="p-3">
              <p className="mb-3 text-xs text-muted">Only a current HR with a verified official email receives the student sheet. Previous HRs stay reachable for references, never for submissions.</p>
              {recipients.map((h) => (
                <div key={h.id} className="mb-2 rounded-[5px] border border-emerald-200 bg-emerald-50 p-2.5">
                  <div className="text-[13px] font-medium text-navy">{h.full_name}</div>
                  <div className="text-xs text-emerald-800">{h.email}</div>
                </div>
              ))}
              {!recipients.length && <div className="rounded-[5px] border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">No current HR with a verified email — the sheet cannot be sent for this company.</div>}
            </Card>
          </div>

          <Card title={`MasterVLSI alumni working at ${q} (${v.alumni.length})`} bodyClass="p-0 overflow-x-auto">
            <div className="p-3">
              <DataGrid
                fileName={`alumni-at-${q}`}
                empty="No alumni placed here yet. They become references for future hiring."
                columns={[{ key: "s", label: "Student" }, { key: "r", label: "Role" }, { key: "j", label: "Joined" }, { key: "h", label: "Recruited through" }]}
                rows={v.alumni.map((a) => {
                  const s = c.students.find((x) => x.id === a.student_id);
                  return {
                    key: a.id,
                    values: [s?.full_name ?? a.student_id.slice(0, 8), a.role, a.doj, a.hr_name],
                    cells: [
                      <Link key="s" href={`/students/${a.student_id}`} className="font-medium text-navy hover:text-brand">{s?.full_name ?? a.student_id.slice(0, 8)}</Link>,
                      <span key="r" className="text-xs">{a.role ?? "—"}</span>,
                      <span key="j" className="text-xs">{fmtDate(a.doj)}</span>,
                      <span key="h" className="text-xs">{a.hr_name ?? "—"}</span>,
                    ],
                  };
                })}
              />
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

/** §17 Feedback with the action taken and who owns it. */
export function feedback(c: HCtx) {
  const open = c.feedback.filter((f) => f.status !== "closed");
  return (
    <div className="space-y-5">
      <Card title={`HR Feedback (${c.feedback.length})`} bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName="hr-feedback"
            minWidth="min-w-[60rem]"
            empty="No feedback recorded yet."
            columns={[
              { key: "c", label: "Company" }, { key: "h", label: "Name / HR" }, { key: "f", label: "Details" }, { key: "a", label: "Action" },
              { key: "o", label: "Owner" }, { key: "d", label: "Due" }, { key: "s", label: "Status" }, { key: "x", label: "" },
            ]}
            rows={c.feedback.map((f) => {
              const sent = SENTIMENTS.find(([k]) => k === f.sentiment)?.[1];
              const st = f.status === "in_progress" ? "In progress" : f.status === "closed" ? "Closed" : "Open";
              return {
                key: f.id,
                values: [f.company, hrNameOf(c, f.hr_id), `${sent ?? ""} ${f.feedback}`, f.action, f.assigned_to, f.due_on, st, ""],
                cells: [
                  <span key="c" className="text-xs">{f.company ?? "—"}</span>,
                  <span key="h" className="text-xs"><HrOf c={c} id={f.hr_id} /></span>,
                  <span key="f" className="text-xs"><Badge tone={sentimentTone(f.sentiment)}>{sent}</Badge> {f.feedback}</span>,
                  <span key="a" className="text-xs">{f.action ?? "—"}</span>,
                  <span key="o" className="text-xs">{f.assigned_to ?? "—"}</span>,
                  <span key="d" className="text-xs">{fmtDate(f.due_on)}</span>,
                  <Badge key="s" tone={f.status === "closed" ? "green" : f.status === "in_progress" ? "blue" : "amber"}>{st}</Badge>,
                  f.status !== "closed" ? <form key="x" action={closeFeedbackAction.bind(null, f.id)}><input type="hidden" name="back" value="/hr-contacts?tab=feedback" /><button className="text-xs text-muted hover:text-brand">Close</button></form> : null,
                ],
              };
            })}
          />
        </div>
      </Card>
      <form action={addFeedbackAction}>
        <FormSection title="Record feedback">
          <FormGroup title="Feedback" first>
            <FormGrid cols={3}>
              <SelectField label="HR" name="hr_id" required blank="HR…">
                {c.contacts.map((h) => <option key={h.id} value={h.id}>{h.full_name}{h.current_company ? ` — ${h.current_company}` : ""}</option>)}
              </SelectField>
              <SelectField label="Drive" name="drive_id" blank="Drive (optional)…">{c.drives.map((d) => <option key={d.id} value={d.id}>{d.company} — {fmtDate(d.drive_date)}</option>)}</SelectField>
              <SelectField label="Sentiment" name="sentiment" options={SENTIMENTS} />
              <TextField label="What the HR said" name="feedback" required wide="full" />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Corrective action">
            <FormGrid cols={3}>
              <TextField label="Action to take" name="action" />
              <SelectField label="Owner" name="assigned_to" blank="Owner…">{c.staff.filter((s) => s.active !== false).map((s) => <option key={s.id}>{s.full_name}</option>)}</SelectField>
              <TextField label="Due" name="due_on" type="date" />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">Record feedback</button></FormActions>
        </FormSection>
      </form>
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi label="Feedback records" value={c.feedback.length} />
        <Kpi label="Open actions" value={open.length} tone={open.length ? "amber" : undefined} />
        <Kpi label="Concerns" value={c.feedback.filter((f) => f.sentiment === "concern").length} tone="red" />
        <Kpi label="Positive" value={c.feedback.filter((f) => f.sentiment === "positive").length} tone="green" />
      </div>
    </div>
  );
}

/** §18 The staff-wise activity report over any period. */
export function reports(c: HCtx) {
  const period = typeof c.sp.period === "string" ? c.sp.period : "day";
  const pick = (k: string) => (typeof c.sp[k] === "string" ? (c.sp[k] as string) : "");
  const valid = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const shiftDays = (n: number) => new Date(c.now - n * 86_400_000).toISOString().slice(0, 10);

  // Custom takes the two dates given; the named periods end today.
  let from = c.today, to = c.today;
  if (period === "week") from = shiftDays(6);
  else if (period === "month") from = shiftDays(29);
  else if (period === "year") from = shiftDays(364);
  else if (period === "custom") {
    from = valid(pick("from")) ? pick("from") : shiftDays(6);
    to = valid(pick("to")) ? pick("to") : c.today;
  } else if (valid(pick("date"))) { from = pick("date"); to = pick("date"); }
  if (from > to) [from, to] = [to, from];

  const rows = dailyReport(from, to, { contacts: c.contacts, calls: c.calls, acts: c.acts, reqs: c.reqs, drives: c.drives, tasks: c.tasks });
  const metrics: [string, keyof (typeof rows)[number]][] = [
    ["HRs allocated", "allocated"], ["HRs contacted", "contacted"], ["Connected", "connected"], ["Not connected", "not_connected"],
    ["New HR contacts", "new_hrs"], ["Follow-ups completed", "follow_ups"], ["Hiring requirements", "requirements"],
    ["Drives confirmed", "drives_confirmed"], ["Activities completed", "tasks_done"], ["Activities pending", "tasks_pending"],
  ];
  const periods: [string, string][] = [["day", "Today"], ["week", "Last 7 days"], ["month", "Last 30 days"], ["year", "Last year"], ["custom", "Custom"]];

  return (
    <div className="space-y-5">
      <Card title="Staff activity report" bodyClass="p-3">
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          {periods.map(([k, l]) => (
            <Link key={k} href={`/hr-contacts?tab=reports&period=${k}`} className={chip(period === k)}>{l}</Link>
          ))}
        </div>
        {period === "custom" ? (
          <form className="flex flex-wrap items-center gap-2 text-xs">
            <input type="hidden" name="tab" value="reports" />
            <input type="hidden" name="period" value="custom" />
            <input type="date" name="from" defaultValue={from} aria-label="From" className="input w-auto py-1.5" />
            <span className="text-muted">to</span>
            <input type="date" name="to" defaultValue={to} aria-label="To" className="input w-auto py-1.5" />
            <button className="btn-navy py-1.5 text-xs whitespace-nowrap">Show</button>
          </form>
        ) : (
          <form className="flex flex-wrap items-center gap-2 text-xs">
            <input type="hidden" name="tab" value="reports" />
            <input type="date" name="date" defaultValue={to} aria-label="Report date" className="input w-auto py-1.5" />
            <button className="btn-navy py-1.5 text-xs whitespace-nowrap">Show a single day</button>
          </form>
        )}
      </Card>
      <Card title={from === to ? `Activity on ${fmtDate(from)}` : `Activity from ${fmtDate(from)} to ${fmtDate(to)}`} bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName={`hr-staff-activity-${from}-${to}`}
            empty="No staff activity in this period."
            columns={[{ key: "_a", label: "Activity" }, ...rows.map((r) => ({ key: r.staff, label: r.staff, align: "right" as const })), { key: "_t", label: "Total", align: "right" }]}
            rows={rows.length ? metrics.map(([label, key]) => {
              const vals = rows.map((r) => Number(r[key]));
              const total = vals.reduce((a, n) => a + n, 0);
              return { key: label, values: [label, ...vals, total], cells: [<span key="l" className="text-xs">{label}</span>, ...vals, <span key="t" className="font-medium">{total}</span>] };
            }) : []}
          />
        </div>
      </Card>
    </div>
  );
}
