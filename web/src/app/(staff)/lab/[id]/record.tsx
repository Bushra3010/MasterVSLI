import Link from "@/components/link";
import { notFound } from "next/navigation";
import { FormActions, FormGrid, FormGroup, RecordHeader, TextField } from "@/components/form-sections";
import { RecordForm, RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Badge, PageHeader } from "@/components/ui";
import { addDays, fmtDate, istDateTime, todayISO } from "@/lib/format";
import { labPcReports } from "@/lib/integrations/attendance-import";
import { getRepo } from "@/lib/server";
import { isAdmin, requireStaff } from "@/lib/session";
import type { AttendanceRecord, AuditRow, LabSystem } from "@/lib/types";
import { AddForm, AuditRegister, Block, FieldTable, Panel, Register, SummaryCard } from "../../courses/record-parts";
import { saveLabSystemAction, setLabStatusAction } from "../../module-actions";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "details", label: "System Details" },
  { id: "usage", label: "Usage" },
  { id: "maintenance", label: "Maintenance" },
  { id: "history", label: "History" },
];

const statusTone = (s: LabSystem["status"]) => (s === "maintenance" ? "amber" : "green");
const statusLabel = (s: LabSystem["status"]) => (s === "maintenance" ? "Maintenance" : "Available");

/** One lab system, laid out like ERP 360's record pages. */
export async function LabSystemRecord({ id, initial }: { id: string; initial?: string }) {
  const session = await requireStaff();
  const repo = await getRepo();
  const [systems, students, access] = await Promise.all([repo.labSystems(), repo.students(), repo.accessOverview()]);
  const l = systems.find((x) => x.id === id);
  if (!l) notFound();
  const history = isAdmin(session)
    ? await repo.list<AuditRow>("audit_log", { eq: { table_name: "lab_systems", record_id: id }, order: { column: "at", ascending: false }, limit: 100 }).catch(() => [] as AuditRow[])
    : [];
  const byId = new Map(students.map((s) => [s.id, s]));
  const report = (await labPcReports([l.code])).get(l.code);
  const usage = await repo.list<AttendanceRecord>("attendance_records", { eq: { source: "teamviewer", external_ref: l.code }, order: { column: "session_date", ascending: false }, limit: 200 }).catch(() => [] as AttendanceRecord[]);
  const tvOf = new Map(access.filter((a) => a.channel === "teamviewer" && a.external_ref).map((a) => [a.student_id, a.external_ref!]));
  const usersThisMonth = new Set(usage.filter((u) => u.session_date >= addDays(todayISO(), -30)).map((u) => u.student_id)).size;
  const status = <Badge tone={statusTone(l.status)}>{statusLabel(l.status)}</Badge>;
  const others = systems.filter((x) => x.id !== l.id);

  return (
    <RecordTabs tabs={TABS} initial={initial}>
      <PageHeader
        title="System & Lab Management 360°"
        subtitle={`${l.code}${l.location ? ` · ${l.location}` : ""}`}
        actions={<Link href="/lab" className="btn-ghost">All Systems</Link>}
        tabs={<RecordTabStrip label="Lab system sections" />}
      />
      <RecordHeader name={l.code} code={l.location ?? undefined} status={status}>
        <span className="text-[12px] text-[#475569]">TeamViewer <b className="font-mono">{l.teamviewer_id ?? "—"}</b></span>
        <span className="text-[12px] text-[#475569]">Shared by all students</span>
        <TabLink to="details" className="btn-ghost py-1 text-xs">Edit</TabLink>
        <TabLink to="usage" className="btn-ghost py-1 text-xs">Usage</TabLink>
      </RecordHeader>

      {/* ---------------------------------------------------------------- Overview */}
      <TabPanel id="overview" className="space-y-3">
        <h2 className="text-[16px] font-bold text-[#23354b]">Complete system overview</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          <SummaryCard title="Status">
            <li>{status}</li>
            {l.notes && <li className="text-amber-700">{l.notes}</li>}
          </SummaryCard>
          <SummaryCard title="Usage">
            <li><b>{usersThisMonth}</b> student{usersThisMonth === 1 ? "" : "s"} in the last 30 days</li>
            <li>Lab PC tool: {report ? <>last report {istDateTime(report.at)}</> : <span className="text-amber-700">not set up</span>}</li>
          </SummaryCard>
          <SummaryCard title="Lab">
            <li><b>{systems.length}</b> systems · <b>{systems.filter((x) => x.status === "available").length}</b> available</li>
            <li><b>{systems.filter((x) => x.status === "maintenance").length}</b> in maintenance</li>
          </SummaryCard>
        </div>
        <Block title="System details" to="details">
          <FieldTable rows={[
            ["Code", l.code], ["Location", l.location],
            ["Specs / tools", l.specs], ["TeamViewer ID", l.teamviewer_id],
            ["Status", status], ["Notes", l.notes],
          ]} />
        </Block>

      </TabPanel>

      {/* ---------------------------------------------------------------- System Details (same save as /lab) */}
      <TabPanel id="details" className="space-y-3">
        <Panel title="System Details">
          <RecordForm action={saveLabSystemAction}>
            <input type="hidden" name="id" value={l.id} />
            <FormGroup title="System details" first>
              <FormGrid cols={2}>
                <TextField label="Code" name="code" value={l.code} required />
                <TextField label="Location" name="location" value={l.location} />
                <TextField label="Specs / tools" name="specs" value={l.specs} wide />
                <TextField label="TeamViewer ID" name="teamviewer_id" value={l.teamviewer_id} />
                <TextField label="Notes" name="notes" value={l.notes} />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">Save</button></FormActions>
          </RecordForm>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Usage */}
      <TabPanel id="usage" className="space-y-3">
        <Panel title="Who used this PC">
          <Register
            head={["Date", "Student", "Enrollment no.", "First in", "Last out", "Minutes", "Their TeamViewer ID"]}
            min="52rem"
            empty={report ? "No student sessions on this PC in the reports so far." : "The lab PC tool isn't set up on this PC yet (Settings → TeamViewer — lab attendance)."}
            rows={usage.map((u) => {
              const st = byId.get(u.student_id);
              return [
                fmtDate(u.session_date),
                st ? <Link key="n" href={`/students/${st.id}`} className="font-medium text-navy hover:text-brand">{st.full_name}</Link> : "—",
                st?.enrollment_no, istDateTime(u.check_in), istDateTime(u.check_out), u.duration_minutes,
                <span key="t" className="font-mono text-xs">{tvOf.get(u.student_id) ?? "—"}</span>,
              ];
            })}
          />
          {report && report.unknown.length > 0 && (
            <p className="mt-3 text-[12px] text-amber-800">{report.unknown.length} TeamViewer ID{report.unknown.length === 1 ? "" : "s"} connected here but {report.unknown.length === 1 ? "isn't" : "aren't"} linked to a student yet — link them on the <Link href="/lab" className="underline">Lab systems</Link> page.</p>
          )}
        </Panel>
        <Panel title={`Other lab PCs (${others.length})`}>
          <Register
            head={["System", "Location", "TeamViewer ID", "Status"]}
            empty="No other systems."
            rows={others.map((x) => [
              <Link key="c" href={`/lab/${x.id}`} className="font-medium text-navy hover:text-brand">{x.code}</Link>,
              x.location,
              <span key="t" className="font-mono text-xs">{x.teamviewer_id ?? "—"}</span>,
              <Badge key="s" tone={statusTone(x.status)}>{statusLabel(x.status)}</Badge>,
            ])}
          />
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Maintenance */}
      <TabPanel id="maintenance" className="space-y-3">
        <Panel title="Maintenance">
          <FieldTable rows={[["Status", status], ["Notes", l.notes], ["Specs / tools", l.specs], ["Location", l.location]]} />
          <AddForm>
            <div className="flex flex-wrap items-center gap-3">
              {l.status === "maintenance"
                ? <form action={setLabStatusAction.bind(null, l.id, "available")}><button className="btn-primary">Back in service</button></form>
                : <form action={setLabStatusAction.bind(null, l.id, "maintenance")}><button className="btn-primary">Send to maintenance</button></form>}
              <span className="text-[12px] text-muted">{l.status === "maintenance" ? "Marks the PC available again." : "Marks the PC under maintenance, so students know not to use it."}</span>
            </div>
          </AddForm>
          <AddForm>
            <form action={saveLabSystemAction}>
              <input type="hidden" name="id" value={l.id} />
              <input type="hidden" name="code" value={l.code} />
              <input type="hidden" name="location" value={l.location ?? ""} />
              <input type="hidden" name="specs" value={l.specs ?? ""} />
              <input type="hidden" name="teamviewer_id" value={l.teamviewer_id ?? ""} />
              <FormGroup title="Maintenance note" first>
                <FormGrid cols={1}>
                  <TextField label="Notes" name="notes" value={l.notes} placeholder="e.g. Monitor flickers — replacement ordered" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">Save note</button></FormActions>
            </form>
          </AddForm>
          <p className="mt-3 text-[12px] text-muted">To remove this system from the lab, use “Remove” on the <Link href="/lab" className="text-brand underline">Lab PCs</Link> list.</p>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- History */}
      <TabPanel id="history" className="space-y-3">
        <Panel title="History">
          <Register
            head={["When", "Event"]}
            min="28rem"
            empty="Nothing recorded yet."
            rows={report ? [[istDateTime(report.at), <>Last report from the lab PC tool: {report.sessions} session{report.sessions === 1 ? "" : "s"} in the last 3 days, {report.saved} attendance day{report.saved === 1 ? "" : "s"} saved</>]] : []}
          />
          {history.length > 0 && <div className="mt-3"><AuditRegister rows={history} label={() => "Lab system"} /></div>}
        </Panel>
      </TabPanel>
    </RecordTabs>
  );
}
