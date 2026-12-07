import Link from "@/components/link";
import { notFound } from "next/navigation";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, RecordHeader, SelectField, TextField } from "@/components/form-sections";
import { RecordForm, RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Badge, PageHeader } from "@/components/ui";
import { fmtDate, inr, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { requireStaff } from "@/lib/session";
import type { Client, Invoice, Project, Timesheet } from "@/lib/types";
import { addInvoiceAction, markInvoicePaidAction, saveRowAction } from "../../../crm-actions";
import { AddForm, Block, FieldTable, Panel, Register, Tiles } from "../../record-kit";
import { companyBadge, gross, invoiceGrid, net, projectGrid } from "../../grids";

export const metadata = { title: "Client record" };

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "details", label: "Client Details" },
  { id: "projects", label: "Projects" },
  { id: "invoices", label: "Invoices" },
  { id: "payments", label: "Payments" },
];

/** A corporate client of Enrich Silicon / MasterVLSI, as an ERP 360 record. */
export default async function ClientRecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  await requireStaff();
  const repo = await getRepo();
  const c = await repo.one<Client>("clients", id);
  if (!c) notFound();
  const [allProjects, allInvoices, timesheets, students, entries] = await Promise.all([
    repo.list<Project>("projects", { order: { column: "name" } }),
    repo.list<Invoice>("invoices", { order: { column: "issue_date", ascending: false } }),
    repo.list<Timesheet>("timesheets"),
    repo.students(),
    repo.financeEntries(),
  ]);
  const projects = allProjects.filter((p) => p.client_id === id);
  const invoices = allInvoices.filter((i) => i.client_id === id);
  const paid = invoices.filter((i) => i.status === "paid");
  const unpaid = invoices.filter((i) => i.status === "unpaid");
  const corporate = students.filter((s) => s.client_id === id);
  const invNos = new Set(invoices.map((i) => i.invoice_no));
  const receipts = entries.filter((e) => e.kind === "income" && e.reference && invNos.has(e.reference));
  const billed = invoices.filter((i) => i.status !== "cancelled").reduce((a, i) => a + gross(i), 0);
  const received = paid.reduce((a, i) => a + net(i), 0);
  const outstanding = unpaid.reduce((a, i) => a + gross(i), 0);
  const kind = c.kind === "services" ? "VLSI services" : "Corporate training";
  const initial = typeof sp.tab === "string" ? sp.tab : undefined;

  return (
    <RecordTabs tabs={TABS} initial={initial}>
      <PageHeader
        title="Enrich Silicon Management 360°"
        subtitle={`Client · ${c.name}${c.city ? ` · ${c.city}` : ""}`}
        actions={<Link href="/enrich?tab=clients" className="btn-ghost">All clients</Link>}
        tabs={<RecordTabStrip label="Client sections" />}
      />
      <RecordHeader name={c.name} code={c.gstin ?? undefined} status={<Badge tone={c.kind === "services" ? "blue" : "green"}>{kind}</Badge>}>
        <span className="text-[12px] text-[#475569]">{c.contact_person ?? "No contact"}{c.phone ? ` · ${c.phone}` : ""}</span>
        {outstanding > 0 ? <Badge tone="amber">Outstanding {inr(outstanding)}</Badge> : <Badge tone="green">No dues</Badge>}
        <TabLink to="details" className="btn-ghost py-1 text-xs">Edit</TabLink>
        <TabLink to="invoices" className="btn-ghost py-1 text-xs">New invoice</TabLink>
      </RecordHeader>

      <TabPanel id="overview" className="space-y-3">
        <Tiles items={[
          ["Projects", projects.length],
          ["Active projects", projects.filter((p) => p.status === "active").length, "green"],
          ["Corporate students", corporate.length, "blue"],
          ["Billed", inr(billed)],
          ["Received", inr(received), "green"],
          ["Outstanding", inr(outstanding), outstanding > 0 ? "amber" : undefined],
        ]} />
        <Block title="Client details" to="details">
          <FieldTable rows={[
            ["Client / company", c.name], ["Type", kind],
            ["Contact person", c.contact_person], ["Phone", c.phone],
            ["Email", c.email], ["GSTIN", c.gstin],
            ["City", c.city], ["State", c.state],
          ]} />
        </Block>
        <Block title="Projects" to="projects">
          <Register head={["Project", "Dates", "Hours logged", "Status"]} rows={projects.slice(0, 5).map((p) => [<Link key="p" href={`/enrich/projects/${p.id}`} className="font-medium text-navy hover:text-brand">{p.name}</Link>, `${fmtDate(p.start_date)} → ${fmtDate(p.end_date)}`, timesheets.filter((t) => t.project_id === p.id).reduce((a, t) => a + Number(t.hours), 0), p.status])} empty="No projects yet." />
        </Block>
        <Block title="Invoices" to="invoices">
          <Register head={["Invoice no.", "Date", "Description", "Total", "Status"]} rows={invoices.slice(0, 5).map((i) => [<Link key="i" href={`/enrich/invoice/${i.id}`} className="font-mono text-xs text-brand hover:underline">{i.invoice_no}</Link>, fmtDate(i.issue_date), i.description, inr(gross(i)), i.status])} empty="No invoices yet." />
        </Block>
        {corporate.length > 0 && (
          <Block title={`Corporate students (${corporate.length})`}>
            <Register head={["Student", "Course", "Status"]} rows={corporate.map((s) => [<Link key="s" href={`/students/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>, s.course_name, s.status])} empty="" />
          </Block>
        )}
      </TabPanel>

      <RecordForm action={saveRowAction.bind(null, "clients")}>
        <input type="hidden" name="id" value={c.id} />
        <TabPanel id="details" className="space-y-3">
          <Panel title="Client details">
            <FormGroup title="Company information" first>
              <FormGrid cols={4}>
                <TextField label="Client / company name" name="name" required value={c.name} wide />
                <SelectField label="Type" name="kind" value={c.kind} options={[["services", "VLSI services"], ["corporate_training", "Corporate training"]]} />
                <TextField label="GSTIN" name="gstin" value={c.gstin} />
                <TextField label="City" name="city" value={c.city} />
                <TextField label="State" name="state" value={c.state} />
              </FormGrid>
            </FormGroup>
            <FormGroup title="Contact details">
              <FormGrid cols={4}>
                <TextField label="Contact person" name="contact_person" value={c.contact_person} />
                <TextField label="Phone" name="phone" value={c.phone} />
                <TextField label="Email" name="email" type="email" value={c.email} />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">Save client</button></FormActions>
          </Panel>
        </TabPanel>
      </RecordForm>

      <TabPanel id="projects" className="space-y-3">
        <Panel title={`Projects (${projects.length})`}>
          {projectGrid(projects, timesheets, new Map([[c.id, c.name]]))}
          <AddForm>
            <form action={saveRowAction.bind(null, "projects")}>
              <input type="hidden" name="status" value="active" />
              <input type="hidden" name="client_id" value={c.id} />
              <FormGroup title={`Add a project for ${c.name}`} first>
                <FormGrid cols={4}>
                  <TextField label="Project name" name="name" required wide />
                  <TextField label="Start date" name="start_date" type="date" />
                  <TextField label="End date" name="end_date" type="date" />
                  <TextField label="Hourly rate (₹)" name="hourly_rate" type="number" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">+ Add project</button></FormActions>
            </form>
          </AddForm>
        </Panel>
      </TabPanel>

      <TabPanel id="invoices" className="space-y-3">
        <Panel title={`Invoices (${invoices.length})`}>
          {invoiceGrid(invoices, new Map([[c.id, c.name]]), markInvoicePaidAction)}
          <AddForm>
            <form action={addInvoiceAction}>
              <input type="hidden" name="client_id" value={c.id} />
              <FormGroup title={`Create an invoice for ${c.name}`} first>
                <FormGrid cols={4}>
                  <SelectField label="Company" name="company" options={[["enrich", "Enrich Silicon"], ["mastervlsi", "MasterVLSI"]]} />
                  <TextField label="Invoice date" name="issue_date" type="date" value={todayISO()} />
                  <TextField label="Description" name="description" wide />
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
          </AddForm>
        </Panel>
      </TabPanel>

      <TabPanel id="payments" className="space-y-3">
        <Panel title={`Payments received (${paid.length})`}>
          <DataGrid
            fileName={`${c.name}-payments`}
            empty="No payments received yet."
            footer={<>Received {inr(received)} · Outstanding {inr(outstanding)}</>}
            columns={[{ key: "d", label: "Paid on" }, { key: "i", label: "Invoice no." }, { key: "co", label: "Company" }, { key: "g", label: "Invoice total", align: "right" }, { key: "t", label: "TDS", align: "right" }, { key: "n", label: "Net received", align: "right" }, { key: "b", label: "Booked in accounts" }]}
            rows={paid.map((i) => {
              const booked = receipts.find((e) => e.reference === i.invoice_no);
              return {
                key: i.id,
                values: [i.paid_on ?? "", i.invoice_no, i.company, gross(i), gross(i) - net(i), net(i), booked ? fmtDate(booked.entry_date) : "No"],
                cells: [fmtDate(i.paid_on), <Link key="i" href={`/enrich/invoice/${i.id}`} className="font-mono text-xs text-brand hover:underline">{i.invoice_no}</Link>, companyBadge(i), inr(gross(i)), inr(gross(i) - net(i)), <b key="n">{inr(net(i))}</b>, booked ? <Badge key="b" tone="green">Income {fmtDate(booked.entry_date)}</Badge> : <Badge key="b">Not booked</Badge>],
              };
            })}
          />
        </Panel>
        <Panel title={`Awaiting payment (${unpaid.length})`}>
          <Register head={["Invoice no.", "Date", "Days open", "Total", ""]} rows={unpaid.map((i) => [
            <Link key="i" href={`/enrich/invoice/${i.id}`} className="font-mono text-xs text-brand hover:underline">{i.invoice_no}</Link>,
            fmtDate(i.issue_date),
            Math.max(0, Math.round((Date.parse(todayISO()) - Date.parse(i.issue_date)) / 86_400_000)),
            inr(gross(i)),
            <form key="p" action={markInvoicePaidAction.bind(null, i.id)}><button className="text-xs text-emerald-700 hover:underline">Mark paid</button></form>,
          ])} empty="Nothing outstanding." />
        </Panel>
      </TabPanel>
    </RecordTabs>
  );
}
