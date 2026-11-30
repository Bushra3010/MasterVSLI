import Link from "next/link";
import type { ReactNode } from "react";
import { CheckField, FormActions, FormGrid, FormSection, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { Kpi } from "@/components/student360";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card } from "@/components/ui";
import { companyRoster, staffRelationships } from "@/lib/hr";
import { contributionFor, dailyReport, pipelineFor } from "@/lib/hr-drives";
import { fmtDate, istDateTime } from "@/lib/format";
import { CONFIRMATIONS, confirmationTone, HR_SOURCES, HR_STAGES, RELATIONSHIP_STATUSES, relationshipTone, type Drive, type HrContact, type HrDriveTask } from "@/lib/types";
import type { HCtx } from "./tabs";
import { addHrAction, bulkImportHrAction, completeTaskAction, createHrDriveAction } from "./actions";

/*
 * The ERP 360 reference layout of each HR & Placement section. Every value comes from data we hold;
 * where the reference names something we do not store, the closest real value is shown under an honest name.
 * This file only imports types from ./tabs so the three tab files never import each other in a cycle.
 */

const DAY = 86_400_000;
const hLink = (id: string) => `/hr-contacts/${id}`;
const dateOf = (iso?: string | null) => (iso ? iso.slice(0, 10) : null);
const norm = (v?: string | null) => (v ?? "").trim().toLowerCase();
const relLabel = (k?: string | null) => RELATIONSHIP_STATUSES.find(([x]) => x === k)?.[1] ?? "New";
const confLabel = (k?: string | null) => CONFIRMATIONS.find(([x]) => x === k)?.[1] ?? "Pending";
const activeStaff = (c: HCtx) => c.staff.filter((s) => s.active !== false);
const pick = (c: HCtx, k: string) => (typeof c.sp[k] === "string" ? (c.sp[k] as string) : "");

/** The date the drive's "reconfirm with HR" reminder falls due (lead days before the interview, 7 by default). */
export const reminderDate = (d: Drive) =>
  d.drive_date ? new Date(Date.parse(d.drive_date.slice(0, 10) + "T00:00:00Z") - (d.reminder_lead_days ?? 7) * DAY).toISOString().slice(0, 10) : null;

export const upcomingDrives = (c: HCtx) =>
  c.drives.filter((d) => (dateOf(d.drive_date) ?? "") >= c.today).sort((a, b) => (a.drive_date ?? "").localeCompare(b.drive_date ?? ""));

const interestedIn = (c: HCtx, driveId: string) => c.responses.filter((r) => r.drive_id === driveId && r.response === "yes").length;

/** Every company we know of: where an HR works or worked, and where a drive ran. */
const allCompanies = (c: HCtx) => {
  const seen = new Map<string, string>();
  for (const x of [...c.contacts.map((h) => h.current_company), ...c.history.map((h) => h.company), ...c.drives.map((d) => d.company)])
    if (x && !seen.has(norm(x))) seen.set(norm(x), x.trim());
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
};

function HrOf({ c, id }: { c: HCtx; id?: string | null }) {
  const x = id ? c.contacts.find((h) => h.id === id) : undefined;
  return x ? <Link href={hLink(x.id)} className="text-navy hover:text-brand">{x.full_name}</Link> : <span className="text-muted">—</span>;
}
const hrName = (c: HCtx, id?: string | null) => (id ? c.contacts.find((h) => h.id === id)?.full_name ?? "" : "");

