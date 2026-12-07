import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { Badge } from "@/components/ui";
import { fmtDate, inr, todayISO } from "@/lib/format";
import type { Invoice, Milestone, Project, Timesheet } from "@/lib/types";
import { toggleMilestoneAction } from "../crm-actions";

/** Excel-style grids shared by the Enrich Silicon list page and its client / project / employee records. */

export const gross = (i: Invoice) => Number(i.amount) * (1 + Number(i.gst_pct) / 100);
/** What the client actually pays: total less the TDS they deduct. */
export const net = (i: Invoice) => Number(i.amount) * (1 + Number(i.gst_pct) / 100 - Number(i.tds_pct ?? 0) / 100);
export const companyBadge = (i: Invoice) => <Badge tone={i.company === "enrich" ? "blue" : "amber"}>{i.company === "enrich" ? "Enrich Silicon" : "MasterVLSI"}</Badge>;
const projectLate = (p: Project) => p.status === "active" && Boolean(p.end_date && p.end_date < todayISO());

export const projectLink = (id: string, name?: string) => <Link href={`/enrich/projects/${id}`} className="font-medium text-navy hover:text-brand">{name ?? id}</Link>;
export const clientLink = (id?: string | null, name?: string) => (id && name ? <Link href={`/enrich/clients/${id}`} className="text-navy hover:text-brand">{name}</Link> : "—");
export const employeeLink = (id: string, name?: string) => <Link href={`/enrich/employees/${id}`} className="text-navy hover:text-brand">{name ?? id}</Link>;

export function invoiceGrid(invoices: Invoice[], cname: Map<string, string>, markPaid: (id: string) => Promise<void>) {
  const total = (st: Invoice["status"]) => invoices.filter((i) => i.status === st).reduce((a, i) => a + gross(i), 0);
  return (
    <DataGrid
      fileName="invoices"
      minWidth="min-w-[64rem]"
      empty="No invoices yet."
      footer={<>Paid {inr(total("paid"))} · Unpaid {inr(total("unpaid"))}</>}
      columns={[
        { key: "no", label: "Invoice no." }, { key: "co", label: "Company" }, { key: "cl", label: "Client" }, { key: "d", label: "Date" },
        { key: "desc", label: "Description" }, { key: "amt", label: "Amount", align: "right" }, { key: "tax", label: "GST / TDS" },
        { key: "tot", label: "Total", align: "right" }, { key: "st", label: "Status" },
      ]}
      rows={invoices.map((i) => ({
        key: i.id,
        values: [i.invoice_no, i.company === "enrich" ? "Enrich Silicon" : "MasterVLSI", cname.get(i.client_id ?? ""), i.issue_date, i.description, Number(i.amount), `${i.gst_pct}%${Number(i.tds_pct) ? ` / −${i.tds_pct}%` : ""}`, gross(i), i.status],
        cells: [
          <Link key="n" href={`/enrich/invoice/${i.id}`} className="font-mono text-xs text-brand hover:underline">{i.invoice_no}</Link>,
          companyBadge(i),
          clientLink(i.client_id, cname.get(i.client_id ?? "")),
          <span key="d" className="whitespace-nowrap">{fmtDate(i.issue_date)}</span>,
          <span key="x" className="text-xs">{i.description}</span>,
          inr(i.amount),
          `${i.gst_pct}%${Number(i.tds_pct) ? ` / −${i.tds_pct}%` : ""}`,
          <span key="t" className="font-medium">{inr(gross(i))}</span>,
          i.status === "unpaid" ? (
            <form key="s" action={markPaid.bind(null, i.id)} className="flex items-center gap-1"><Badge tone="amber">unpaid</Badge><button className="text-xs text-emerald-700 hover:underline">Mark paid</button></form>
          ) : (
            <Badge key="s" tone={i.status === "paid" ? "green" : "slate"}>{i.status}{i.paid_on ? ` ${fmtDate(i.paid_on)}` : ""}</Badge>
          ),
        ],
      }))}
    />
  );
}

