import { Monitor } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, RecordEditor, TextField } from "@/components/form-sections";
import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { istDateTime, within } from "@/lib/format";
import { labPcReports } from "@/lib/integrations/attendance-import";
import { getRepo } from "@/lib/server";
import { linkTeamViewerIdAction, removeLabSystemAction, saveLabSystemAction, setLabStatusAction } from "../module-actions";

export const metadata = { title: "System / lab" };

export default async function LabPage() {
  const repo = await getRepo();
  const [systems, students, access] = await Promise.all([repo.labSystems(), repo.students(), repo.accessOverview()]);
  const reports = await labPcReports(systems.map((l) => l.code));
  const tvRef = new Map(access.filter((a) => a.channel === "teamviewer" && a.external_ref).map((a) => [a.student_id, a.external_ref!]));
  const mapped = students.filter((s) => tvRef.has(s.id));
  const pickable = students.filter((s) => s.status === "active").sort((a, b) => a.full_name.localeCompare(b.full_name));
  const linked = new Set([...tvRef.values()].flatMap((v) => v.split(/[,;/]+/).map((x) => x.replace(/\D/g, ""))));
  // TeamViewer IDs that connected to a lab PC but aren't any student's yet, newest first.
  const unknown = new Map<string, { id: string; name: string; last: string; count: number; pcs: string[] }>();
  for (const [code, r] of reports) for (const u of r.unknown) {
    if (linked.has(u.id)) continue;
    const m = unknown.get(u.id);
    unknown.set(u.id, { id: u.id, name: u.name || m?.name || "", last: !m || u.last > m.last ? u.last : m.last, count: (m?.count ?? 0) + u.count, pcs: [...new Set([...(m?.pcs ?? []), code])] });
  }
  const notLinked = [...unknown.values()].sort((a, b) => b.last.localeCompare(a.last));
  const fresh = (at?: string) => within(at, 30);

  return (
    <>
      <PageHeader title="System & Lab Management 360°" subtitle="Lab PCs are shared: any student can connect to any free PC from their own TeamViewer. The tool on each PC reports who connected, and that counts as the student's lab attendance." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Lab PCs" value={systems.length} />
        <Stat label="Available" value={systems.filter((s) => s.status !== "maintenance").length} tone="green" />
        <Stat label="In maintenance" value={systems.filter((s) => s.status === "maintenance").length} tone="amber" />
        <Stat label="Reporting (last 30 min)" value={systems.filter((s) => fresh(reports.get(s.code)?.at)).length} tone="blue" />
      </div>

      <Card title="Lab PCs (shared by all students)" icon={<Monitor size={15} />} className="mt-5">
        <DataGrid
          fileName="lab-systems"
          minWidth="min-w-[64rem]"
          empty="No lab PCs yet."
          columns={[
            { key: "system", label: "System" }, { key: "location", label: "Location / specs" }, { key: "tv", label: "TeamViewer ID" },
            { key: "status", label: "Status" }, { key: "tool", label: "Lab PC tool" }, { key: "last", label: "Last used by" }, { key: "actions", label: "" },
          ]}
          rows={systems.map((l) => {
            const r = reports.get(l.code);
            const last = r?.recent[0];
            const status = l.status === "maintenance" ? "Maintenance" : "Available";
            const tool = !r ? "Not set up" : fresh(r.at) ? "Reporting" : "Not reporting";
            return {
              key: l.id,
              values: [l.code, [l.location, l.specs, l.notes].filter(Boolean).join(" · "), l.teamviewer_id, status, tool, last?.name ?? "", ""],
              cells: [
                <Link key="c" href={`/lab/${l.id}`} className="font-medium text-navy hover:text-brand">{l.code}</Link>,
                <span key="l" className="text-xs">{l.location}<span className="block text-muted">{l.specs}</span>{l.notes && <span className="block text-amber-700">{l.notes}</span>}</span>,
                <span key="t" className="font-mono text-xs">{l.teamviewer_id ?? "—"}</span>,
                <Badge key="s" tone={l.status === "maintenance" ? "amber" : "green"}>{status}</Badge>,
                <span key="r" className="text-xs">
                  <Badge tone={!r ? "slate" : fresh(r.at) ? "green" : "red"}>{tool}</Badge>
                  {r && <span className="block text-[11px] text-muted">last report {istDateTime(r.at)}</span>}
                </span>,
                <span key="u" className="text-xs">{last ? <><Link href={`/students/${last.student_id}`} className="font-medium hover:text-brand">{last.name}</Link><span className="block text-[11px] text-muted">{istDateTime(last.start)}</span></> : "—"}</span>,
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
        <p className="px-4 pb-3 text-[11px] text-muted">Set up the lab PC tool once on each PC: Settings → TeamViewer — lab attendance.</p>
      </Card>

      <Card title={`TeamViewer IDs not linked to a student (${notLinked.length})`} className="mt-5">
        <DataGrid
          fileName="teamviewer-not-linked"
          empty="Nothing to link: every TeamViewer ID that connected to a lab PC belongs to a student."
          columns={[{ key: "id", label: "TeamViewer ID" }, { key: "name", label: "Name in TeamViewer" }, { key: "pcs", label: "Lab PCs" }, { key: "last", label: "Last connected" }, { key: "link", label: "Link to student" }]}
          rows={notLinked.map((u) => ({
            key: u.id,
            values: [u.id, u.name, u.pcs.join(", "), istDateTime(u.last), ""],
            cells: [
              <span key="i" className="font-mono text-xs">{u.id}</span>,
              u.name || "—",
              u.pcs.join(", "),
              <span key="l" className="text-xs">{istDateTime(u.last)} · {u.count} session{u.count === 1 ? "" : "s"}</span>,
              <form key="f" action={linkTeamViewerIdAction} className="flex items-center gap-1">
                <input type="hidden" name="tv_id" value={u.id} />
                <select name="student_id" defaultValue="" aria-label={`Student for TeamViewer ${u.id}`} className="input w-52 py-1" required>
                  <option value="">Choose student…</option>
                  {pickable.map((x) => <option key={x.id} value={x.id}>{x.full_name} ({x.enrollment_no})</option>)}
                </select>
                <button className="btn-primary py-1">Link</button>
              </form>,
            ],
          }))}
        />
        <p className="px-4 pb-3 text-[11px] text-muted">Once linked, that student&apos;s sessions from the last 3 days are added to their attendance at the PC&apos;s next report (within 10 minutes).</p>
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
                <TextField label="Code" name="code" required placeholder="e.g. MASTERVLSI-114" />
                <TextField label="Location" name="location" />
                <TextField label="Specs / tools" name="specs" wide />
                <TextField label="TeamViewer ID" name="teamviewer_id" />
                <TextField label="Notes" name="notes" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">+ Add</button></FormActions>
          </form>
        </Card>

        <Card title={`Students' own TeamViewer IDs (${mapped.length})`}>
          <DataGrid
            fileName="teamviewer-ids"
            empty="No student TeamViewer IDs yet. Link them from the list above, or add them on the student's Access tab."
            columns={[{ key: "student", label: "Student" }, { key: "tv", label: "TeamViewer ID(s)" }]}
            rows={mapped.map((s) => ({
              key: s.id,
              values: [s.full_name, tvRef.get(s.id)],
              cells: [
                <Link key="n" href={`/students/${s.id}`} className="hover:text-brand">{s.full_name}</Link>,
                <span key="t" className="font-mono text-xs">{tvRef.get(s.id)}</span>,
              ],
            }))}
          />
        </Card>
      </div>
    </>
  );
}