/** Company / role · HR · Date · 7-day reminder · Owner · Interested · Status — on the Dashboard and Upcoming Drives. */
export function DriveTable({ c, rows, fileName, toolbar }: { c: HCtx; rows: Drive[]; fileName: string; toolbar?: ReactNode }) {
  return (
    <DataGrid
      fileName={fileName}
      minWidth="min-w-[52rem]"
      toolbar={toolbar}
      empty={<>No upcoming drives. <Link href="/hr-contacts?tab=create-drive" className="text-brand hover:underline">Create one</Link>.</>}
      columns={[
        { key: "c", label: "Company / role" }, { key: "h", label: "HR" }, { key: "d", label: "Date" }, { key: "r", label: "7-day reminder" },
        { key: "o", label: "Owner" }, { key: "i", label: "Interested", align: "right" }, { key: "s", label: "Status" },
      ]}
      rows={rows.map((d) => {
        const n = interestedIn(c, d.id);
        const st = confLabel(d.confirmation);
        return {
          key: d.id,
          values: [`${d.company} ${d.job_role ?? ""}`, hrName(c, d.hr_id), dateOf(d.drive_date), reminderDate(d), d.coordinator, n, st],
          cells: [
            <Link key="c" href={`/hr-contacts?tab=drives&drive=${d.id}`} className="hover:text-brand"><div className="text-[13px] font-medium text-navy">{d.company}</div><div className="text-[11px] text-muted">{d.job_role}</div></Link>,
            <span key="h" className="text-xs"><HrOf c={c} id={d.hr_id} /></span>,
            <span key="d" className="text-xs">{fmtDate(d.drive_date)}</span>,
            <span key="r" className={`text-xs ${(reminderDate(d) ?? "9") <= c.today ? "font-medium text-amber-700" : ""}`}>{fmtDate(reminderDate(d))}</span>,
            <span key="o" className="text-xs">{d.coordinator ?? "—"}</span>,
            n,
            <Badge key="s" tone={confirmationTone(d.confirmation)}>{st}</Badge>,
          ],
        };
      })}
    />
  );
}

/** Company · Activity · Due · Staff · Done — the drive reminder tasks, with "Mark done" on pending ones. */
export function TaskTable({ c, rows, fileName, back, empty }: { c: HCtx; rows: HrDriveTask[]; fileName: string; back: string; empty: string }) {
  const drive = (id?: string | null) => c.drives.find((d) => d.id === id);
  return (
    <DataGrid
      fileName={fileName}
      empty={empty}
      columns={[{ key: "c", label: "Company" }, { key: "a", label: "Activity" }, { key: "d", label: "Due" }, { key: "s", label: "Staff" }, { key: "x", label: "Done" }]}
      rows={[...rows].sort((a, b) => a.due_on.localeCompare(b.due_on)).map((t) => {
        const d = drive(t.drive_id);
        const late = t.status === "pending" && t.due_on < c.today;
        return {
          key: t.id,
          values: [d?.company ?? "—", t.title, t.due_on, t.assigned_to, t.status === "done" ? "Done" : t.status === "skipped" ? "Skipped" : late ? "Overdue" : "Pending"],
          cells: [
            d ? <Link key="c" href={`/hr-contacts?tab=drives&drive=${d.id}`} className="font-medium text-navy hover:text-brand">{d.company}</Link> : <span key="c">—</span>,
            <span key="a" className="text-xs">{t.title}</span>,
            <span key="d" className={`text-xs ${late ? "text-red-600" : ""}`}>{fmtDate(t.due_on)}</span>,
            <span key="s" className="text-xs">{t.assigned_to ?? "—"}</span>,
            t.status === "done" ? <Badge key="x" tone="green">Done</Badge>
              : t.status === "skipped" ? <Badge key="x" tone="slate">Skipped</Badge>
              : <form key="x" action={completeTaskAction.bind(null, t.id)}><input type="hidden" name="back" value={back} /><button className="text-xs text-brand hover:underline">Mark done</button></form>,
          ],
        };
      })}
    />
  );
}

/** HR · Owner · Strong connections · Next follow-up · Action — Staff Relations and Follow-ups. */
function RelationsTable({ c, rows, fileName, empty }: { c: HCtx; rows: HrContact[]; fileName: string; empty: string }) {
  return (
    <DataGrid
      fileName={fileName}
      minWidth="min-w-[48rem]"
      empty={empty}
      columns={[{ key: "h", label: "HR" }, { key: "o", label: "Owner" }, { key: "s", label: "Strong connections" }, { key: "n", label: "Next follow-up" }, { key: "a", label: "Action" }]}
      rows={rows.map((h) => {
        const strong = staffRelationships(c.calls, h.id).filter((r) => r.strength === "strong").map((r) => r.staff).join(", ");
        const late = h.next_follow_up && Date.parse(h.next_follow_up) < c.now;
        return {
          key: h.id,
          values: [`${h.full_name} ${h.current_company ?? ""}`, h.assigned_to ?? "Unassigned", strong, h.next_follow_up, ""],
          cells: [
            <span key="h"><Link href={hLink(h.id)} className="font-medium text-navy hover:text-brand">{h.full_name}</Link><div className="text-[11px] text-muted">{h.current_company ?? "—"}</div></span>,
            <span key="o" className="text-xs">{h.assigned_to ?? "Unassigned"}</span>,
            <span key="s" className="text-xs">{strong || "—"}</span>,
            <span key="n" className={`text-xs ${late ? "text-red-600" : ""}`}>{h.next_follow_up ? istDateTime(h.next_follow_up) : "—"}</span>,
            <span key="a" className="flex gap-3 text-xs">
              <Link href={`${hLink(h.id)}?tab=conversations`} className="text-brand hover:underline">Connect</Link>
              <Link href={`${hLink(h.id)}?tab=relationship`} className="text-brand hover:underline">Allocate</Link>
            </span>,
          ],
        };
      })}
    />
  );
}

