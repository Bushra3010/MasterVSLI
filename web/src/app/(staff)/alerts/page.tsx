import { AlertTriangle, ArrowUpRight, BellRing, CheckCircle2, Clock } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { ALERT_RULES } from "@/lib/repo-crm";
import { getRepo } from "@/lib/server";
import type { AlertContact, AlertRow } from "@/lib/types";
import { FormActions, FormGrid, FormGroup, SelectField, TextField } from "@/components/form-sections";
import { deleteRowAction, resolveAlertAction, saveRowAction } from "../crm-actions";
import { RunAlerts } from "./run-alerts";

export const metadata = { title: "Alerts & escalation" };

const LINK: Record<string, (ref: string) => string> = {
  fee_overdue: (r) => `/students/${r}`,
  attendance: (r) => `/students/${r}`,
  training_expiry: (r) => `/students/${r}`,
  mou_renewal: () => `/colleges?tab=mou`,
  corporate_payment: () => `/enrich?tab=invoices`,
  lead_follow_up: (r) => `/leads?id=${r}`,
  project_delay: () => `/enrich?tab=projects`,
};
const levelLabel = (l: number) => (l === 1 ? "Initial" : l === 2 ? "1st escalation" : "Final escalation");
const ist = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const levelTone = (l: number) => (l >= 3 ? "red" : l === 2 ? "amber" : "blue") as "red" | "amber" | "blue";

