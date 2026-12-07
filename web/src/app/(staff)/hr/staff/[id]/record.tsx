import Link from "@/components/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { FormActions, FormGrid, FormGroup, RecordHeader, SelectField, TextField } from "@/components/form-sections";
import { RecordForm, RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Badge, PageHeader, StatusBadge } from "@/components/ui";
import { addDays, daysBetween, fmtDate, inr, istDateTime, titleCase, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { getSession, isAdmin } from "@/lib/session";
import type { Appraisal, AuditRow, Branch, LeaveRequest, Letter, PayrollRow, StaffAttendance, StaffAttStatus } from "@/lib/types";
import { saveRowAction } from "../../../crm-actions";
import { saveStaffAction } from "../../../actions";
import { StaffLoginButton } from "./staff-login";
import { addLeaveAction, addTaskAction, decideLeaveAction, markPayrollPaidAction, markStaffAttendanceAction, toggleTaskAction } from "../../../module-actions";

/** The staff record, laid out like ERP 360's record pages: one tab per part of the staff member. */
export const STAFF_TABS = [
  { id: "overview", label: "Overview" },
  { id: "personal", label: "Personal Information" },
  { id: "employment", label: "Employment" },
  { id: "attendance", label: "Attendance" },
  { id: "leave", label: "Leave" },
  { id: "payroll", label: "Payroll" },
  { id: "tasks", label: "Tasks" },
  { id: "appraisals", label: "Appraisals" },
  { id: "letters", label: "Letters & Documents" },
  { id: "history", label: "History" },
];

const ATT: Record<StaffAttStatus, string> = { present: "P", half_day: "½", leave: "L", absent: "A" };
const attTone: Record<StaffAttStatus, string> = {
  present: "bg-emerald-100 text-emerald-800",
  half_day: "bg-amber-100 text-amber-800",
  leave: "bg-blue-100 text-blue-800",
  absent: "bg-red-100 text-red-800",
};
const ATT_DAYS = 60;

const dash = <span className="text-slate-300">—</span>;
const v = (x: ReactNode) => (x === null || x === undefined || x === "" ? dash : x);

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
function Register({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="grid-edit min-w-[40rem] text-[13px]">
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="px-2 py-1.5">{v(c)}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={head.length} className="px-2 py-2 text-muted">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="rounded-[9px] border border-[#dce4ed] bg-white p-4 shadow-sm">
    <h2 className="mb-3 text-[15px] font-bold text-[#23354b]">{title}</h2>
    {children}
  </section>
);

const Summary = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
    <h3 className="text-[15px] font-bold text-[#23354b]">{title}</h3>
    <div className="mt-1 text-[13px]">{children}</div>
  </section>
);

const leaveTone = (s: LeaveRequest["status"]) => (s === "approved" ? "green" : s === "rejected" ? "red" : "amber");
const stars = (r: number) => <>{"★".repeat(r)}<span className="text-slate-300">{"★".repeat(Math.max(0, 5 - r))}</span></>;
const fmtChange = (x: unknown) => (x === null || x === undefined ? "—" : typeof x === "object" ? JSON.stringify(x) : String(x));

export async function StaffRecord({ id, initial }: { id: string; initial?: string }) {
  const repo = await getRepo();
  const today = todayISO();
  const from = addDays(today, -(ATT_DAYS - 1));
  const [staffAll, branches, me] = await Promise.all([repo.staff(), repo.list<Branch>("branches", { order: { column: "name" } }), getSession()]);
  const s = staffAll.find((x) => x.id === id);
  if (!s) notFound();
  const company = s.company ?? "mastervlsi";
  const companyName = company === "enrich" ? "Enrich Silicon" : "MasterVLSI";
  const companyBranches = branches.filter((b) => b.company === company);
  const admin = isAdmin(me);

  const [att, leaves, payroll, tasks, appraisals, letters, audit] = await Promise.all([
    repo.list<StaffAttendance>("staff_attendance", { eq: { staff_id: id }, gte: { att_date: from }, lte: { att_date: today } }).catch(() => [] as StaffAttendance[]),
    repo.list<LeaveRequest>("leave_requests", { eq: { staff_id: id }, order: { column: "from_date", ascending: false } }).catch(() => [] as LeaveRequest[]),
    repo.list<PayrollRow>("payroll", { eq: { staff_id: id }, order: { column: "month", ascending: false } }).catch(() => [] as PayrollRow[]),
    repo.tasks(id).catch(() => []),
    repo.list<Appraisal>("staff_appraisals", { eq: { staff_id: id }, order: { column: "created_at", ascending: false } }).catch(() => [] as Appraisal[]),
    repo.list<Letter>("issued_letters", { eq: { staff_id: id }, order: { column: "issued_at", ascending: false } }).catch(() => [] as Letter[]),
    admin
      ? repo.list<AuditRow>("audit_log", { eq: { table_name: "staff", record_id: id }, order: { column: "at", ascending: false }, limit: 50 }).catch(() => [] as AuditRow[])
      : Promise.resolve([] as AuditRow[]),
  ]);

  const mark = new Map(att.map((a) => [a.att_date, a.status]));
  const todayMark = mark.get(today);
  const count = (st: StaffAttStatus, since = from) => att.filter((a) => a.status === st && a.att_date >= since).length;
  const last30 = addDays(today, -29);
  const openTasks = tasks.filter((t) => !t.done);
  const overdue = openTasks.filter((t) => t.due_date && t.due_date < today);
  const pendingLeave = leaves.filter((l) => l.status === "pending");
  const unpaid = payroll.filter((p) => p.status === "pending");
  const branch = companyBranches.find((b) => b.id === s.branch_id)?.name ?? branches.find((b) => b.id === s.branch_id)?.name;
  const tenure = s.joining_date ? daysBetween(s.joining_date, today) : null;
  const tenureText = tenure === null || tenure < 0 ? null : tenure >= 365 ? `${Math.floor(tenure / 365)} yr ${Math.floor((tenure % 365) / 30)} mo` : `${Math.floor(tenure / 30)} mo ${tenure % 30} d`;
  const latestAppraisal = appraisals[0];

  // Attendance: one row per month in the window, one column per day of month.
  const months = [...new Set(Array.from({ length: ATT_DAYS }, (_, k) => addDays(from, k).slice(0, 7)))].reverse();
  const daysIn = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
  const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

  const staffHidden = <input type="hidden" name="staff_id" value={s.id} />;

  // History: everything dated about this staff member, newest first.
  const history: [string, string][] = [
    ...leaves.map((l) => [l.created_at ?? l.from_date, `Leave request (${titleCase(l.leave_type)}) ${fmtDate(l.from_date)}${l.to_date !== l.from_date ? ` → ${fmtDate(l.to_date)}` : ""} — ${l.status}`] as [string, string]),
    ...tasks.map((t) => [t.created_at ?? t.due_date ?? "", `Task assigned: ${t.title}`] as [string, string]),
    ...tasks.filter((t) => t.done && t.done_at).map((t) => [t.done_at!, `Task done: ${t.title}`] as [string, string]),
    ...appraisals.map((a) => [a.created_at ?? "", `Appraisal ${a.period}: ${a.rating}★, increment ${a.increment_pct}%`] as [string, string]),
    ...letters.map((l) => [l.issued_at, `${titleCase(l.template)} issued (${l.serial_no})${l.revoked ? " — revoked" : ""}`] as [string, string]),
    ...payroll.filter((p) => p.paid_at).map((p) => [p.paid_at!, `Salary for ${p.month} paid: ${inr(p.net)}`] as [string, string]),
    ...(s.joining_date ? [[s.joining_date, `Joined ${companyName}${s.designation ? ` as ${s.designation}` : ""}`] as [string, string]] : []),
  ]
    .filter(([d]) => d)
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0));

  return (
    <RecordTabs tabs={STAFF_TABS} initial={initial}>
      <PageHeader
        title="Staff Management 360°"
        subtitle={`${s.full_name} · ${s.employee_code}${s.designation ? ` · ${s.designation}` : ""}${s.department ? ` · ${s.department}` : ""} · ${companyName}`}
        actions={<><Link href={`/hr?company=${company}`} className="btn-ghost">All staff</Link><Link href={`/hr?company=${company}#add-staff`} className="btn-save">+ Add staff</Link></>}
        tabs={<RecordTabStrip label="Staff sections" />}
      />
      <RecordHeader
        name={s.full_name}
        code={s.employee_code}
        status={
          <span className="flex flex-wrap items-center gap-2">
            {(s.designation || s.department) && <span className="text-[#475569]">{[s.designation, s.department].filter(Boolean).join(" · ")}</span>}
            <Badge tone={company === "enrich" ? "violet" : "blue"}>{companyName}</Badge>
            {s.active === false ? <Badge tone="red">Inactive</Badge> : <Badge tone="green">Active</Badge>}
          </span>
        }
      >
        <a href={`/documents?subject=staff:${s.id}`} className="btn-ghost py-1 text-xs">Issue letter</a>
        <Link href={`/documents?template=payslip&subject=staff:${s.id}`} className="btn-ghost py-1 text-xs">Payslip</Link>
        {admin && <StaffLoginButton staffId={s.id} hasLogin={Boolean(s.user_id)} />}
      </RecordHeader>

      {/* The editable parts (Personal Information, Employment) are one form: saveStaffAction rebuilds the whole staff row. */}
      <RecordForm action={saveStaffAction}>
        <input type="hidden" name="id" value={s.id} />
        <TabPanel id="personal">
          <section className="rounded-[9px] border border-[#dce4ed] bg-white p-4 shadow-sm">
            <FormGroup title="Personal information" first>
              <FormGrid cols={4}>
                <TextField label="Full name" name="full_name" value={s.full_name} required wide />
                <TextField label="Email" name="email" type="email" value={s.email} />
                <TextField label="Mobile" name="phone" value={s.phone} />
              </FormGrid>
            </FormGroup>
          </section>
        </TabPanel>
        <TabPanel id="employment">
          <section className="rounded-[9px] border border-[#dce4ed] bg-white p-4 shadow-sm">
            <FormGroup title="Employment details" first>
              <FormGrid cols={4}>
                <TextField label="Employee code" name="employee_code" value={s.employee_code} required />
                <TextField label="Designation" name="designation" value={s.designation} />
                <TextField label="Department" name="department" value={s.department} />
                <TextField label="Joining date" name="joining_date" type="date" value={s.joining_date} />
                <TextField label="Monthly salary (₹)" name="monthly_salary" type="number" value={s.monthly_salary} />
                <SelectField label="Branch" name="branch_id" value={s.branch_id ?? ""} blank="All branches" options={companyBranches.map((b) => [b.id, b.name] as const)} hint="Staff with a branch see only that branch's students" />
              </FormGrid>
            </FormGroup>
          </section>
        </TabPanel>
        <TabPanel id="personal" also={["employment"]}>
          <FormActions note="Saves personal and employment details together"><button className="btn-primary">Save</button></FormActions>
        </TabPanel>
      </RecordForm>

      <TabPanel id="overview" className="space-y-3">
        <h2 className="text-[16px] font-bold text-[#23354b]">Complete staff overview</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          <Summary title={`Pending items (${openTasks.length + pendingLeave.length + unpaid.length})`}>
            <ul className="space-y-1">
              {overdue.length > 0 && <li className="text-red-700">{overdue.length} overdue task{overdue.length > 1 ? "s" : ""}</li>}
              {openTasks.length > 0 && <li className="text-amber-800">{openTasks.length} open task{openTasks.length > 1 ? "s" : ""}</li>}
              {pendingLeave.length > 0 && <li className="text-amber-800">{pendingLeave.length} leave request{pendingLeave.length > 1 ? "s" : ""} awaiting decision</li>}
              {unpaid.length > 0 && <li className="text-sky-800">Salary unpaid for {unpaid.map((p) => p.month).join(", ")}</li>}
              {!todayMark && <li className="text-sky-800">Today&apos;s attendance not marked</li>}
              {!openTasks.length && !pendingLeave.length && !unpaid.length && todayMark && <li className="text-emerald-700">Nothing pending</li>}
            </ul>
          </Summary>
          <Summary title="Attendance · last 30 days">
            <p>Present <b>{count("present", last30)}</b> · Half day <b>{count("half_day", last30)}</b> · Leave <b>{count("leave", last30)}</b> · Absent <b>{count("absent", last30)}</b></p>
            <p className="mt-1 text-muted">Today: {todayMark ? titleCase(todayMark) : "not marked"}</p>
          </Summary>
          <Summary title="Key figures">
            <p>Monthly salary <b>{s.monthly_salary ? inr(Number(s.monthly_salary)) : "—"}</b></p>
            <p>With us <b>{tenureText ?? "—"}</b>{s.joining_date && <span className="text-muted"> (since {fmtDate(s.joining_date)})</span>}</p>
            <p>Last appraisal <b>{latestAppraisal ? `${latestAppraisal.period} · ${latestAppraisal.rating}★` : "—"}</b> · Letters <b>{letters.length}</b></p>
          </Summary>
        </div>

        <Block title="Personal information" to="personal">
          <FieldTable rows={[["Full name", s.full_name], ["Employee code", s.employee_code], ["Email", s.email ? <a href={`mailto:${s.email}`} className="text-navy hover:text-brand">{s.email}</a> : null], ["Mobile", s.phone ? <a href={`tel:${s.phone}`} className="text-navy hover:text-brand">{s.phone}</a> : null]]} />
        </Block>
        <Block title="Employment" to="employment">
          <FieldTable rows={[
            ["Company", companyName], ["Branch", branch ?? "All branches"],
            ["Designation", s.designation], ["Department", s.department],
            ["Joining date", s.joining_date ? fmtDate(s.joining_date) : null], ["Monthly salary", s.monthly_salary ? inr(Number(s.monthly_salary)) : null],
            ["Status", s.active === false ? "Inactive" : "Active"], ["Counsellor", s.counsellor ? "Yes" : "No"],
          ]} />
        </Block>
        <Block title="Leave" to="leave">
          <Register head={["Dates", "Type", "Reason", "Status"]} rows={leaves.slice(0, 5).map((l) => [`${fmtDate(l.from_date)}${l.to_date !== l.from_date ? ` → ${fmtDate(l.to_date)}` : ""}`, titleCase(l.leave_type), l.reason, <Badge key="st" tone={leaveTone(l.status)}>{l.status}</Badge>])} empty="No leave requests." />
        </Block>
        <Block title="Payroll" to="payroll">
          <Register head={["Month", "Paid days", "Gross", "Net", "Status"]} rows={payroll.slice(0, 4).map((p) => [p.month, `${p.paid_days} / ${p.working_days}`, inr(p.gross), inr(p.net), <StatusBadge key="st" status={p.status} />])} empty="No payroll generated yet." />
        </Block>
        <Block title="Tasks" to="tasks">
          <Register head={["Task", "Due", "Status"]} rows={tasks.slice(0, 5).map((t) => [t.title, fmtDate(t.due_date), <Badge key="st" tone={t.done ? "green" : "amber"}>{t.done ? "Done" : "Open"}</Badge>])} empty="No tasks yet." />
        </Block>
        <Block title="Appraisals" to="appraisals">
          <Register head={["Period", "Rating", "Increment", "Comments"]} rows={appraisals.slice(0, 3).map((a) => [a.period, stars(a.rating), `${a.increment_pct}%`, a.comments])} empty="No appraisals yet." />
        </Block>
        <Block title="Letters & documents" to="letters">
          <Register head={["Letter", "Serial no.", "Issued"]} rows={letters.slice(0, 5).map((l) => [titleCase(l.template), l.serial_no, fmtDate(l.issued_at)])} empty="No letters issued yet." />
        </Block>
      </TabPanel>

      <TabPanel id="attendance" className="space-y-3">
        <Panel title={`Attendance · last ${ATT_DAYS} days`}>
          <p className="mb-2 text-[13px] text-[#475569]">
            Present {count("present")} · Half day {count("half_day")} · Leave {count("leave")} · Absent {count("absent")} · P = present, ½ = half day, L = leave, A = absent, · = not marked
          </p>
          <div className="overflow-x-auto">
            <table className="grid-edit text-[12px]">
              <thead>
                <tr><th>Month</th>{Array.from({ length: 31 }, (_, k) => <th key={k} className="px-1 text-center">{k + 1}</th>)}</tr>
              </thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m}>
                    <td className="whitespace-nowrap px-2 py-1.5 font-medium">{monthLabel(m)}</td>
                    {Array.from({ length: 31 }, (_, k) => {
                      const d = `${m}-${String(k + 1).padStart(2, "0")}`;
                      if (k + 1 > daysIn(m) || d < from || d > today) return <td key={k} className="bg-slate-50 px-1" />;
                      const st = mark.get(d);
                      return (
                        <td key={k} className="px-1 text-center" title={`${fmtDate(d)}${st ? ` · ${titleCase(st)}` : " · not marked"}`}>
                          {st ? <span className={`inline-block w-5 rounded ${attTone[st]}`}>{ATT[st]}</span> : <span className="text-slate-300">·</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Mark attendance for one day">
          <form key={`${today}:${todayMark ?? ""}`} action={markStaffAttendanceAction}>
            <FormGrid cols={4}>
              <TextField label="Attendance date" name="date" type="date" value={today} max={today} required />
              <SelectField label="Status" name={`att_${s.id}`} value={todayMark ?? "present"} options={[["present", "Present"], ["half_day", "Half day"], ["leave", "Leave"], ["absent", "Absent"]]} />
            </FormGrid>
            <FormActions><button className="btn-primary">Save attendance</button></FormActions>
          </form>
          <p className="mt-2 text-[12px] text-muted">Approving a leave request marks those days as leave. <Link href={`/hr?company=${company}`} className="text-brand underline">Mark the whole team on Staff & HR</Link></p>
        </Panel>
      </TabPanel>

      <TabPanel id="leave" className="space-y-3">
        <Panel title={`Leave requests (${leaves.length})`}>
          <Register
            head={["Dates", "Days", "Type", "Reason", "Status", ""]}
            rows={leaves.map((l) => [
              `${fmtDate(l.from_date)}${l.to_date !== l.from_date ? ` → ${fmtDate(l.to_date)}` : ""}`,
              daysBetween(l.from_date, l.to_date) + 1,
              titleCase(l.leave_type),
              l.reason,
              <Badge key="st" tone={leaveTone(l.status)}>{l.status}</Badge>,
              l.status === "pending" ? (
                <span key="act" className="whitespace-nowrap text-xs">
                  <form action={decideLeaveAction.bind(null, l.id, "approved")} className="inline"><button className="text-emerald-700 hover:underline">Approve</button></form>
                  {" · "}
                  <form action={decideLeaveAction.bind(null, l.id, "rejected")} className="inline"><button className="text-brand hover:underline">Reject</button></form>
                </span>
              ) : null,
            ])}
            empty="No leave requests."
          />
          <form action={addLeaveAction} className="mt-3 border-t border-[#dce4ed] pt-3">
            {staffHidden}
            <FormGroup title={`Add a leave request for ${s.full_name}`} first>
              <FormGrid cols={4}>
                <TextField label="From" name="from_date" type="date" required value={today} />
                <TextField label="To" name="to_date" type="date" required value={today} />
                <SelectField label="Leave type" name="leave_type" options={[["casual", "Casual"], ["sick", "Sick"], ["earned", "Earned"], ["unpaid", "Unpaid"]]} />
                <TextField label="Reason" name="reason" wide="full" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">+ Add leave</button></FormActions>
          </form>
        </Panel>
      </TabPanel>

      <TabPanel id="payroll" className="space-y-3">
        <Panel title={`Payroll (${payroll.length} month${payroll.length === 1 ? "" : "s"})`}>
          <Register
            head={["Month", "Working days", "Paid days", "Gross", "Deductions", "Net", "Status", ""]}
            rows={payroll.map((p) => [
              p.month,
              p.working_days,
              p.paid_days,
              inr(p.gross),
              Number(p.deductions) ? <span key="d" className="text-brand">− {inr(p.deductions)}</span> : null,
              <b key="n">{inr(p.net)}</b>,
              <span key="st"><StatusBadge status={p.status} />{p.paid_at && <span className="ml-1 text-[11px] text-muted">{fmtDate(p.paid_at)}</span>}</span>,
              <span key="act" className="whitespace-nowrap text-xs">
                {p.status === "pending" && <><form action={markPayrollPaidAction.bind(null, p.id)} className="inline"><button className="text-emerald-700 hover:underline">Mark paid</button></form>{" · "}</>}
                <Link href={`/documents?template=payslip&subject=staff:${s.id}`} className="hover:text-brand">Payslip</Link>
              </span>,
            ])}
            empty="No payroll generated yet."
          />
          <p className="mt-2 text-[12px] text-muted">Payroll is generated for the whole company by month: absent days are unpaid and half days count ½. <Link href={`/hr?company=${company}`} className="text-brand underline">Generate payroll on Staff & HR</Link></p>
        </Panel>
      </TabPanel>

      <TabPanel id="tasks" className="space-y-3">
        <Panel title={`Tasks (${openTasks.length} open)`}>
          <Register
            head={["Task", "Due", "Assigned", "Status"]}
            rows={tasks.map((t) => [
              <span key="t" className={t.done ? "text-muted line-through" : ""}>{t.title}</span>,
              <span key="d" className={!t.done && t.due_date && t.due_date < today ? "text-red-600" : ""}>{fmtDate(t.due_date)}</span>,
              t.created_at ? fmtDate(t.created_at) : null,
              <form key="st" action={toggleTaskAction.bind(null, t.id, !t.done)}><button><Badge tone={t.done ? "green" : "amber"}>{t.done ? "Done" : "Open"}</Badge></button></form>,
            ])}
            empty="No tasks yet."
          />
          <form action={addTaskAction} className="mt-3 border-t border-[#dce4ed] pt-3">
            {staffHidden}
            <FormGroup title={`Assign a task to ${s.full_name}`} first>
              <FormGrid cols={4}>
                <TextField label="Task" name="title" required placeholder="e.g. Evaluate assignment 3" wide />
                <TextField label="Due date" name="due_date" type="date" value={today} />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">Assign task</button></FormActions>
          </form>
        </Panel>
      </TabPanel>

      <TabPanel id="appraisals" className="space-y-3">
        <Panel title={`Performance appraisals (${appraisals.length})`}>
          <Register
            head={["Period", "Rating", "Increment", "New monthly", "Comments", "Recorded"]}
            rows={appraisals.map((a) => [a.period, stars(a.rating), `${a.increment_pct}%`, inr(Number(s.monthly_salary ?? 0) * (1 + Number(a.increment_pct) / 100)), a.comments, a.created_at ? fmtDate(a.created_at) : null])}
            empty="No appraisals yet."
          />
          <form action={saveRowAction.bind(null, "staff_appraisals")} className="mt-3 border-t border-[#dce4ed] pt-3">
            {staffHidden}
            <FormGroup title="Add an appraisal" first>
              <FormGrid cols={4}>
                <TextField label="Period" name="period" required placeholder="e.g. FY 2026-27" />
                <SelectField label="Rating" name="rating" options={[5, 4, 3, 2, 1].map((r) => [String(r), `${r} ★`] as const)} />
                <TextField label="Increment %" name="increment_pct" type="number" />
                <TextField label="Comments" name="comments" wide="full" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">+ Add appraisal</button></FormActions>
          </form>
        </Panel>
      </TabPanel>

      <TabPanel id="letters" className="space-y-3">
        <Panel title={`Letters & documents (${letters.length})`}>
          <Register
            head={["Document type", "Serial no.", "Issued", "Status", "Final PDF"]}
            rows={letters.map((l) => [titleCase(l.template), l.serial_no, fmtDate(l.issued_at), l.revoked ? <Badge key="r" tone="red">Revoked</Badge> : <Badge key="r" tone="green">Valid</Badge>, <Link key="o" href={`/documents/${l.serial_no}`} className="text-brand underline">Open</Link>])}
            empty="No letters issued yet."
          />
          <p className="mt-2 flex flex-wrap gap-3 text-[12px]">
            <a href={`/documents?subject=staff:${s.id}`} className="text-brand underline">Issue a letter (offer, appointment, experience…)</a>
            <Link href={`/documents?template=payslip&subject=staff:${s.id}`} className="text-brand underline">Issue a payslip</Link>
          </p>
        </Panel>
      </TabPanel>

      <TabPanel id="history" className="space-y-3">
        <Panel title="Activity timeline">
          <Register head={["Date", "Activity"]} rows={history.map(([d, a]) => [fmtDate(d), a])} empty="No activity yet." />
        </Panel>
        {admin && (
          <Panel title="Record changes (audit log)">
            <Register
              head={["When", "By", "Action", "Changes"]}
              rows={audit.map((r) => [
                istDateTime(r.at),
                r.user_email,
                titleCase(r.action),
                r.changes ? <span key="c" className="text-[12px]">{Object.entries(r.changes).map(([k, x]) => `${k}: ${fmtChange(x)}`).join(" · ")}</span> : null,
              ])}
              empty="No recorded changes."
            />
          </Panel>
        )}
      </TabPanel>
    </RecordTabs>
  );
}