/* -------------------------------------------------------------------------- */

/** Dashboard: HR control center, relationship pipeline, upcoming drives, priority reminders, and every HR on file. */
export function refDashboard(c: HCtx) {
  const up = upcomingDrives(c);
  const p = pipelineFor(new Set(c.drives.map((d) => d.id)), c.responses, c.apps);
  const due = c.tasks.filter((t) => t.status === "pending" && t.due_on <= c.today);
  return (
    <div className="space-y-5">
      <Card title="HR control center" bodyClass="p-3">
        <div className="grid gap-3 sm:grid-cols-4 xl:grid-cols-8">
          <Kpi label="Companies" value={allCompanies(c).length} />
          <Kpi label="HR contacts" value={c.contacts.length} />
          <Kpi label="Strong relationships" value={c.contacts.filter((h) => h.relationship_status === "strong").length} tone="green" />
          <Kpi label="Upcoming drives" value={up.length} />
          <Kpi label="Within 7 days" value={up.filter((d) => (reminderDate(d) ?? "9") <= c.today).length} tone="amber" />
          <Kpi label="Student interests" value={p.interested} />
          <Kpi label="Joined" value={p.joined} tone="green" />
          <Kpi label="Due reminders" value={due.length} tone={due.length ? "red" : undefined} />
        </div>
      </Card>

      <Card title="Relationship pipeline" bodyClass="p-3">
        <div className="grid gap-2 sm:grid-cols-4 xl:grid-cols-8">
          {HR_STAGES.map((s) => (
            <Link key={s.key} href={`/hr-contacts?tab=pipeline#${s.key}`} className={`rounded-[5px] border border-t-4 border-line bg-white px-3 py-2 hover:bg-slate-50 ${s.bar}`}>
              <div className="text-[11px] text-muted">{s.label}</div>
              <div className="text-lg font-semibold tabular-nums text-navy">{c.contacts.filter((h) => (h.stage ?? "new_hr") === s.key).length}</div>
            </Link>
          ))}
        </div>
      </Card>

      <Card title={`Upcoming drives (${up.length})`} bodyClass="p-3">
        <DriveTable c={c} rows={up} fileName="hr-dashboard-upcoming-drives" />
      </Card>

      <Card title={`Priority reminders (${due.length})`} bodyClass="p-3">
        <TaskTable c={c} rows={due} fileName="hr-dashboard-priority-reminders" back="/hr-contacts?tab=dashboard" empty="No drive reminder is due today or overdue." />
      </Card>

      <Card title={`All HR contacts (${c.contacts.length})`} bodyClass="p-3">
        <DataGrid
          fileName="hr-contacts-all"
          minWidth="min-w-[44rem]"
          empty={<>No HR on file yet. <Link href="/hr-contacts?tab=add" className="text-brand hover:underline">Add one</Link>.</>}
          columns={[{ key: "h", label: "HR" }, { key: "c", label: "Company" }, { key: "o", label: "Owner" }, { key: "r", label: "Relationship" }]}
          rows={c.contacts.map((h) => ({
            key: h.id,
            values: [`${h.full_name} ${h.hr_code ?? ""}`, h.current_company, h.assigned_to ?? "Unassigned", relLabel(h.relationship_status)],
            cells: [
              <span key="h"><Link href={hLink(h.id)} className="font-medium text-navy hover:text-brand">{h.full_name}</Link><div className="text-[11px] text-muted">{h.hr_code ?? "—"}</div></span>,
              <span key="c" className="text-xs">{h.current_company ?? "—"}</span>,
              <span key="o" className="text-xs">{h.assigned_to ?? "Unassigned"}</span>,
              <Badge key="r" tone={relationshipTone(h.relationship_status)}>{relLabel(h.relationship_status)}</Badge>,
            ],
          }))}
        />
      </Card>
    </div>
  );
}

