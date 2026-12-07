import Link from "@/components/link";
import { notFound } from "next/navigation";
import { FormActions, FormGrid, FormGroup, RecordHeader, TextField } from "@/components/form-sections";
import { RecordForm, RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Badge, PageHeader, StatusBadge } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { isAdmin, requireStaff } from "@/lib/session";
import type { AuditRow, LabSystem } from "@/lib/types";
import { AddForm, AuditRegister, Block, FieldTable, Panel, Register, SummaryCard } from "../../courses/record-parts";
import { assignLabSystemAction, saveLabSystemAction, setLabStatusAction } from "../../module-actions";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "details", label: "System Details" },
  { id: "allocation", label: "Allocation" },
  { id: "maintenance", label: "Maintenance" },
  { id: "history", label: "History" },
];

const statusTone = (s: LabSystem["status"]) => (s === "assigned" ? "blue" : s === "available" ? "green" : "amber");
const statusLabel = (s: LabSystem["status"]) => (s === "assigned" ? "Allocated" : s === "available" ? "Available" : "Maintenance");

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
  const s = l.student_id ? byId.get(l.student_id) : undefined;
  const taken = new Set(systems.map((x) => x.student_id).filter(Boolean));
  const eligible = students.filter((x) => x.status === "active" && (x.id === l.student_id || !taken.has(x.id)));
  const tvRef = access.find((a) => a.student_id === l.student_id && a.channel === "teamviewer")?.external_ref;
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
        <span className="text-[12px] text-[#475569]">Allocated to: <b>{s ? s.full_name : "Nobody"}</b></span>
        <TabLink to="details" className="btn-ghost py-1 text-xs">Edit</TabLink>
        {l.status !== "maintenance" && <TabLink to="allocation" className="btn-ghost py-1 text-xs">Allocate</TabLink>}
      </RecordHeader>

      {/* ---------------------------------------------------------------- Overview */}
      <TabPanel id="overview" className="space-y-3">
        <h2 className="text-[16px] font-bold text-[#23354b]">Complete system overview</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          <SummaryCard title="Status">
            <li>{status}</li>
            {l.notes && <li className="text-amber-700">{l.notes}</li>}
          </SummaryCard>
          <SummaryCard title="Allocation">
            {s ? (
              <>
                <li><Link href={`/students/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link> <span className="text-muted">· {s.enrollment_no}</span></li>
                <li>Since {fmtDate(l.assigned_at)} · {s.batch_name ?? "No batch"}</li>
              </>
            ) : <li className="text-muted">Not allocated</li>}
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
        <Block title="Allocation" to="allocation">
          <FieldTable rows={[
            ["Student", s ? <Link href={`/students/${s.id}`} className="text-navy hover:text-brand">{s.full_name}</Link> : null], ["Enrollment no.", s?.enrollment_no],
            ["Course", s?.course_name], ["Batch", s?.batch_name],
            ["Allocated since", l.assigned_at ? fmtDate(l.assigned_at) : null], ["Student's TeamViewer ID", tvRef],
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

      {/* ---------------------------------------------------------------- Allocation */}
      <TabPanel id="allocation" className="space-y-3">
        <Panel title="Who uses this system">
          <Register
            head={["Student", "Enrollment no.", "Course", "Batch", "Since", "TeamViewer ID", "Status"]}
            min="52rem"
            empty="This system is not allocated to anyone."
            rows={s ? [[
              <Link key="n" href={`/students/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>,
              s.enrollment_no, s.course_name, s.batch_name, fmtDate(l.assigned_at),
              <span key="t" className="font-mono text-xs">{tvRef ?? l.teamviewer_id}</span>,
              <StatusBadge key="s" status={s.status} />,
            ]] : []}
          />
          <AddForm>
            {l.status !== "maintenance" ? (
              <form key={`${l.id}:${l.student_id ?? ""}`} action={assignLabSystemAction}>
                <input type="hidden" name="id" value={l.id} />
                <FormGroup title={s ? "Change allocation" : "Allocate to a student"} first>
                  <div className="flex flex-wrap items-end gap-2">
                    <div>
                      <label className="label" htmlFor="lab-allocate">Student</label>
                      <select id="lab-allocate" name="student_id" defaultValue={l.student_id ?? ""} aria-label={`Allocate ${l.code}`} className="input w-72">
                        <option value="">— Free —</option>
                        {eligible.map((x) => <option key={x.id} value={x.id}>{x.full_name} ({x.enrollment_no})</option>)}
                      </select>
                    </div>
                    <button className="btn-primary">Save</button>
                  </div>
                </FormGroup>
                <p className="mt-2 text-[12px] text-muted">Allocating maps this system&apos;s TeamViewer ID to the student; choosing “Free” releases it.</p>
              </form>
            ) : (
              <p className="text-[13px] text-amber-800">This system is in maintenance. Put it back in service from the Maintenance tab before allocating it.</p>
            )}
          </AddForm>
        </Panel>
        <Panel title={`Other systems (${others.length})`}>
          <Register
            head={["System", "Location", "Status", "Allocated to"]}
            empty="No other systems."
            rows={others.map((x) => {
              const st = x.student_id ? byId.get(x.student_id) : undefined;
              return [
                <Link key="c" href={`/lab/${x.id}`} className="font-medium text-navy hover:text-brand">{x.code}</Link>,
                x.location,
                <Badge key="s" tone={statusTone(x.status)}>{statusLabel(x.status)}</Badge>,
                st ? <Link key="st" href={`/students/${st.id}`} className="hover:text-brand">{st.full_name}</Link> : null,
              ];
            })}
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
              <span className="text-[12px] text-muted">{l.status === "maintenance" ? "Marks the system available again." : "Releases any student allocated to it and marks it under maintenance."}</span>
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
          <p className="mt-3 text-[12px] text-muted">To remove this system from the lab, use “Remove” on the <Link href="/lab" className="text-brand underline">System allocation</Link> list.</p>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- History */}
      <TabPanel id="history" className="space-y-3">
        <Panel title="History">
          <Register
            head={["When", "Event"]}
            min="28rem"
            empty="No allocation recorded."
            rows={l.assigned_at && s ? [[fmtDate(l.assigned_at), <>Allocated to <Link href={`/students/${s.id}`} className="text-navy hover:text-brand">{s.full_name}</Link></>]] : []}
          />
          {history.length > 0 && <div className="mt-3"><AuditRegister rows={history} label={() => "Lab system"} /></div>}
        </Panel>
      </TabPanel>
    </RecordTabs>
  );
}
