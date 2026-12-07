import { Briefcase, Building2, Clock, FileText, GraduationCap, IndianRupee, Users } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, FormSection, SelectField, TextField } from "@/components/form-sections";
import { Badge, Card, ModuleTabs, PageHeader, Stat } from "@/components/ui";
import { addDays, fmtDate, inr, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import type { Client, Invoice, Milestone, Project, Timesheet } from "@/lib/types";
import { saveStaffAction } from "../actions";
import { addInvoiceAction, hireStudentAction, markInvoicePaidAction, saveRowAction } from "../crm-actions";
import { gross, invoiceGrid, milestoneGrid, projectGrid, timesheetGrid } from "./grids";

export const metadata = { title: "Enrich Silicon" };

const TABS = [["overview", "Master control"], ["employees", "Employees"], ["clients", "Corporate clients"], ["projects", "Projects & timesheets"], ["invoices", "Billing & invoicing"]];

export default async function EnrichPage({ searchParams }: PageProps<"/enrich">) {
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "overview";
  const repo = await getRepo();
  const [staff, clients, projects, timesheets, invoices, students, entries] = await Promise.all([
    repo.staff(),
    repo.list<Client>("clients", { order: { column: "name" } }),
    repo.list<Project>("projects", { order: { column: "name" } }),
    repo.list<Timesheet>("timesheets", { order: { column: "work_date", ascending: false } }),
    repo.list<Invoice>("invoices", { order: { column: "issue_date", ascending: false } }),
    repo.students(),
    repo.financeEntries(),
  ]);
  const milestones = await repo.list<Milestone>("project_milestones", { order: { column: "due_date" } });
  const emp = staff.filter((s) => s.company === "enrich");
  const mv = staff.filter((s) => (s.company ?? "mastervlsi") === "mastervlsi");
  const cname = new Map(clients.map((c) => [c.id, c.name]));
  const pname = new Map(projects.map((p) => [p.id, p.name]));
  const sname = new Map(staff.map((s) => [s.id, s.full_name]));
  const hired = new Set(staff.map((s) => s.source_student_id).filter(Boolean));
  const book = (company: "mastervlsi" | "enrich") => ({
    income: entries.filter((e) => (e.company ?? "mastervlsi") === company && e.kind === "income").reduce((a, e) => a + Number(e.amount), 0),
    expense: entries.filter((e) => (e.company ?? "mastervlsi") === company && e.kind !== "income").reduce((a, e) => a + Number(e.amount), 0),
    unpaid: invoices.filter((i) => i.company === company && i.status === "unpaid").reduce((a, i) => a + gross(i), 0),
  });
  const weekHours = timesheets.filter((t) => t.work_date >= addDays(todayISO(), -7)).reduce((a, t) => a + Number(t.hours), 0);

  return (
    <>
      <PageHeader
        title="Enrich Silicon Management 360°"
        subtitle="MasterVLSI + Enrich Silicon — training → placement → employment on one platform. Both companies keep separate employees, invoices, GST and books."
        tabs={<ModuleTabs label="Enrich Silicon sections" items={TABS.map(([k, l]) => ({ href: `/enrich?tab=${k}`, label: l, active: tab === k }))} />}
      />

      {tab === "overview" && (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            {([["mastervlsi", "MasterVLSI", "Training institute", "border-orange-300 bg-orange-50"], ["enrich", "Enrich Silicon", "VLSI services company", "border-blue-300 bg-blue-50"]] as const).map(([k, title, sub, tint]) => {
              const b = book(k);
              return (
                <section key={k} className={`rounded-[5px] border-2 ${tint} p-4`}>
                  <div className="flex items-center gap-2 text-lg font-medium text-navy"><Building2 size={20} className="text-brand" /> {title}</div>
                  <div className="mb-3 text-xs text-muted">{sub}</div>
                  <div className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
                    <div className="rounded-[5px] bg-white p-2"><div className="text-muted">{k === "mastervlsi" ? "Students" : "Employees"}</div><div className="text-lg font-medium text-navy">{k === "mastervlsi" ? students.length : emp.length}</div></div>
                    <div className="rounded-[5px] bg-white p-2"><div className="text-muted">Staff</div><div className="text-lg font-medium text-navy">{k === "mastervlsi" ? mv.length : emp.length}</div></div>
                    <div className="rounded-[5px] bg-white p-2"><div className="text-muted">Other income</div><div className="text-lg font-medium text-emerald-700">{inr(b.income)}</div></div>
                    <div className="rounded-[5px] bg-white p-2"><div className="text-muted">Unpaid invoices</div><div className="text-lg font-medium text-amber-700">{inr(b.unpaid)}</div></div>
                  </div>
                </section>
              );
            })}
          </div>
          <Card title="Student → Employee flow" className="mt-5">
            <ol className="grid gap-3 text-[13px] sm:grid-cols-4">
              {[["College registration", "Portal / TPO / campus drive", Building2], ["MasterVLSI admission", "Profile, fees, training", GraduationCap], ["Training & placement", "Design verification, company drives", Briefcase], ["Enrich Silicon hiring", "Selection, onboarding, projects, payroll", Users]].map(([t, d, Icon], k) => {
                const C = Icon as typeof Users;
                return <li key={t as string} className="rounded-[5px] border border-line p-3"><span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-orange-500 text-xs text-white">{k + 1}</span><C size={16} className="inline text-brand" /><div className="mt-1 font-medium text-navy">{t as string}</div><div className="text-xs text-muted">{d as string}</div></li>;
              })}
            </ol>
            <p className="mt-3 text-xs text-muted">Legal &amp; financial separation: each company has its own invoices (MV-INV / ES-INV numbers), GST, bank accounts, employee records and books (Accounts › company filter).</p>
          </Card>
        </>
      )}

      {tab === "employees" && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card title={`Employee database (${emp.length})`} bodyClass="p-0 overflow-x-auto" actions={<Link href="/hr?company=enrich" className="text-xs font-medium text-brand hover:underline">Attendance, leave & payroll →</Link>}>
            <div className="p-3">
              <DataGrid
                fileName="enrich-employees"
                minWidth="min-w-[48rem]"
                empty="No employees yet."
                footer={<>Monthly payroll {inr(emp.reduce((a, s) => a + Number(s.monthly_salary ?? 0), 0))}</>}
                columns={[{ key: "c", label: "Code" }, { key: "n", label: "Name" }, { key: "e", label: "Email" }, { key: "d", label: "Designation" }, { key: "j", label: "Joined" }, { key: "m", label: "Monthly", align: "right" }, { key: "s", label: "Source" }]}
                rows={emp.map((s) => ({
                  key: s.id,
                  values: [s.employee_code, s.full_name, s.email, s.designation, s.joining_date, Number(s.monthly_salary ?? 0), s.source_student_id ? "MasterVLSI student" : "External"],
                  cells: [
                    <span key="c" className="font-mono text-xs">{s.employee_code}</span>,
                    <Link key="n" href={`/enrich/employees/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>,
                    <span key="e" className="text-xs">{s.email}</span>,
                    s.designation,
                    fmtDate(s.joining_date),
                    inr(Number(s.monthly_salary ?? 0)),
                    s.source_student_id ? <Link key="s" href={`/students/${s.source_student_id}`}><Badge tone="violet">MasterVLSI student</Badge></Link> : <Badge key="s">External</Badge>,
                  ],
                }))}
              />
            </div>
            <form action={saveStaffAction} className="border-t border-line p-4">
              <input type="hidden" name="company" value="enrich" />
              <FormGroup title="Add an employee" first>
                <FormGrid cols={3}>
                  <TextField label="Full name" name="full_name" required />
                  <TextField label="Email" name="email" type="email" />
                </FormGrid>
              </FormGroup>
              <FormGroup title="Employment details">
                <FormGrid cols={3}>
                  <TextField label="Employee code" name="employee_code" required placeholder="e.g. ES001" />
                  <TextField label="Designation" name="designation" />
                  <TextField label="Joining date" name="joining_date" type="date" />
                  <TextField label="Monthly salary (₹)" name="monthly_salary" type="number" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">+ Add employee</button></FormActions>
            </form>
          </Card>
          <form action={hireStudentAction} className="self-start">
            <FormSection title="Hire from MasterVLSI">
              <p className="mb-3 text-xs text-muted">Turn a trained / placed MasterVLSI student into an Enrich Silicon employee. Their record links back to the student profile.</p>
              <FormGrid cols={1}>
                <SelectField label="Student" name="student_id" required>
                  {students.filter((s) => !hired.has(s.id) && ["active", "completed"].includes(s.status)).map((s) => <option key={s.id} value={s.id}>{s.full_name} · {s.course_name} · {s.status}</option>)}
                </SelectField>
                <TextField label="Designation" name="designation" required value="DV Engineer" />
                <TextField label="Monthly salary (₹)" name="salary" type="number" min={0} required />
              </FormGrid>
              <FormActions><button className="btn-primary">Hire into Enrich Silicon</button></FormActions>
            </FormSection>
          </form>
        </div>
      )}

      {tab === "clients" && (
        <Card title={`Corporate clients (${clients.length})`} bodyClass="p-0 overflow-x-auto">
          <div className="p-3">
            <DataGrid
              fileName="clients"
              minWidth="min-w-[60rem]"
              empty="No clients yet."
              columns={[{ key: "n", label: "Client" }, { key: "t", label: "Type" }, { key: "c", label: "Contact" }, { key: "p", label: "Phone" }, { key: "e", label: "Email" }, { key: "g", label: "GSTIN" }, { key: "pr", label: "Projects", align: "right" }, { key: "st", label: "Corporate students", align: "right" }, { key: "b", label: "Billed", align: "right" }]}
              rows={clients.map((c) => {
                const billed = invoices.filter((i) => i.client_id === c.id).reduce((a, i) => a + gross(i), 0);
                const type = c.kind === "services" ? "VLSI services" : "Corporate training";
                const np = projects.filter((p) => p.client_id === c.id).length;
                const ns = students.filter((s) => s.client_id === c.id).length;
                return {
                  key: c.id,
                  values: [c.name, type, c.contact_person, c.phone, c.email, c.gstin, np, ns, billed],
                  cells: [
                    <Link key="n" href={`/enrich/clients/${c.id}`} className="font-medium text-navy hover:text-brand">{c.name}</Link>,
                    <Badge key="t" tone={c.kind === "services" ? "blue" : "green"}>{type}</Badge>,
                    c.contact_person ?? "—", c.phone ?? "—", <span key="e" className="text-xs">{c.email ?? "—"}</span>,
                    <span key="g" className="font-mono text-xs">{c.gstin ?? "—"}</span>,
                    np, ns, inr(billed),
                  ],
                };
              })}
            />
          </div>
          <form action={saveRowAction.bind(null, "clients")} className="border-t border-line p-4">
            <FormGroup title="Add a client — company information" first>
              <FormGrid cols={4}>
                <TextField label="Client / company name" name="name" required wide />
                <SelectField label="Type" name="kind" options={[["services", "VLSI services"], ["corporate_training", "Corporate training"]]} />
                <TextField label="GSTIN" name="gstin" />
              </FormGrid>
            </FormGroup>
            <FormGroup title="Contact details">
              <FormGrid cols={4}>
                <TextField label="Contact person" name="contact_person" />
                <TextField label="Phone" name="phone" />
                <TextField label="Email" name="email" type="email" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">+ Add client</button></FormActions>
          </form>
        </Card>
      )}

      {tab === "projects" && (
        <div className="grid gap-5 xl:grid-cols-2">
          <Card title="Projects" icon={<Briefcase size={15} />} bodyClass="p-0 overflow-x-auto">
            <div className="p-3">{projectGrid(projects, timesheets, cname)}</div>
            <form action={saveRowAction.bind(null, "projects")} className="border-t border-line p-4">
              <input type="hidden" name="status" value="active" />
              <FormGroup title="Add a project" first>
                <FormGrid cols={2}>
                  <TextField label="Project name" name="name" required />
                  <SelectField label="Client" name="client_id" options={clients.map((c) => [c.id, c.name] as const)} />
                  <TextField label="Start date" name="start_date" type="date" />
                  <TextField label="End date" name="end_date" type="date" />
                  <TextField label="Hourly rate (₹)" name="hourly_rate" type="number" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">+ Add project</button></FormActions>
            </form>
          </Card>
          <Card title="Project milestones" className="xl:col-span-2" bodyClass="p-0 overflow-x-auto">
            <div className="p-3">{milestoneGrid(milestones, pname)}</div>
            <form action={saveRowAction.bind(null, "project_milestones")} className="border-t border-line p-4">
              <FormGroup title="Add a milestone" first>
                <FormGrid cols={4}>
                  <SelectField label="Project" name="project_id" required options={projects.map((p) => [p.id, p.name] as const)} />
                  <TextField label="Milestone" name="title" required wide />
                  <TextField label="Due date" name="due_date" type="date" required />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">+ Add milestone</button></FormActions>
            </form>
            <p className="border-t border-line px-3 py-2 text-[11px] text-muted">Overdue milestones raise a “Project milestone delay” alert automatically.</p>
          </Card>
          <Card title={`Timesheets (${weekHours} h in last 7 days)`} icon={<Clock size={15} />} bodyClass="p-0 overflow-x-auto">
            <form action={saveRowAction.bind(null, "timesheets")} className="border-b border-line p-4">
              <FormGroup title="Log hours" first>
                <FormGrid cols={2}>
                  <SelectField label="Employee" name="staff_id" required options={emp.map((s) => [s.id, s.full_name] as const)} />
                  <SelectField label="Project" name="project_id" required options={projects.map((p) => [p.id, p.name] as const)} />
                  <TextField label="Date" name="work_date" type="date" value={todayISO()} />
                  <TextField label="Hours" name="hours" type="number" required />
                  <TextField label="Note" name="note" wide="full" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">Log</button></FormActions>
            </form>
            <div className="p-3">{timesheetGrid(timesheets, sname, pname)}</div>
          </Card>
        </div>
      )}

      {tab === "invoices" && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Invoiced (all)" value={inr(invoices.filter((i) => i.status !== "cancelled").reduce((a, i) => a + gross(i), 0))} icon={<FileText size={18} />} />
            <Stat label="Received" value={inr(invoices.filter((i) => i.status === "paid").reduce((a, i) => a + gross(i), 0))} tone="green" icon={<IndianRupee size={18} />} />
            <Stat label="Outstanding" value={inr(invoices.filter((i) => i.status === "unpaid").reduce((a, i) => a + gross(i), 0))} tone="amber" />
            <Stat label="GST collected" value={inr(invoices.filter((i) => i.status === "paid").reduce((a, i) => a + (Number(i.amount) * Number(i.gst_pct)) / 100, 0))} tone="blue" />
          </div>
          <Card title="Invoices (client-wise, per company)" bodyClass="p-0 overflow-x-auto">
            <div className="p-3">{invoiceGrid(invoices, cname, markInvoicePaidAction)}</div>
            <form action={addInvoiceAction} className="border-t border-line p-4">
              <FormGroup title="Create an invoice" first>
                <FormGrid cols={4}>
                  <SelectField label="Company" name="company" options={[["enrich", "Enrich Silicon"], ["mastervlsi", "MasterVLSI"]]} />
                  <SelectField label="Client" name="client_id" required options={clients.map((c) => [c.id, c.name] as const)} />
                  <TextField label="Invoice date" name="issue_date" type="date" value={todayISO()} />
                  <TextField label="Description" name="description" />
                </FormGrid>
              </FormGroup>
              <FormGroup title="Amount & tax">
                <FormGrid cols={4}>
                  <TextField label="Amount ₹ (before GST)" name="amount" type="number" required />
                  <TextField label="GST %" name="gst_pct" type="number" value={18} />
                  <TextField label="TDS %" name="tds_pct" type="number" value={0} />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">+ Create invoice</button></FormActions>
            </form>
          </Card>
        </>
      )}
    </>
  );
}