/** HR Database: current and previous HR search by name / mobile / email and company. */
export function refDatabase(c: HCtx) {
  const q = pick(c, "q").trim().toLowerCase();
  const co = pick(c, "company");
  const worked = (h: HrContact) => [h.current_company, ...c.history.filter((x) => x.hr_id === h.id).map((x) => x.company)];
  const shown = c.contacts.filter((h) =>
    (!q || [h.full_name, h.phone, h.email, h.personal_email].some((v) => v?.toLowerCase().includes(q)) || (h.phone ?? "").replace(/\D/g, "").includes(q.replace(/\D/g, "") || "\u0000"))
    && (!co || worked(h).some((x) => norm(x) === norm(co))));

  return (
    <Card title={`Current and previous HR search (${shown.length} of ${c.contacts.length})`} bodyClass="p-0">
      <form className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <input type="hidden" name="tab" value="database" />
        <input name="q" defaultValue={pick(c, "q")} placeholder="Name / mobile / email" aria-label="Search HR by name, mobile or email" className="input min-w-56 flex-1" />
        <select name="company" defaultValue={co} aria-label="Company" className="input w-auto min-w-48">
          <option value="">All companies</option>
          {allCompanies(c).map((x) => <option key={x}>{x}</option>)}
        </select>
        <button className="btn-navy py-1.5 text-xs whitespace-nowrap">Search</button>
      </form>
      <div className="p-3">
        <DataGrid
          fileName="hr-search"
          minWidth="min-w-[60rem]"
          empty="No HR matches that search."
          columns={[
            { key: "h", label: "HR / email" }, { key: "pc", label: "Previous → Current" }, { key: "l", label: "Last contacted by" },
            { key: "s", label: "Strong connections" }, { key: "d", label: "Drives / joined" },
          ]}
          rows={shown.map((h) => {
            const prev = [...new Set([...c.history.filter((x) => x.hr_id === h.id && x.to_date).map((x) => x.company), h.previous_company]
              .filter((x): x is string => Boolean(x) && norm(x) !== norm(h.current_company)))];
            const last = c.calls.filter((x) => x.hr_id === h.id).sort((a, b) => b.call_date.localeCompare(a.call_date))[0];
            const strong = staffRelationships(c.calls, h.id).filter((r) => r.strength === "strong").map((r) => r.staff).join(", ");
            const k = contributionFor(h.id, c.drives, c.responses, c.apps);
            const path = `${prev.length ? prev.join(", ") : "—"} → ${h.current_company ?? "—"}`;
            return {
              key: h.id,
              values: [`${h.full_name} ${h.email ?? ""}`, path, last ? `${last.by_name ?? ""} ${last.call_date}` : "", strong, `${k.drives} / ${k.joined}`],
              cells: [
                <span key="h"><Link href={hLink(h.id)} className="font-medium text-navy hover:text-brand">{h.full_name}</Link><div className="text-[11px] text-muted">{h.email ?? <span className="text-red-600">email missing</span>}</div></span>,
                <span key="pc" className="text-xs"><span className="text-muted">{prev.length ? prev.join(", ") : "—"}</span> → <span className="font-medium text-navy">{h.current_company ?? "—"}</span></span>,
                <span key="l" className="text-xs">{last ? <>{last.by_name ?? "—"}<div className="text-[11px] text-muted">{fmtDate(last.call_date)}</div></> : <span className="text-muted">Not contacted</span>}</span>,
                <span key="s" className="text-xs">{strong || "—"}</span>,
                <span key="d" className="text-xs tabular-nums">{k.drives} / {k.joined}</span>,
              ],
            };
          })}
        />
      </div>
    </Card>
  );
}

