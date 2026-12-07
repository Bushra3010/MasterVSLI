import Link from "@/components/link";
import { notFound } from "next/navigation";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, RecordHeader, SelectField, TextField } from "@/components/form-sections";
import { RecordForm, RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Badge, PageHeader } from "@/components/ui";
import { fmtDate, inr, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { requireStaff } from "@/lib/session";
import type { Client, Invoice, Milestone, Project, Timesheet } from "@/lib/types";
import { markInvoicePaidAction, saveRowAction } from "../../../crm-actions";
import { AddForm, Block, FieldTable, Panel, Register, Tiles } from "../../record-kit";
import { clientLink, employeeLink, invoiceGrid, milestoneGrid, timesheetGrid } from "../../grids";

export const metadata = { title: "Project record" };

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "details", label: "Project Details" },
  { id: "milestones", label: "Milestones" },
  { id: "timesheets", label: "Timesheets" },
  { id: "team", label: "Team" },
  { id: "invoices", label: "Invoices" },
];
const STATUSES: [Project["status"], string][] = [["active", "Active"], ["on_hold", "On hold"], ["completed", "Completed"]];

/** An Enrich Silicon project, as an ERP 360 record. */
export default async function ProjectRecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  await requireStaff();
  const repo = await getRepo();
  const p = await repo.one<Project>("projects", id);
  if (!p) notFound();
  const [clients, staff, allTimesheets, allMilestones, allInvoices] = await Promise.all([
    repo.list<Client>("clients", { order: { column: "name" } }),
    repo.staff(),
    repo.list<Timesheet>("timesheets", { order: { column: "work_date", ascending: false } }),
    repo.list<Milestone>("project_milestones", { order: { column: "due_date" } }),
    repo.list<Invoice>("invoices", { order: { column: "issue_date", ascending: false } }),
  ]);
  const client = clients.find((c) => c.id === p.client_id);
  const cname = new Map(clients.map((c) => [c.id, c.name]));
  const sname = new Map(staff.map((s) => [s.id, s.full_name]));
  const pname = new Map([[p.id, p.name]]);
  const timesheets = allTimesheets.filter((t) => t.project_id === id);
  const milestones = allMilestones.filter((m) => m.project_id === id);
  const invoices = allInvoices.filter((i) => i.client_id && i.client_id === p.client_id);
  const hours = timesheets.reduce((a, t) => a + Number(t.hours), 0);
  const today = todayISO();
  const late = p.status === "active" && Boolean(p.end_date && p.end_date < today);
  const lateMs = milestones.filter((m) => !m.done && m.due_date < today);
  const emp = staff.filter((s) => s.company === "enrich" && s.active !== false);
  const team = [...new Set(timesheets.map((t) => t.staff_id))].map((sid) => {
    const mine = timesheets.filter((t) => t.staff_id === sid);
    return { sid, hours: mine.reduce((a, t) => a + Number(t.hours), 0), last: mine[0]?.work_date, days: new Set(mine.map((t) => t.work_date)).size };
  }).sort((a, b) => b.hours - a.hours);
  const statusBadge = <Badge tone={late ? "red" : p.status === "active" ? "green" : "slate"}>{late ? "Delayed" : STATUSES.find(([k]) => k === p.status)?.[1] ?? p.status}</Badge>;
  const initial = typeof sp.tab === "string" ? sp.tab : undefined;

  return (
    <RecordTabs tabs={TABS} initial={initial}>
      <PageHeader
        title="Enrich Silicon Management 360°"
        subtitle={`Project · ${p.name}${client ? ` · ${client.name}` : ""}`}
        actions={<><Link href="/enrich?tab=projects" className="btn-ghost">All projects</Link>{client && <Link href={`/enrich/clients/${client.id}`} className="btn-ghost">Client record</Link>}</>}
        tabs={<RecordTabStrip label="Project sections" />}
      />
      <RecordHeader name={p.name} code={client?.name} status={statusBadge}>
        <span className="text-[12px] text-[#475569]">{fmtDate(p.start_date)} → {fmtDate(p.end_date)}</span>
        <TabLink to="details" className="btn-ghost py-1 text-xs">Edit</TabLink>
        <TabLink to="timesheets" className="btn-ghost py-1 text-xs">Log hours</TabLink>
      </RecordHeader>

      <TabPanel id="overview" className="space-y-3">
        <Tiles items={[
          ["Hours logged", hours],
          ["Billable value", p.hourly_rate ? inr(hours * Number(p.hourly_rate)) : "—", "blue"],
          ["Milestones", `${milestones.filter((m) => m.done).length} / ${milestones.length} done`, "green"],
          ["Delayed milestones", lateMs.length, lateMs.length ? "red" : undefined],
          ["Team members", team.length],
          ["Client invoices", invoices.length],
        ]} />
        <Block title="Project details" to="details">
          <FieldTable rows={[
            ["Project", p.name], ["Client", clientLink(client?.id, client?.name)],
            ["Start date", fmtDate(p.start_date)], ["End date", fmtDate(p.end_date)],
            ["Hourly rate", p.hourly_rate ? inr(p.hourly_rate) : null], ["Status", statusBadge],
          ]} />
        </Block>
        <Block title="Milestones" to="milestones">
          <Register head={["Milestone", "Due", "Status"]} rows={milestones.slice(0, 6).map((m) => [m.title, fmtDate(m.due_date), m.done ? <Badge key="s" tone="green">Done {fmtDate(m.done_on)}</Badge> : m.due_date < today ? <Badge key="s" tone="red">Delayed</Badge> : <Badge key="s" tone="amber">Open</Badge>])} empty="No milestones yet." />
        </Block>
        <Block title="Team" to="team">
          <Register head={["Employee", "Hours", "Last logged"]} rows={team.slice(0, 6).map((t) => [employeeLink(t.sid, sname.get(t.sid)), t.hours, fmtDate(t.last)])} empty="Nobody has logged hours yet." />
        </Block>
      </TabPanel>

      <RecordForm action={saveRowAction.bind(null, "projects")}>
        <input type="hidden" name="id" value={p.id} />
        <TabPanel id="details" className="space-y-3">
          <Panel title="Project details">
            <FormGroup title="Project" first>
              <FormGrid cols={3}>
                <TextField label="Project name" name="name" required value={p.name} />
                <SelectField label="Client" name="client_id" value={p.client_id ?? ""} blank options={clients.map((c) => [c.id, c.name] as const)} />
                <SelectField label="Status" name="status" value={p.status} options={STATUSES} />
              </FormGrid>
            </FormGroup>
            <FormGroup title="Schedule & billing">
              <FormGrid cols={3}>
                <TextField label="Start date" name="start_date" type="date" value={p.start_date} />
                <TextField label="End date" name="end_date" type="date" value={p.end_date} />
                <TextField label="Hourly rate (₹)" name="hourly_rate" type="number" value={p.hourly_rate} />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">Save project</button></FormActions>
          </Panel>
        </TabPanel>
      </RecordForm>

      <TabPanel id="milestones" className="space-y-3">
        <Panel title={`Milestones (${milestones.length})`}>
          {milestoneGrid(milestones, pname, false)}
          <AddForm>
            <form action={saveRowAction.bind(null, "project_milestones")}>
              <input type="hidden" name="project_id" value={p.id} />
              <FormGroup title="Add a milestone" first>
                <FormGrid cols={4}>
                  <TextField label="Milestone" name="title" required wide />
                  <TextField label="Due date" name="due_date" type="date" required />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">+ Add milestone</button></FormActions>
            </form>
          </AddForm>
          <p className="mt-2 text-[11px] text-muted">Overdue milestones raise a “Project milestone delay” alert automatically.</p>
        </Panel>
      </TabPanel>

      <TabPanel id="timesheets" className="space-y-3">
        <Panel title={`Timesheets (${hours} h)`}>
          {timesheetGrid(timesheets, sname, pname, "project")}
          <AddForm>
            <form action={saveRowAction.bind(null, "timesheets")}>
              <input type="hidden" name="project_id" value={p.id} />
              <FormGroup title="Log hours" first>
                <FormGrid cols={4}>
                  <SelectField label="Employee" name="staff_id" required options={emp.map((s) => [s.id, s.full_name] as const)} />
                  <TextField label="Date" name="work_date" type="date" value={today} />
                  <TextField label="Hours" name="hours" type="number" required />
                  <TextField label="Note" name="note" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">Log</button></FormActions>
            </form>
          </AddForm>
        </Panel>
      </TabPanel>

      <TabPanel id="team" className="space-y-3">
        <Panel title={`Team (${team.length})`}>
          <DataGrid
            fileName={`${p.name}-team`}
            empty="Nobody has logged hours on this project yet."
            footer={<>{hours} h in all</>}
            columns={[{ key: "e", label: "Employee" }, { key: "d", label: "Designation" }, { key: "h", label: "Hours", align: "right" }, { key: "n", label: "Days worked", align: "right" }, { key: "l", label: "Last logged" }]}
            rows={team.map((t) => {
              const s = staff.find((x) => x.id === t.sid);
              return { key: t.sid, values: [sname.get(t.sid), s?.designation, t.hours, t.days, t.last], cells: [employeeLink(t.sid, sname.get(t.sid)), s?.designation ?? "—", t.hours, t.days, fmtDate(t.last)] };
            })}
          />
        </Panel>
      </TabPanel>

      <TabPanel id="invoices" className="space-y-3">
        <Panel title={`Invoices billed to ${client?.name ?? "the client"} (${invoices.length})`} actions={client && <Link href={`/enrich/clients/${client.id}?tab=invoices`} className="btn-ghost py-1 text-xs">New invoice</Link>}>
          {invoiceGrid(invoices, cname, markInvoicePaidAction)}
        </Panel>
      </TabPanel>
    </RecordTabs>
  );
}
