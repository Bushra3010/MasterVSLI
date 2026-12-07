import Link from "@/components/link";
import { notFound } from "next/navigation";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, ReadField, RecordHeader, SelectField, TextField } from "@/components/form-sections";
import { RecordForm, RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Badge, PageHeader } from "@/components/ui";
import { addDays, fmtDate, inr, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { requireStaff } from "@/lib/session";
import type { Client, Project, Timesheet } from "@/lib/types";
import { saveStaffAction } from "../../../actions";
import { saveRowAction } from "../../../crm-actions";
import { AddForm, Block, FieldTable, Panel, Register, Tiles } from "../../record-kit";
import { clientLink, projectLink, timesheetGrid } from "../../grids";

export const metadata = { title: "Employee record" };

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "personal", label: "Personal" },
  { id: "employment", label: "Employment" },
  { id: "timesheets", label: "Timesheets" },
  { id: "projects", label: "Projects" },
];

/** An Enrich Silicon employee, as an ERP 360 record. Personal and Employment share one save (it rewrites the whole staff record). */
export default async function EmployeeRecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  await requireStaff();
  const repo = await getRepo();
  const staff = await repo.staff();
  const e = staff.find((s) => s.id === id && s.company === "enrich");
  if (!e) notFound();
  const [allTimesheets, projects, clients] = await Promise.all([
    repo.list<Timesheet>("timesheets", { order: { column: "work_date", ascending: false } }),
    repo.list<Project>("projects", { order: { column: "name" } }),
    repo.list<Client>("clients", { order: { column: "name" } }),
  ]);
  const timesheets = allTimesheets.filter((t) => t.staff_id === id);
  const pname = new Map(projects.map((p) => [p.id, p.name]));
  const cname = new Map(clients.map((c) => [c.id, c.name]));
  const sname = new Map([[e.id, e.full_name]]);
  const hours = timesheets.reduce((a, t) => a + Number(t.hours), 0);
  const today = todayISO();
  const monthHours = timesheets.filter((t) => t.work_date.slice(0, 7) === today.slice(0, 7)).reduce((a, t) => a + Number(t.hours), 0);
  const weekHours = timesheets.filter((t) => t.work_date >= addDays(today, -7)).reduce((a, t) => a + Number(t.hours), 0);
  const worked = [...new Set(timesheets.map((t) => t.project_id))].map((pid) => {
    const mine = timesheets.filter((t) => t.project_id === pid);
    return { p: projects.find((x) => x.id === pid), pid, hours: mine.reduce((a, t) => a + Number(t.hours), 0), last: mine[0]?.work_date };
  }).sort((a, b) => b.hours - a.hours);
  const active = e.active !== false;
  const initial = typeof sp.tab === "string" ? sp.tab : undefined;

  return (
    <RecordTabs tabs={TABS} initial={initial}>
      <PageHeader
        title="Enrich Silicon Management 360°"
        subtitle={`Employee · ${e.full_name} · ${e.employee_code}`}
        actions={<><Link href="/enrich?tab=employees" className="btn-ghost">All employees</Link><Link href="/hr?company=enrich" className="btn-ghost">Attendance, leave & payroll</Link></>}
        tabs={<RecordTabStrip label="Employee sections" />}
      />
      <RecordHeader name={e.full_name} code={e.employee_code} status={<Badge tone={active ? "green" : "red"}>{active ? "Active" : "Inactive"}</Badge>}>
        <span className="text-[12px] text-[#475569]">{e.designation ?? "—"}{e.department ? ` · ${e.department}` : ""}</span>
        {e.source_student_id ? <Link href={`/students/${e.source_student_id}`}><Badge tone="violet">MasterVLSI student</Badge></Link> : <Badge>External hire</Badge>}
        <TabLink to="personal" className="btn-ghost py-1 text-xs">Edit</TabLink>
        <TabLink to="timesheets" className="btn-ghost py-1 text-xs">Log hours</TabLink>
      </RecordHeader>

      <TabPanel id="overview" className="space-y-3">
        <Tiles items={[
          ["Monthly salary", inr(Number(e.monthly_salary ?? 0))],
          ["Hours (last 7 days)", weekHours, "blue"],
          ["Hours this month", monthHours, "blue"],
          ["Hours in all", hours],
          ["Projects", worked.length, "green"],
          ["Joined", fmtDate(e.joining_date)],
        ]} />
        <Block title="Personal" to="personal">
          <FieldTable rows={[["Full name", e.full_name], ["Email", e.email], ["Phone", e.phone], ["Source", e.source_student_id ? "MasterVLSI student" : "External"]]} />
        </Block>
        <Block title="Employment" to="employment">
          <FieldTable rows={[
            ["Employee code", e.employee_code], ["Company", "Enrich Silicon"],
            ["Designation", e.designation], ["Department", e.department],
            ["Joining date", fmtDate(e.joining_date)], ["Monthly salary", inr(Number(e.monthly_salary ?? 0))],
          ]} />
        </Block>
        <Block title="Projects" to="projects">
          <Register head={["Project", "Client", "Hours", "Last logged"]} rows={worked.slice(0, 5).map((w) => [projectLink(w.pid, w.p?.name), clientLink(w.p?.client_id, cname.get(w.p?.client_id ?? "")), w.hours, fmtDate(w.last)])} empty="No project hours yet." />
        </Block>
      </TabPanel>

      <RecordForm action={saveStaffAction}>
        <input type="hidden" name="id" value={e.id} />
        <input type="hidden" name="company" value="enrich" />
        <TabPanel id="personal" className="space-y-3">
          <Panel title="Personal">
            <FormGroup title="Name & contact" first>
              <FormGrid cols={3}>
                <TextField label="Full name" name="full_name" required value={e.full_name} />
                <TextField label="Email" name="email" type="email" value={e.email} />
                <TextField label="Phone" name="phone" value={e.phone} />
              </FormGrid>
            </FormGroup>
            {e.source_student_id && (
              <FormGroup title="Training">
                <FormGrid cols={3}>
                  <ReadField label="MasterVLSI student record"><Link href={`/students/${e.source_student_id}`} className="text-brand underline">Open student profile</Link></ReadField>
                </FormGrid>
              </FormGroup>
            )}
            <FormActions><button className="btn-primary">Save employee</button></FormActions>
          </Panel>
        </TabPanel>
        <TabPanel id="employment" className="space-y-3">
          <Panel title="Employment">
            <FormGroup title="Role" first>
              <FormGrid cols={3}>
                <TextField label="Employee code" name="employee_code" required value={e.employee_code} />
                <TextField label="Designation" name="designation" value={e.designation} />
                <TextField label="Department" name="department" value={e.department} />
              </FormGrid>
            </FormGroup>
            <FormGroup title="Joining & pay">
              <FormGrid cols={3}>
                <TextField label="Joining date" name="joining_date" type="date" value={e.joining_date} />
                <TextField label="Monthly salary (₹)" name="monthly_salary" type="number" value={e.monthly_salary} />
              </FormGrid>
            </FormGroup>
            <FormActions note={<>Attendance, leave and payslips are in <Link href="/hr?company=enrich" className="text-brand underline">Staff &amp; HR</Link>.</>}><button className="btn-primary">Save employee</button></FormActions>
          </Panel>
        </TabPanel>
      </RecordForm>

      <TabPanel id="timesheets" className="space-y-3">
        <Panel title={`Timesheets (${hours} h)`}>
          {timesheetGrid(timesheets, sname, pname, "staff")}
          <AddForm>
            <form action={saveRowAction.bind(null, "timesheets")}>
              <input type="hidden" name="staff_id" value={e.id} />
              <FormGroup title="Log hours" first>
                <FormGrid cols={4}>
                  <TextField label="Date" name="work_date" type="date" value={today} />
                  <SelectField label="Project" name="project_id" required options={projects.filter((p) => p.status !== "completed").map((p) => [p.id, p.name] as const)} />
                  <TextField label="Hours" name="hours" type="number" required />
                  <TextField label="Note" name="note" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">Log</button></FormActions>
            </form>
          </AddForm>
        </Panel>
      </TabPanel>

      <TabPanel id="projects" className="space-y-3">
        <Panel title={`Projects (${worked.length})`}>
          <DataGrid
            fileName={`${e.full_name}-projects`}
            empty="No project hours yet."
            columns={[{ key: "p", label: "Project" }, { key: "c", label: "Client" }, { key: "s", label: "Status" }, { key: "h", label: "Hours", align: "right" }, { key: "l", label: "Last logged" }]}
            rows={worked.map((w) => ({
              key: w.pid,
              values: [w.p?.name, cname.get(w.p?.client_id ?? ""), w.p?.status, w.hours, w.last],
              cells: [projectLink(w.pid, w.p?.name), clientLink(w.p?.client_id, cname.get(w.p?.client_id ?? "")), w.p ? <Badge key="s" tone={w.p.status === "active" ? "green" : "slate"}>{w.p.status}</Badge> : "—", w.hours, fmtDate(w.last)],
            }))}
          />
        </Panel>
      </TabPanel>
    </RecordTabs>
  );
}