/** Companies: the company master built from every HR stint and drive. Companies have no table of their own, so there is no add form. */
export function refCompanies(c: HCtx) {
  const names = allCompanies(c);
  return (
    <Card title={`Company master (${names.length})`} bodyClass="p-3">
      <p className="mb-2 text-[11px] text-muted">A company appears here once an HR works there or a drive is created for it. Add a company by adding its HR or creating its drive.</p>
      <DataGrid
        fileName="hr-company-master"
        empty="No companies yet."
        columns={[
          { key: "c", label: "Company" }, { key: "cu", label: "Current HRs", align: "right" }, { key: "p", label: "Previous HRs", align: "right" },
          { key: "u", label: "Upcoming", align: "right" }, { key: "j", label: "Joined", align: "right" },
        ]}
        rows={names.map((name) => {
          const { current, previous } = companyRoster(c.contacts, c.history, name);
          const drives = c.drives.filter((d) => norm(d.company) === norm(name));
          const upcoming = drives.filter((d) => (dateOf(d.drive_date) ?? "") >= c.today).length;
          const joined = pipelineFor(new Set(drives.map((d) => d.id)), c.responses, c.apps).joined;
          return {
            key: name,
            values: [name, current.length, previous.length, upcoming, joined],
            cells: [
              <Link key="c" href={`/hr-contacts?tab=companies&company=${encodeURIComponent(name)}`} className="font-medium text-navy hover:text-brand">{name}</Link>,
              current.length, previous.length, upcoming, joined,
            ],
          };
        })}
      />
    </Card>
  );
}

/** Add HR: individual HR registration, the reference's flat form. Saved through the same duplicate-checked action. */
export function refAdd(c: HCtx) {
  const staffOpts = activeStaff(c).map((s) => <option key={s.id}>{s.full_name}</option>);
  return (
    <form action={addHrAction}>
      <input type="hidden" name="back" value="/hr-contacts?tab=add" />
      <FormSection title="Individual HR registration" note="A permanent HR ID is issued on save. Mobile, email and LinkedIn are checked against every HR on file.">
        <FormGrid cols={3}>
          <TextField label="Full name" name="full_name" required />
          <TextField label="Company" name="current_company" />
          <TextField label="Official email" name="email" type="email" />
          <TextField label="Mobile" name="phone" />
          <TextField label="Designation" name="designation" />
          <TextField label="Department" name="department" />
          <TextField label="Location" name="city" />
          <TextField label="LinkedIn" name="linkedin" />
          <TextField label="Personal email" name="personal_email" type="email" />
          <SelectField label="Source / reference" name="source" blank options={Object.entries(HR_SOURCES)} />
          <TextField label="Introduced by" name="introduced_by" />
          <SelectField label="Assigned staff" name="assigned_to" blank="Unassigned">{staffOpts}</SelectField>
          <TextField label="Joining date" name="joined_on" type="date" />
          <TextField label="Next follow-up" name="next_follow_up" type="date" />
          <div className="col-span-full"><CheckField label="Add anyway even if an HR with these details already exists" name="confirm_duplicate" value="1" inline /></div>
        </FormGrid>
        <FormActions><button className="btn-primary">Save</button></FormActions>
      </FormSection>
    </form>
  );
}

/** Bulk Import: paste CSV rows; invalid and duplicate rows are skipped. */
export function refBulk() {
  return (
    <form action={bulkImportHrAction}>
      <FormSection title="Bulk HR registration" note="One HR per line. A header line starting with “Name” is ignored. Rows without a name, or without a valid email or 10-digit mobile, and rows whose mobile or email is already on file are skipped.">
        <FormGrid cols={1}>
          <TextAreaField label="Paste CSV: Name,Company,Email,Mobile" name="csv" rows={10} required placeholder={"Name,Company,Email,Mobile\nPriya Sharma,Qualcomm,priya@example.com,9876543210"} />
        </FormGrid>
        <FormActions><button className="btn-primary">Validate and import</button></FormActions>
      </FormSection>
    </form>
  );
}

/** Staff Relations: who owns each HR and which staff have a strong relationship with them. */
export function refRelations(c: HCtx) {
  return (
    <Card title={`Staff relations (${c.contacts.length})`} bodyClass="p-3">
      <RelationsTable c={c} rows={c.contacts} fileName="hr-staff-relations" empty="No HR on file yet." />
    </Card>
  );
}

/** Follow-ups: HRs with a next follow-up set, earliest (overdue) first. */
export function refFollowups(c: HCtx) {
  const rows = c.contacts.filter((h) => h.next_follow_up).sort((a, b) => (a.next_follow_up ?? "").localeCompare(b.next_follow_up ?? ""));
  const overdue = rows.filter((h) => Date.parse(h.next_follow_up!) < c.now).length;
  return (
    <Card title={`Follow-ups (${rows.length}${overdue ? `, ${overdue} overdue` : ""})`} bodyClass="p-3">
      <RelationsTable c={c} rows={rows} fileName="hr-follow-ups" empty="No HR has a follow-up date set." />
    </Card>
  );
}