export function projectGrid(projects: Project[], timesheets: Timesheet[], cname: Map<string, string>) {
  return (
    <DataGrid
      fileName="projects"
      minWidth="min-w-[44rem]"
      empty="No projects yet."
      columns={[{ key: "p", label: "Project" }, { key: "c", label: "Client" }, { key: "s", label: "Start" }, { key: "e", label: "End" }, { key: "h", label: "Hours logged", align: "right" }, { key: "r", label: "Rate", align: "right" }, { key: "st", label: "Status" }]}
      rows={projects.map((p) => {
        const late = projectLate(p);
        const hours = timesheets.filter((t) => t.project_id === p.id).reduce((a, t) => a + Number(t.hours), 0);
        return {
          key: p.id,
          values: [p.name, cname.get(p.client_id ?? ""), p.start_date, p.end_date, hours, p.hourly_rate ?? "", late ? "delayed" : p.status],
          cells: [
            projectLink(p.id, p.name),
            clientLink(p.client_id, cname.get(p.client_id ?? "")),
            fmtDate(p.start_date),
            fmtDate(p.end_date),
            hours,
            p.hourly_rate ? inr(p.hourly_rate) : "—",
            <Badge key="s" tone={late ? "red" : p.status === "active" ? "green" : "slate"}>{late ? "delayed" : p.status}</Badge>,
          ],
        };
      })}
    />
  );
}

export function timesheetGrid(timesheets: Timesheet[], sname: Map<string, string>, pname: Map<string, string>, hide: "staff" | "project" | null = null) {
  const cols = [
    { key: "d", label: "Date" },
    { key: "e", label: "Employee", hidden: hide === "staff" },
    { key: "p", label: "Project", hidden: hide === "project" },
    { key: "h", label: "Hours", align: "right" as const },
    { key: "n", label: "Note" },
  ];
  return (
    <DataGrid
      fileName="timesheets"
      empty="No hours logged yet."
      footer={<>{timesheets.reduce((a, t) => a + Number(t.hours), 0)} h</>}
      columns={cols}
      rows={timesheets.map((t) => ({
        key: t.id,
        values: [t.work_date, sname.get(t.staff_id), pname.get(t.project_id), Number(t.hours), t.note],
        cells: [<span key="d" className="whitespace-nowrap">{fmtDate(t.work_date)}</span>, employeeLink(t.staff_id, sname.get(t.staff_id)), projectLink(t.project_id, pname.get(t.project_id)), t.hours, <span key="n" className="text-xs">{t.note ?? ""}</span>],
      }))}
    />
  );
}

export function milestoneGrid(milestones: Milestone[], pname: Map<string, string>, showProject = true) {
  return (
    <DataGrid
      fileName="milestones"
      empty="No milestones yet."
      columns={[{ key: "p", label: "Project", hidden: !showProject }, { key: "m", label: "Milestone" }, { key: "d", label: "Due" }, { key: "s", label: "Status" }]}
      rows={milestones.map((m) => {
        const late = !m.done && m.due_date < todayISO();
        const status = m.done ? `Done ${fmtDate(m.done_on)}` : late ? "Delayed" : "Open";
        return {
          key: m.id,
          className: late ? "!bg-red-50" : undefined,
          values: [pname.get(m.project_id), m.title, m.due_date, status],
          cells: [
            projectLink(m.project_id, pname.get(m.project_id)),
            <span key="t" className="font-medium">{m.title}</span>,
            fmtDate(m.due_date),
            <form key="s" action={toggleMilestoneAction.bind(null, m.id, !m.done)}><button><Badge tone={m.done ? "green" : late ? "red" : "amber"}>{m.done ? `Done ${fmtDate(m.done_on)}` : late ? "Delayed – mark done" : "Open – mark done"}</Badge></button></form>,
          ],
        };
      })}
    />
  );
}