export default async function AlertsPage({ searchParams }: PageProps<"/alerts">) {
  const sp = await searchParams;
  const show = typeof sp.show === "string" ? sp.show : "open";
  const kind = typeof sp.kind === "string" ? sp.kind : "";
  const repo = await getRepo();
  const [alerts, contacts] = await Promise.all([repo.list<AlertRow>("alerts", { order: { column: "created_at", ascending: false } }), repo.list<AlertContact>("alert_contacts", { order: { column: "role_name" } })]);
  const roles = [...new Set(Object.values(ALERT_RULES).flatMap((r) => r.chain))];
  const open = alerts.filter((a) => a.status === "open");
  const shown = alerts.filter((a) => (show === "all" || a.status === show) && (!kind || a.kind === kind));
  const now = new Date().getTime(); // server component: rendered once per request

  return (
    <>
      <PageHeader
        title="Alerts & Escalation Management"
        subtitle="Key events automatically generate alerts to the responsible person, and escalate if unresolved within the SLA."
        actions={<RunAlerts />}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Open alerts" value={open.length} tone="red" icon={<BellRing size={18} />} />
        <Stat label="Escalated (level 2+)" value={open.filter((a) => a.level >= 2).length} tone="amber" icon={<ArrowUpRight size={18} />} />
        <Stat label="Past SLA now" value={open.filter((a) => Date.parse(a.due_at) < now).length} tone="red" icon={<Clock size={18} />} />
        <Stat label="Resolved" value={alerts.filter((a) => a.status === "resolved").length} tone="green" icon={<CheckCircle2 size={18} />} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card
          title="Alerts"
          bodyClass="p-0 overflow-x-auto"
          actions={<div className="flex gap-1 text-xs">{["open", "resolved", "all"].map((f) => <Link key={f} href={`/alerts?show=${f}${kind ? `&kind=${kind}` : ""}`} className={`rounded-[6px] px-2 py-0.5 capitalize ${show === f ? "bg-[#e1ebf5] font-medium text-[#20354b]" : "text-muted hover:bg-slate-100 hover:text-navy"}`}>{f}</Link>)}</div>}
        >
          <div className="p-3">
            <DataGrid
              fileName={`alerts-${show}`}
              minWidth="min-w-[52rem]"
              empty="No alerts. Press “Run alert engine” to scan now (it also runs daily)."
              columns={[{ key: "r", label: "Raised" }, { key: "a", label: "Alert" }, { key: "o", label: "Responsible" }, { key: "l", label: "Level" }, { key: "s", label: "SLA due" }, { key: "x", label: "Action" }]}
              rows={shown.map((a) => {
                const late = a.status === "open" && Date.parse(a.due_at) < now;
                const done = `Resolved ${a.resolved_at ? fmtDate(a.resolved_at) : ""}${a.resolved_note ? ` · ${a.resolved_note}` : ""}`;
                return {
                  key: a.id,
                  className: late ? "!bg-red-50" : undefined,
                  values: [a.created_at?.slice(0, 10), `${a.title} ${ALERT_RULES[a.kind]?.label ?? ""} ${a.details ?? ""}`, a.owner_role, levelLabel(a.level), a.due_at?.slice(0, 16), a.status === "open" ? (late ? "Past SLA" : "Open") : done],
                  cells: [
                    <span key="r" className="whitespace-nowrap">{fmtDate(a.created_at)}</span>,
                    <span key="a">
                      <Link href={LINK[a.kind]?.(a.ref_id) ?? "#"} className="font-medium text-navy hover:text-brand">{a.title}</Link>
                      <div className="text-[11px] text-muted">{ALERT_RULES[a.kind]?.label} · {a.details}</div>
                    </span>,
                    a.owner_role,
                    <Badge key="l" tone={levelTone(a.level)}>{levelLabel(a.level)}</Badge>,
                    <span key="s" className={`whitespace-nowrap text-xs ${late ? "font-medium text-red-700" : ""}`}>{ist(a.due_at)}</span>,
                    a.status === "open" ? (
                      <form key="x" action={resolveAlertAction.bind(null, a.id)} className="flex items-center gap-1">
                        <input name="note" placeholder="What was done?" aria-label="Resolution note" className="input w-36 py-1" />
                        <button className="btn-primary py-1 text-xs">Resolve</button>
                      </form>
                    ) : (
                      <span key="x" className="text-xs text-emerald-700">{done}</span>
                    ),
                  ],
                };
              })}
            />
          </div>
        </Card>

        <Card title="Alert rules & escalation chain" icon={<AlertTriangle size={15} />}>
          <ul className="space-y-2 text-[13px]">
            {Object.entries(ALERT_RULES).map(([k, r]) => (
              <li key={k}>
                <Link href={`/alerts?show=${show}&kind=${kind === k ? "" : k}`} className={`block rounded-[5px] border p-2.5 ${kind === k ? "border-brand bg-brand-soft" : "border-line hover:border-brand"}`}>
                  <div className="flex justify-between"><b className="font-medium text-navy">{r.label}</b><span className="text-xs text-muted">{open.filter((a) => a.kind === k).length} open · SLA {r.sla} h</span></div>
                  <div className="mt-1 text-[11px] text-muted">{r.chain.join(" → ")}</div>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-muted">The engine runs with the daily cron and when you press the button. Unresolved alerts move one level up each time their SLA passes (max 3 levels).</p>
        </Card>
      </div>

      <Card title="Who gets notified (email / WhatsApp)" className="mt-5" bodyClass="p-0 overflow-x-auto">
        <p className="border-b border-line px-4 py-2 text-xs text-muted">When an alert is raised or escalated, everyone listed for the responsible role is emailed and WhatsApped (once email / WhatsApp are set up in Settings).</p>
        <div className="p-3">
          <DataGrid
            fileName="alert-contacts"
            empty="No contacts yet."
            columns={[{ key: "r", label: "Role" }, { key: "n", label: "Name" }, { key: "e", label: "Email" }, { key: "m", label: "Mobile" }, { key: "x", label: "" }]}
            rows={contacts.map((c) => ({
              key: c.id,
              values: [c.role_name, c.name, c.email, c.phone, ""],
              cells: [c.role_name, <span key="n" className="font-medium">{c.name}</span>, c.email, c.phone, <form key="x" action={deleteRowAction.bind(null, "alert_contacts", c.id)}><button className="text-xs text-muted hover:text-brand">Remove</button></form>],
            }))}
          />
        </div>
        <form action={saveRowAction.bind(null, "alert_contacts")} className="border-t border-line p-4">
          <FormGroup title="Add a contact" first>
            <FormGrid cols={4}>
              <SelectField label="Role" name="role_name" options={roles} />
              <TextField label="Person name" name="name" required />
              <TextField label="Email" name="email" type="email" />
              <TextField label="Mobile" name="phone" />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">+ Add contact</button></FormActions>
        </form>
      </Card>
    </>
  );
}