/** Create Drive: one form that creates the placement drive with its HR-side configuration. */
export function refCreateDrive(c: HCtx) {
  const co = pick(c, "company").trim();
  const current = co ? companyRoster(c.contacts, c.history, co).current : [];
  const hrs = co ? current : c.contacts;
  const emails = current.map((h) => (current.length > 1 ? `${h.full_name}: ${h.email ?? "missing"}` : h.email ?? "missing")).join("; ");
  return (
    <div className="space-y-5">
      <Card title="Company" bodyClass="p-3">
        <form className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="tab" value="create-drive" />
          <input name="company" defaultValue={co} list="hr-company-list" placeholder="Company" aria-label="Company" className="input w-auto min-w-64" />
          <datalist id="hr-company-list">{allCompanies(c).map((x) => <option key={x} value={x} />)}</datalist>
          <button className="btn-navy py-1.5 text-xs whitespace-nowrap">Show current HRs</button>
        </form>
        <p className="mt-2 text-[11px] text-muted">Choose the company first to list only its current HRs and their official email.</p>
      </Card>
      <form action={createHrDriveAction}>
        <FormSection title="Create drive">
          <FormGrid cols={3}>
            <TextField label="Company" name="company" value={co} required />
            <SelectField label="Current HR" name="hr_id" blank={co && !current.length ? "No current HR at this company" : "Current HR…"}>
              {hrs.map((h) => <option key={h.id} value={h.id}>{h.full_name}{co ? "" : h.current_company ? ` — ${h.current_company}` : ""}</option>)}
            </SelectField>
            <TextField label="Official email" name="official_email_view" value={co ? emails || "No current HR on file" : "Choose the company first"} readOnly aria-readonly />
            <SelectField label="Coordinator" name="coordinator" blank="Coordinator…">{activeStaff(c).map((s) => <option key={s.id}>{s.full_name}</option>)}</SelectField>
            <TextField label="Role" name="job_role" required />
            <TextField label="Vacancies" name="vacancies" type="number" min={0} />
            <TextField label="Eligibility" name="eligibility" />
            <TextField label="Package" name="ctc" placeholder="e.g. 6–8 LPA" />
            <TextField label="Interview date" name="drive_date" type="date" />
            <TextField label="Interest closes" name="interest_close_date" type="date" />
            <TextField label="Excel submission" name="excel_due_date" type="date" />
            <SelectField label="Interview mode" name="interview_mode" options={["Online", "Offline", "Hybrid"]} />
            <TextField label="Venue / link" name="location" />
            <SelectField label="Status" name="confirmation" value="tentative" options={CONFIRMATIONS} />
            <SelectField label="Sending mode" name="sending_mode" options={[["after_approval", "After approval"], ["automatic", "Automatic"]]} />
          </FormGrid>
          <FormActions note="Interest closes at 10:00 and the Excel is due at 12:00 India time. The 7-day reminder sequence is created on save.">
            <button className="btn-primary">Save drive</button>
          </FormActions>
        </FormSection>
      </form>
    </div>
  );
}

/** Reminders: the automatic reminder schedule, every step generated for every drive. */
export function refReminders(c: HCtx) {
  return (
    <Card title={`Automatic reminder schedule (${c.tasks.length})`} bodyClass="p-3">
      <TaskTable c={c} rows={c.tasks} fileName="hr-reminder-schedule" back="/hr-contacts?tab=reminders" empty="No reminder steps yet. Create a drive with an interview date to generate them." />
    </Card>
  );
}

