import { CalendarCheck, CalendarOff, UserRound, Wallet } from "lucide-react";
import Link from "@/components/link";
import { FormActions, FormGrid, FormGroup, FormSection, RecordEditor, SelectField, TextField } from "@/components/form-sections";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, Empty, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { addDays, fmtDate, inr, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import type { Appraisal, Branch, StaffAttStatus } from "@/lib/types";
import { saveRowAction } from "../crm-actions";
import { saveStaffAction } from "../actions";
import { AddStaffForm } from "@/components/add-staff-form";
import { Flash } from "@/components/student360";
import { addLeaveAction, addTaskAction, decideLeaveAction, generatePayrollAction, markPayrollPaidAction, markStaffAttendanceAction, toggleTaskAction } from "../module-actions";

export const metadata = { title: "Staff & HR" };

const ATT: Record<StaffAttStatus, string> = { present: "P", half_day: "½", leave: "L", absent: "A" };
const attTone: Record<StaffAttStatus, string> = {
  present: "bg-emerald-100 text-emerald-800",
  half_day: "bg-amber-100 text-amber-800",
  leave: "bg-blue-100 text-blue-800",
  absent: "bg-red-100 text-red-800",
};

export default async function HrPage({ searchParams }: PageProps<"/hr">) {
  const sp = await searchParams;
  const today = todayISO();
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : today.slice(0, 7);
  const days = Array.from({ length: 14 }, (_, k) => addDays(today, -13 + k));

  const repo = await getRepo();
  const company = sp.company === "enrich" ? "enrich" : "mastervlsi";
  const [tasksAll, staffAll, att, leavesAll, payrollAll] = await Promise.all([repo.tasks(), repo.staff(), repo.staffAttendance(days[0] < date ? days[0] : date, today > date ? today : date), repo.leaveRequests(), repo.payroll(month)]);
  const staff = staffAll.filter((x) => (x.company ?? "mastervlsi") === company);
  const [branches, appraisals] = await Promise.all([repo.list<Branch>("branches"), repo.list<Appraisal>("staff_appraisals", { order: { column: "created_at", ascending: false } })]);
  const companyBranches = branches.filter((b) => b.company === company);
  const companyName = company === "enrich" ? "Enrich Silicon" : "MasterVLSI";
  const ids = new Set(staff.map((x) => x.id));
  const tasks = tasksAll.filter((t) => ids.has(t.staff_id));
  const leaves = leavesAll.filter((l) => ids.has(l.staff_id));
  const payroll = payrollAll.filter((p) => ids.has(p.staff_id));
  const name = new Map(staff.map((s) => [s.id, s.full_name]));
  const mark = (staffId: string, d: string) => att.find((a) => a.staff_id === staffId && a.att_date === d)?.status;
  const todayMarks = staff.map((s) => mark(s.id, today));
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  const ATT_LABEL: Record<StaffAttStatus, string> = { present: "Present", half_day: "Half day", leave: "Leave", absent: "Absent" };

  return (
    <>
      <PageHeader
        title="Staff & HR"
        subtitle="Staff records, daily staff attendance, leave requests and monthly payroll — kept separately for each company."
        actions={
          <div className="flex gap-1 text-xs">
            {([["mastervlsi", "MasterVLSI"], ["enrich", "Enrich Silicon"]] as const).map(([k, l]) => (
              <a key={k} href={`/hr?company=${k}`} className={`rounded-[5px] border px-3 py-1.5 ${company === k ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>{l}</a>
            ))}
          </div>
        }
      />
      <Flash sp={sp} />
      <FormSection id="add-staff" title={`Add staff member — ${companyName}`} note="Appears in letters, tasks, payroll, lead allocation and the calendar" className="mb-5">
        <AddStaffForm back={`/hr?company=${company}`} company={company} branches={companyBranches} />
        {!staff.length && <p className="mt-2 text-xs text-brand">No staff yet. Add your team here.</p>}
      </FormSection>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Staff" value={staff.length} />
        <Stat label="Present today" value={todayMarks.filter((m) => m === "present" || m === "half_day").length} tone="green" hint={`${todayMarks.filter((m) => !m).length} not marked`} />
        <Stat label="Pending leave requests" value={leaves.filter((l) => l.status === "pending").length} tone="amber" />
        <Stat label="Monthly payroll" value={inr(staff.reduce((a, s) => a + Number(s.monthly_salary ?? 0), 0))} tone="blue" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title="Staff attendance (last 14 days)" icon={<CalendarCheck size={15} />} bodyClass="p-0 overflow-x-auto">
          <table className="table text-xs">
            <thead><tr><th>Staff</th>{days.map((d) => <th key={d} className="px-1 text-center">{d.slice(8)}</th>)}</tr></thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id}>
                  <td className="whitespace-nowrap font-medium"><Link href={`/hr/staff/${s.id}`} className="hover:text-brand">{s.full_name}</Link></td>
                  {days.map((d) => {
                    const m = mark(s.id, d);
                    return <td key={d} className="px-1 text-center">{m ? <span className={`inline-block w-5 rounded ${attTone[m]}`}>{ATT[m]}</span> : <span className="text-slate-300">·</span>}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Mark attendance">
          <form className="mb-3 flex items-end gap-2">
            <TextField label="Attendance date" name="date" type="date" value={date} max={today} />
            <button className="btn-ghost">Load</button>
          </form>
          <form key={`${date}:${staff.map((s) => mark(s.id, date) ?? "").join(",")}`} action={markStaffAttendanceAction}>
            <input type="hidden" name="date" value={date} />
            {staff.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 border-b border-line py-1.5 text-sm last:border-0">
                <span>{s.full_name}</span>
                <select name={`att_${s.id}`} defaultValue={mark(s.id, date) ?? "present"} aria-label={`${s.full_name} attendance`} className="input w-auto py-1">
                  <option value="present">Present</option><option value="half_day">Half day</option><option value="leave">Leave</option><option value="absent">Absent</option>
                </select>
              </div>
            ))}
            <button className="btn-primary mt-3 w-full">Save attendance for {fmtDate(date)}</button>
          </form>
        </Card>
      </div>

      <Card title={`Daily tasks (${tasks.filter((t) => !t.done).length} open)`} icon={<CalendarCheck size={15} />} className="mt-5" bodyClass="p-0 overflow-x-auto">
        <form action={addTaskAction} className="border-b border-line p-4">
          <FormGroup title="Assign a task" first>
            <FormGrid cols={4}>
              <SelectField label="Assign to" name="staff_id" required options={staff.map((s) => [s.id, s.full_name] as const)} />
              <TextField label="Task" name="title" required placeholder="e.g. Evaluate assignment 3" wide />
              <TextField label="Due date" name="due_date" type="date" value={today} />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">Assign task</button></FormActions>
        </form>
        <div className="p-3">
          <DataGrid
            fileName="staff-tasks"
            empty="No tasks yet."
            columns={[{ key: "s", label: "Staff" }, { key: "t", label: "Task" }, { key: "d", label: "Due" }, { key: "st", label: "Status" }]}
            rows={tasks.slice(0, 15).map((t) => ({
              key: t.id,
              values: [name.get(t.staff_id), t.title, t.due_date, t.done ? "Done" : "Open"],
              cells: [
                <Link key="s" href={`/hr/staff/${t.staff_id}?tab=tasks`} className="font-medium hover:text-brand">{name.get(t.staff_id)}</Link>,
                <span key="t" className={t.done ? "text-muted line-through" : ""}>{t.title}</span>,
                <span key="d" className={!t.done && t.due_date && t.due_date < today ? "text-red-600" : ""}>{fmtDate(t.due_date)}</span>,
                <form key="st" action={toggleTaskAction.bind(null, t.id, !t.done)}><button><Badge tone={t.done ? "green" : "amber"}>{t.done ? "Done" : "Open"}</Badge></button></form>,
              ],
            }))}
          />
        </div>
      </Card>

      <Card title="Leave requests" icon={<CalendarOff size={15} />} className="mt-5" bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName="leave-requests"
            empty="No leave requests."
            columns={[{ key: "s", label: "Staff" }, { key: "d", label: "Dates" }, { key: "t", label: "Type" }, { key: "r", label: "Reason" }, { key: "st", label: "Status" }, { key: "a", label: "" }]}
            rows={leaves.map((l) => ({
              key: l.id,
              values: [name.get(l.staff_id), `${l.from_date}${l.to_date !== l.from_date ? ` → ${l.to_date}` : ""}`, l.leave_type, l.reason, l.status, ""],
              cells: [
                <Link key="s" href={`/hr/staff/${l.staff_id}?tab=leave`} className="font-medium hover:text-brand">{name.get(l.staff_id)}</Link>,
                <span key="d">{fmtDate(l.from_date)}{l.to_date !== l.from_date && ` → ${fmtDate(l.to_date)}`}</span>,
                <span key="t" className="capitalize">{l.leave_type}</span>,
                <span key="r" className="text-sm text-muted">{l.reason ?? "—"}</span>,
                <Badge key="st" tone={l.status === "approved" ? "green" : l.status === "rejected" ? "red" : "amber"}>{l.status}</Badge>,
                <span key="a" className="whitespace-nowrap text-xs">
                  {l.status === "pending" && (
                    <>
                      <form action={decideLeaveAction.bind(null, l.id, "approved")} className="inline"><button className="text-emerald-700 hover:underline">Approve</button></form>
                      {" · "}
                      <form action={decideLeaveAction.bind(null, l.id, "rejected")} className="inline"><button className="text-brand hover:underline">Reject</button></form>
                    </>
                  )}
                </span>,
              ],
            }))}
          />
        </div>
        <form action={addLeaveAction} className="border-t border-line p-4">
          <FormGroup title="Add a leave request" first>
            <FormGrid cols={4}>
              <SelectField label="Staff" name="staff_id" required options={staff.map((s) => [s.id, s.full_name] as const)} />
              <TextField label="From" name="from_date" type="date" required value={today} />
              <TextField label="To" name="to_date" type="date" required value={today} />
              <SelectField label="Leave type" name="leave_type" options={[["casual", "Casual"], ["sick", "Sick"], ["earned", "Earned"], ["unpaid", "Unpaid"]]} />
              <TextField label="Reason" name="reason" wide="full" />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">+ Add leave</button></FormActions>
        </form>
      </Card>

      <Card
        title={`Payroll · ${month}`}
        icon={<Wallet size={15} />}
        className="mt-5"
        bodyClass="p-0 overflow-x-auto"
        actions={
          <form action={generatePayrollAction} className="flex items-center gap-1">
            <input type="hidden" name="company" value={company} />
            <input type="month" name="month" defaultValue={month} aria-label="Payroll month" className="input w-auto py-1 text-xs" />
            <button className="btn-primary py-1 text-xs">Generate</button>
          </form>
        }
      >
        <div className="p-3">
          <DataGrid
            fileName={`payroll-${company}-${month}`}
            minWidth="min-w-[56rem]"
            empty={`No payroll for ${month} yet. Pick the month and press Generate. Absent days are unpaid and half days count ½.`}
            footer={<>Gross {inr(payroll.reduce((a, p) => a + Number(p.gross), 0))} · Net {inr(payroll.reduce((a, p) => a + Number(p.net), 0))}</>}
            columns={[
              { key: "s", label: "Staff" }, { key: "w", label: "Working days", align: "right" }, { key: "p", label: "Paid days", align: "right" }, { key: "g", label: "Gross", align: "right" },
              { key: "d", label: "Deductions", align: "right" }, { key: "n", label: "Net", align: "right" }, { key: "st", label: "Status" }, { key: "a", label: "" },
            ]}
            rows={payroll.map((p) => ({
              key: p.id,
              values: [name.get(p.staff_id), p.working_days, p.paid_days, Number(p.gross), Number(p.deductions), Number(p.net), p.status, ""],
              cells: [
                <Link key="s" href={`/hr/staff/${p.staff_id}?tab=payroll`} className="font-medium hover:text-brand">{name.get(p.staff_id)}</Link>,
                p.working_days,
                p.paid_days,
                inr(p.gross),
                <span key="d" className="text-brand">{Number(p.deductions) ? `− ${inr(p.deductions)}` : "—"}</span>,
                <span key="n" className="font-semibold">{inr(p.net)}</span>,
                <span key="st"><StatusBadge status={p.status} />{p.paid_at && <div className="text-[11px] text-muted">{fmtDate(p.paid_at)}</div>}</span>,
                <span key="a" className="whitespace-nowrap text-xs">
                  {p.status === "pending" && <form action={markPayrollPaidAction.bind(null, p.id)} className="inline"><button className="text-emerald-700 hover:underline">Mark paid</button></form>}
                  {" · "}
                  <Link href={`/documents?template=payslip&subject=staff:${p.staff_id}`} className="hover:text-brand">Payslip</Link>
                </span>,
              ],
            }))}
          />
        </div>
      </Card>

      <Card title="Performance appraisals" icon={<UserRound size={15} />} className="mt-5" bodyClass="p-0 overflow-x-auto">
        <div className="p-3">
          <DataGrid
            fileName="appraisals"
            empty="No appraisals yet."
            columns={[{ key: "s", label: "Staff" }, { key: "p", label: "Period" }, { key: "r", label: "Rating" }, { key: "i", label: "Increment", align: "right" }, { key: "n", label: "New monthly", align: "right" }, { key: "c", label: "Comments" }]}
            rows={appraisals.filter((a) => ids.has(a.staff_id)).map((a) => {
              const st = staff.find((x) => x.id === a.staff_id);
              const nm = Number(st?.monthly_salary ?? 0) * (1 + Number(a.increment_pct) / 100);
              return {
                key: a.id,
                values: [st?.full_name, a.period, a.rating, `${a.increment_pct}%`, nm, a.comments],
                cells: [
                  <Link key="s" href={`/hr/staff/${a.staff_id}?tab=appraisals`} className="font-medium hover:text-brand">{st?.full_name}</Link>,
                  a.period,
                  <span key="r">{"★".repeat(a.rating)}<span className="text-slate-300">{"★".repeat(5 - a.rating)}</span></span>,
                  `${a.increment_pct}%`,
                  inr(nm),
                  <span key="c" className="text-xs">{a.comments}</span>,
                ],
              };
            })}
          />
        </div>
        <form action={saveRowAction.bind(null, "staff_appraisals")} className="border-t border-line p-4">
          <FormGroup title="Add an appraisal" first>
            <FormGrid cols={4}>
              <SelectField label="Staff" name="staff_id" required options={staff.map((x) => [x.id, x.full_name] as const)} />
              <TextField label="Period" name="period" required placeholder="e.g. FY 2026-27" />
              <SelectField label="Rating" name="rating" options={[5, 4, 3, 2, 1].map((r) => [String(r), `${r} ★`] as const)} />
              <TextField label="Increment %" name="increment_pct" type="number" />
              <TextField label="Comments" name="comments" wide="full" />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">+ Add appraisal</button></FormActions>
        </form>
      </Card>

      <Card title={`Staff records (${staff.length})`} icon={<UserRound size={15} />} className="mt-5" actions={<a href="#add-staff" className="text-xs text-brand">+ Add staff member</a>}>
        <div className="mb-4">
          <DataGrid
            fileName={`staff-${company}`}
            minWidth="min-w-[64rem]"
            empty="No staff records yet."
            footer={<>Monthly payroll {inr(staff.reduce((a, s) => a + Number(s.monthly_salary ?? 0), 0))}</>}
            columns={[
              { key: "n", label: "Name" }, { key: "c", label: "Employee code" }, { key: "d", label: "Designation" }, { key: "dp", label: "Department" },
              { key: "b", label: "Branch" }, { key: "m", label: "Mobile" }, { key: "e", label: "Email" }, { key: "j", label: "Joined" },
              { key: "s", label: "Monthly salary", align: "right" }, { key: "t", label: "Today" }, { key: "o", label: "Record" },
            ]}
            rows={staff.map((s) => {
              const m = mark(s.id, today);
              return {
                key: s.id,
                values: [s.full_name, s.employee_code, s.designation, s.department, s.branch_id ? branchName.get(s.branch_id) : "All branches", s.phone, s.email, s.joining_date, Number(s.monthly_salary ?? 0), m ? ATT_LABEL[m] : "Not marked", ""],
                cells: [
                  <Link key="n" href={`/hr/staff/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>,
                  <span key="c" className="font-mono text-[11px]">{s.employee_code}</span>,
                  s.designation ?? "—",
                  s.department ?? "—",
                  <span key="b" className="text-xs">{s.branch_id ? branchName.get(s.branch_id) : "All branches"}</span>,
                  s.phone ?? "—",
                  <span key="e" className="text-xs">{s.email ?? "—"}</span>,
                  fmtDate(s.joining_date),
                  inr(Number(s.monthly_salary ?? 0)),
                  m ? <span key="t" className={`inline-block rounded px-1.5 text-[11px] ${attTone[m]}`}>{ATT_LABEL[m]}</span> : <span key="t" className="text-[11px] text-muted">Not marked</span>,
                  <Link key="o" href={`/hr/staff/${s.id}`} className="text-[11px] text-brand underline">Open record</Link>,
                ],
              };
            })}
          />
        </div>
        {staff.length > 0 && <h3 className="mb-2 text-[13px] font-semibold text-navy">Quick edit</h3>}
        {staff.map((s) => (
          <RecordEditor key={s.id} title={<Link href={`/hr/staff/${s.id}`} className="hover:text-brand hover:underline">{s.full_name}</Link>} meta={[s.employee_code, s.designation, s.department].filter(Boolean).join(" · ")} badge={<Link href={`/hr/staff/${s.id}`} className="text-[11px] text-brand underline">Open record</Link>}>
            <form action={saveStaffAction}>
              <input type="hidden" name="id" value={s.id} />
              <FormGroup title="Personal information" first>
                <FormGrid cols={4}>
                  <TextField label="Full name" name="full_name" value={s.full_name} required wide />
                  <TextField label="Email" name="email" type="email" value={s.email} />
                  <TextField label="Mobile" name="phone" value={s.phone} />
                </FormGrid>
              </FormGroup>
              <FormGroup title="Employment details">
                <FormGrid cols={4}>
                  <TextField label="Employee code" name="employee_code" value={s.employee_code} required />
                  <TextField label="Designation" name="designation" value={s.designation} />
                  <TextField label="Department" name="department" value={s.department} />
                  <TextField label="Joining date" name="joining_date" type="date" value={s.joining_date} />
                  <TextField label="Monthly salary (₹)" name="monthly_salary" type="number" value={s.monthly_salary} />
                  <SelectField label="Branch" name="branch_id" value={s.branch_id ?? ""} blank="All branches" options={companyBranches.map((b) => [b.id, b.name] as const)} hint="Staff with a branch see only that branch's students" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">Save</button></FormActions>
            </form>
          </RecordEditor>
        ))}
        {!staff.length && <Empty>No staff records yet.</Empty>}
      </Card>
    </>
  );
}
