import { Monitor } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, RecordEditor, TextField } from "@/components/form-sections";
import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { assignLabSystemAction, removeLabSystemAction, saveLabSystemAction, setLabStatusAction } from "../module-actions";

export const metadata = { title: "System / lab" };

export default async function LabPage() {
  const repo = await getRepo();
  const [systems, students, access] = await Promise.all([repo.labSystems(), repo.students(), repo.accessOverview()]);
  const byId = new Map(students.map((s) => [s.id, s]));
  const taken = new Set(systems.map((l) => l.student_id).filter(Boolean));
  const eligible = students.filter((s) => s.status === "active");
  const tvRef = new Map(access.filter((a) => a.channel === "teamviewer" && a.external_ref).map((a) => [a.student_id, a.external_ref!]));
  const mapped = students.filter((s) => tvRef.has(s.id));

  return (
    <>
      <PageHeader title="System & Lab Management 360°" subtitle="Lab systems, who each one is allocated to, and the TeamViewer ID mapped to that student." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Systems" value={systems.length} />
        <Stat label="Allocated" value={systems.filter((s) => s.status === "assigned").length} tone="blue" />
        <Stat label="Available" value={systems.filter((s) => s.status === "available").length} tone="green" />
        <Stat label="In maintenance" value={systems.filter((s) => s.status === "maintenance").length} tone="amber" />
      </div>

      <Card title="System allocation" icon={<Monitor size={15} />} className="mt-5">
        <DataGrid
          fileName="lab-systems"
          minWidth="min-w-[64rem]"
          empty="No lab systems yet."
          columns={[
            { key: "system", label: "System" }, { key: "location", label: "Location / specs" }, { key: "tv", label: "TeamViewer ID" },
            { key: "status", label: "Status" }, { key: "student", label: "Allocated to" }, { key: "allocate", label: "Allocate" }, { key: "actions", label: "" },
          ]}
          rows={systems.map((l) => {
            const s = l.student_id ? byId.get(l.student_id) : undefined;
            const status = l.status === "assigned" ? "Allocated" : l.status === "available" ? "Available" : "Maintenance";
            return {
              key: l.id,
              values: [l.code, [l.location, l.specs, l.notes].filter(Boolean).join(" · "), l.teamviewer_id, status, s?.full_name, "", ""],
              cells: [
                <Link key="c" href={`/lab/${l.id}`} className="font-medium text-navy hover:text-brand">{l.code}</Link>,
                <span key="l" className="text-xs">{l.location}<span className="block text-muted">{l.specs}</span>{l.notes && <span className="block text-amber-700">{l.notes}</span>}</span>,
                <span key="t" className="font-mono text-xs">{l.teamviewer_id ?? "—"}</span>,
                <Badge key="s" tone={l.status === "assigned" ? "blue" : l.status === "available" ? "green" : "amber"}>{status}</Badge>,
                <span key="a">{s ? <Link href={`/students/${s.id}`} className="font-medium hover:text-brand">{s.full_name}</Link> : "—"}{l.assigned_at && <span className="block text-[11px] text-muted">since {fmtDate(l.assigned_at)}</span>}</span>,
                l.status !== "maintenance" ? (
                  <form key={`${l.id}:${l.student_id ?? ""}`} action={assignLabSystemAction} className="flex items-center gap-1">
                    <input type="hidden" name="id" value={l.id} />
                    <select name="student_id" defaultValue={l.student_id ?? ""} aria-label={`Allocate ${l.code}`} className="input w-44 py-1">
                      <option value="">— Free —</option>
                      {eligible.filter((x) => x.id === l.student_id || !taken.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.full_name} ({x.enrollment_no})</option>)}
                    </select>
                    <button className="btn-primary py-1">Save</button>
                  </form>
                ) : null,
                <span key="x" className="whitespace-nowrap text-xs">
                  {l.status === "maintenance"
                    ? <form action={setLabStatusAction.bind(null, l.id, "available")} className="inline"><button className="text-emerald-700 hover:underline">Back in service</button></form>
                    : <form action={setLabStatusAction.bind(null, l.id, "maintenance")} className="inline"><button className="text-amber-700 hover:underline">Maintenance</button></form>}
                  {" · "}
                  <form action={removeLabSystemAction.bind(null, l.id)} className="inline"><button className="text-brand hover:underline">Remove</button></form>
                </span>,
              ],
            };
          })}
        />
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title="Add or edit systems">
          {systems.map((l) => (
            <RecordEditor key={l.id} title={<Link href={`/lab/${l.id}`} className="hover:text-brand">{l.code}</Link>} meta={[l.location, l.teamviewer_id && `TV ${l.teamviewer_id}`].filter(Boolean).join(" · ")}>
              <form action={saveLabSystemAction}>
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
              </form>
            </RecordEditor>
          ))}
          <form action={saveLabSystemAction} className={systems.length ? "mt-4 border-t border-line pt-4" : undefined}>
            <FormGroup title="Add a system" first>
              <FormGrid cols={2}>
                <TextField label="Code" name="code" required placeholder="e.g. LAB-PC-06" />
                <TextField label="Location" name="location" />
                <TextField label="Specs / tools" name="specs" wide />
                <TextField label="TeamViewer ID" name="teamviewer_id" />
                <TextField label="Notes" name="notes" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">+ Add</button></FormActions>
          </form>
        </Card>

        <Card title={`TeamViewer mapping (${mapped.length} students)`}>
          <DataGrid
            fileName="teamviewer-mapping"
            empty="No TeamViewer IDs mapped yet. Allocating a system maps its ID automatically."
            columns={[{ key: "student", label: "Student" }, { key: "tv", label: "TeamViewer ID" }, { key: "system", label: "Lab system" }]}
            rows={mapped.map((s) => {
              const sys = systems.find((l) => l.student_id === s.id);
              return {
                key: s.id,
                values: [s.full_name, tvRef.get(s.id), sys?.code ?? "Own device"],
                cells: [
                  <Link key="n" href={`/students/${s.id}`} className="hover:text-brand">{s.full_name}</Link>,
                  <span key="t" className="font-mono text-xs">{tvRef.get(s.id)}</span>,
                  sys ? <Link key="l" href={`/lab/${sys.id}`} className="hover:text-brand">{sys.code}</Link> : <span key="l" className="text-muted">Own device</span>,
                ],
              };
            })}
          />
        </Card>
      </div>
    </>
  );
}