/** Reports: daily staff activity for one date, then each staff member's placement contribution. */
export function refReports(c: HCtx) {
  const raw = pick(c, "day");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : c.today;
  const daily = dailyReport(day, day, { contacts: c.contacts, calls: c.calls, acts: c.acts, reqs: c.reqs, drives: c.drives, tasks: c.tasks });
  const names = [...new Set([...c.contacts.map((h) => h.assigned_to), ...c.drives.map((d) => d.coordinator)].filter(Boolean) as string[])].sort();
  return (
    <div className="space-y-5">
      <Card title={`Daily staff activity — ${fmtDate(day)}`} bodyClass="p-3">
        <form className="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <input type="hidden" name="tab" value="reports" />
          <input type="date" name="day" defaultValue={day} aria-label="Activity date" className="input w-auto py-1.5" />
          <button className="btn-navy py-1.5 text-xs whitespace-nowrap">Show</button>
        </form>
        <DataGrid
          fileName={`hr-daily-staff-activity-${day}`}
          empty="No staff activity on this date."
          columns={[{ key: "s", label: "Staff" }, { key: "i", label: "Interactions", align: "right" }, { key: "c", label: "Connected", align: "right" }, { key: "n", label: "Not connected", align: "right" }]}
          rows={daily.map((r) => ({ key: r.staff, values: [r.staff, r.contacted, r.connected, r.not_connected], cells: [<span key="s" className="font-medium text-navy">{r.staff}</span>, r.contacted, r.connected, r.not_connected] }))}
        />
      </Card>
      <Card title="Placement contribution" bodyClass="p-3">
        <p className="mb-2 text-[11px] text-muted">Drives are the drives the staff member coordinates; Interested and Joined count students on those drives.</p>
        <DataGrid
          fileName="hr-staff-placement-contribution"
          empty="No HR is allocated and no drive has a coordinator yet."
          columns={[{ key: "s", label: "Staff" }, { key: "a", label: "Allocated HRs", align: "right" }, { key: "d", label: "Drives", align: "right" }, { key: "i", label: "Interested", align: "right" }, { key: "j", label: "Joined", align: "right" }]}
          rows={names.map((s) => {
            const mine = c.drives.filter((d) => d.coordinator === s);
            const p = pipelineFor(new Set(mine.map((d) => d.id)), c.responses, c.apps);
            const v = [c.contacts.filter((h) => h.assigned_to === s).length, mine.length, p.interested, p.joined];
            return { key: s, values: [s, ...v], cells: [<span key="s" className="font-medium text-navy">{s}</span>, ...v] };
          })}
        />
      </Card>
    </div>
  );
}

/** Alumni: students placed at a company, from their placement records. Managed on each student's placement tab, so no form here. */
export function refAlumni(c: HCtx) {
  const placed = c.apps.filter((a) => a.status === "placed").sort((a, b) => a.company.localeCompare(b.company));
  return (
    <Card title={`Alumni (${placed.length})`} bodyClass="p-3">
      <p className="mb-2 text-[11px] text-muted">Students marked placed in their placement records. Add or update one from the student&apos;s record.</p>
      <DataGrid
        fileName="hr-alumni"
        minWidth="min-w-[44rem]"
        empty="No student has been marked placed yet."
        columns={[{ key: "c", label: "Company" }, { key: "n", label: "Name / HR" }, { key: "d", label: "Details" }]}
        rows={placed.map((a) => {
          const s = c.students.find((x) => x.id === a.student_id);
          const details = [a.role, a.package, a.job_location, a.doj ? `joined ${fmtDate(a.doj)}` : null].filter(Boolean).join(" · ");
          return {
            key: a.id,
            values: [a.company, `${s?.full_name ?? ""} ${a.hr_name ?? ""}`, details],
            cells: [
              <span key="c" className="font-medium text-navy">{a.company}</span>,
              <span key="n"><Link href={`/students/${a.student_id}`} className="text-[13px] text-navy hover:text-brand">{s?.full_name ?? a.student_id.slice(0, 8)}</Link><div className="text-[11px] text-muted">{a.hr_name ? `via ${a.hr_name}` : "HR not recorded"}</div></span>,
              <span key="d" className="text-xs">{details || "—"}</span>,
            ],
          };
        })}
      />
    </Card>
  );
}

/** Settings: administration note and the HR data export. Nothing destructive. */
export function refSettings(c: HCtx) {
  return (
    <Card title="Administration" bodyClass="p-4">
      <p className="text-[13px] text-[#475569]">
        HR records keep a permanent HR ID for life; company changes add history rather than overwrite it. Reminder steps are generated from each drive&apos;s interview date
        and its 7-day lead time. Export the HR master below for a backup or for Excel.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link href="/api/export/hr_contacts" prefetch={false} className="btn-primary">Export HR database (CSV)</Link>
        <span className="text-[11px] text-muted">{c.contacts.length} HR contacts · {c.history.length} employment records · {c.drives.length} drives</span>
      </div>
    </Card>
  );
}
