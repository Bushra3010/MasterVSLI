import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, FormSection, SelectField, TextField } from "@/components/form-sections";
import { Badge, Card, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { SHEET_COLUMNS } from "@/lib/integrations/google-sheets";
import { driveColumns } from "@/lib/drive-columns";
import { getSession, isAdmin } from "@/lib/session";
import { SheetColumns } from "./sheet-columns";
import { getRepo } from "@/lib/server";
import type { Consent } from "@/lib/types";
import { setPlacementGroupAction } from "../crm-actions";
import { createDriveAction, recordResponseAction, setDriveStatusAction, setStageAction } from "../actions";
import { SyncButton } from "./sync-button";

export const metadata = { title: "Placements" };

const STAGES = ["Applied", "Shortlisted", "Interview", "No-show", "Offered", "Rejected", "Joined"];

export default async function PlacementsPage({ searchParams }: PageProps<"/placements">) {
  const sp = await searchParams;
  const repo = await getRepo();
  const [drives, responses, students, consents, placementTerms] = await Promise.all([repo.drives(), repo.responses(), repo.students(), repo.list<Consent>("consents", { eq: { kind: "placement" } }), repo.activeTerms("placement")]);
  const agreed = new Set(consents.filter((c) => c.version === placementTerms?.version).map((c) => c.student_id));
  const activeStudents = students.filter((s) => s.status === "active");
  const groupQueue = students.filter((s) => s.placement_group === "requested");
  const selected = drives.find((d) => d.id === sp.drive) ?? drives.find((d) => d.status === "open") ?? drives[0];
  const student = new Map(students.map((s) => [s.id, s]));
  const [sheetCols, session] = await Promise.all([selected ? driveColumns(selected.id) : { columns: [...SHEET_COLUMNS], custom: false }, getSession()]);
  const rs = responses.filter((r) => r.drive_id === selected?.id);
  const eligible = students.filter((s) => s.status === "active" && s.placement_consent);
  const responded = new Set(rs.map((r) => r.student_id));
  const notResponded = eligible.filter((s) => !responded.has(s.id));
  const yes = responses.filter((r) => r.response === "yes");
  // Everyone who can answer, plus anyone who already did — answered "yes" first.
  const roster = [...new Map([...eligible, ...rs.map((r) => student.get(r.student_id)).filter((x): x is NonNullable<typeof x> => Boolean(x))].map((x) => [x.id, x])).values()]
    .map((x) => ({ s: x, r: rs.find((r) => r.student_id === x.id) }))
    .sort((a, b) => Number(b.r?.response === "yes") - Number(a.r?.response === "yes") || a.s.full_name.localeCompare(b.s.full_name));

  return (
    <>
      <PageHeader title="Placement Management 360°" subtitle="Admin creates a drive → all eligible students see it → “Yes” responses auto-sync to Google Sheets." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Open drives" value={drives.filter((d) => d.status === "open").length} tone="green" />
        <Stat label="Interested (yes)" value={yes.length} tone="blue" />
        <Stat label="Synced to sheet" value={yes.filter((r) => r.synced_to_sheet).length} />
        <Stat label="Offers" value={responses.filter((r) => r.stage === "Offered" || r.stage === "Joined").length} tone="green" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2">
          <Card title={`Placement drives (${drives.length})`} bodyClass="p-3">
            <DataGrid
              fileName="placement-drives"
              minWidth="min-w-[56rem]"
              empty="No drives yet — create one on the right."
              columns={[
                { key: "company", label: "Company" }, { key: "role", label: "Job role" }, { key: "date", label: "Drive date" },
                { key: "loc", label: "Location" }, { key: "mode", label: "Mode" }, { key: "ctc", label: "CTC" }, { key: "status", label: "Status" },
                { key: "yes", label: "Interested", align: "right" }, { key: "no", label: "Not interested", align: "right" }, { key: "open", label: "" },
              ]}
              rows={drives.map((d) => {
                const r = responses.filter((x) => x.drive_id === d.id);
                const y = r.filter((x) => x.response === "yes").length;
                const n = r.filter((x) => x.response === "no").length;
                return {
                  key: d.id,
                  className: d.id === selected?.id ? "!bg-[#fff4e8]" : undefined,
                  values: [d.company, d.job_role, d.drive_date ?? "", d.location, d.interview_mode, d.ctc, d.status, y, n, ""],
                  cells: [
                    <Link key="c" href={`/placements/${d.id}`} className="font-medium text-navy hover:text-brand">{d.company}</Link>,
                    d.job_role,
                    <span key="d" className="whitespace-nowrap">{fmtDate(d.drive_date)}</span>,
                    d.location ?? "—",
                    d.interview_mode ?? "—",
                    d.ctc ?? "—",
                    <StatusBadge key="s" status={d.status} />,
                    <Badge key="y" tone="green">{y}</Badge>,
                    <Badge key="n" tone="red">{n}</Badge>,
                    <span key="o" className="flex gap-2 text-xs whitespace-nowrap">
                      <Link href={`/placements?drive=${d.id}`} aria-current={d.id === selected?.id ? "true" : undefined} className="text-brand hover:underline">Record answers</Link>
                      <Link href={`/placements/${d.id}`} className="text-navy hover:underline">Open record →</Link>
                    </span>,
                  ],
                };
              })}
            />
          </Card>

          {selected && (
            <Card
              title={`Drive participation — ${selected.company}`}
              bodyClass="p-0 overflow-x-auto"
              actions={
                <div className="flex items-center gap-2">
                  <Link href={`/placements/${selected.id}`} className="rounded-[6px] border border-[#dce4ed] bg-white px-2 py-0.5 text-xs text-[#20354b] hover:bg-[#eef5fc]">Open drive record</Link>
                  {(["upcoming", "open", "closed"] as const).filter((s) => s !== selected.status).map((s) => (
                    <form key={s} action={setDriveStatusAction.bind(null, selected.id, s)}>
                      <button className="rounded-[6px] border border-[#dce4ed] bg-[#eef5fc] px-2 py-0.5 text-xs text-[#20354b] capitalize hover:bg-[#e1ebf5]">Mark {s}</button>
                    </form>
                  ))}
                </div>
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3">
                <span className="text-sm text-muted">
                  {[selected.eligibility, `${notResponded.length} eligible students haven't responded`].filter(Boolean).join(" · ")}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <a href={`/api/export/drive?drive=${selected.id}`} className="btn-ghost py-1.5 text-xs">Download sheet (Excel)</a>
                  <SyncButton driveId={selected.id} pending={rs.filter((r) => r.response === "yes" && !r.synced_to_sheet).length} />
                </div>
              </div>
              <table className="table">
                <thead><tr><th>Student</th><th>Interested?</th><th>Stage</th><th>Google Sheet</th></tr></thead>
                <tbody>
                  {roster.map(({ s: st, r }) => (
                    <tr key={st.id}>
                      <td>
                        <Link href={`/students/${st.id}`} className="font-medium hover:text-brand">{st.full_name}</Link>
                        <div className="text-xs text-muted">{st.enrollment_no} · {st.course_name}</div>
                      </td>
                      <td>
                        {selected.status === "closed" ? (
                          r ? <StatusBadge status={r.response} /> : <span className="text-xs text-muted">No answer</span>
                        ) : (
                          <form action={recordResponseAction.bind(null, selected.id)} className="flex gap-1">
                            <input type="hidden" name="student_id" value={st.id} />
                            <button name="response" value="yes" aria-pressed={r?.response === "yes"} className={`btn py-1 text-xs ${r?.response === "yes" ? "bg-emerald-600 text-white" : "border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50"}`}>Yes</button>
                            <button name="response" value="no" aria-pressed={r?.response === "no"} className={`btn py-1 text-xs ${r?.response === "no" ? "bg-red-600 text-white" : "border border-red-200 bg-white text-red-700 hover:bg-red-50"}`}>No</button>
                          </form>
                        )}
                      </td>
                      <td>
                        {r?.response === "yes" ? (
                          <form action={async (f: FormData) => { "use server"; await setStageAction(selected.id, st.id, String(f.get("stage"))); }} className="flex gap-1">
                            <select name="stage" defaultValue={r.stage ?? "Applied"} aria-label="Stage" className="input w-auto py-1 text-xs">
                              {STAGES.map((x) => <option key={x}>{x}</option>)}
                            </select>
                            <button className="btn-ghost py-1 text-xs">Save</button>
                          </form>
                        ) : "—"}
                      </td>
                      <td>
                        {r?.response !== "yes" ? "—" : r.synced_to_sheet ? <Badge tone="green">Synced {fmtDate(r.synced_at)}</Badge> : <Badge tone="amber">Not synced</Badge>}
                      </td>
                    </tr>
                  ))}
                  {!roster.length && <tr><td colSpan={4} className="text-center text-muted">No active students with placement consent yet</td></tr>}
                </tbody>
              </table>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <form id="create-drive" action={createDriveAction} className="scroll-mt-20">
            <FormSection title="Create placement drive">
              <FormGroup title="Company & role" first>
                <FormGrid cols={2}>
                  <TextField label="Company name" name="company" required placeholder="e.g. Intel" />
                  <TextField label="Job role" name="job_role" required placeholder="e.g. Design Verification Engineer" />
                </FormGrid>
              </FormGroup>
              <FormGroup title="Drive details">
                <FormGrid cols={2}>
                  <TextField label="Location" name="location" />
                  <TextField label="Drive date" name="drive_date" type="date" />
                  <SelectField label="Interview mode" name="interview_mode" options={["Online", "Offline", "Hybrid"]} />
                  <TextField label="CTC" name="ctc" placeholder="e.g. 6–8 LPA" />
                  <TextField label="Eligibility" name="eligibility" placeholder="e.g. B.Tech ECE, 2023–25, DV trained" wide="full" />
                  <SelectField label="Visibility" name="status" options={[["open", "Open — visible to students now"], ["upcoming", "Upcoming"]]} wide="full" />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">Create drive</button></FormActions>
            </FormSection>
          </form>

          {selected && (
            <SheetColumns key={selected.id} drives={drives.map((d) => ({ id: d.id, company: d.company, job_role: d.job_role }))}
              selectedId={selected.id} initial={sheetCols.columns} defaults={[...SHEET_COLUMNS]} admin={isAdmin(session)} />
          )}
        </div>
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title={`Placement agreement status (${activeStudents.filter((s) => agreed.has(s.id)).length} / ${activeStudents.length} active students)`} bodyClass="p-3">
          <DataGrid
            fileName="placement-agreements"
            empty="No active students."
            columns={[{ key: "s", label: "Student" }, { key: "p", label: "Placement profile" }, { key: "g", label: "Group" }]}
            rows={activeStudents.map((s) => {
              const ok = agreed.has(s.id) || !placementTerms;
              return {
                key: s.id,
                values: [s.full_name, ok ? "Active (terms accepted)" : "Not active – terms pending", s.placement_group ?? "none"],
                cells: [
                  <Link key="n" href={`/students/${s.id}`} className="font-medium hover:text-brand">{s.full_name}</Link>,
                  ok ? <span key="p" className="text-xs text-emerald-700">Active (terms accepted)</span> : <span key="p" className="text-xs text-red-600">Not active – terms pending</span>,
                  <span key="g" className="text-xs capitalize">{s.placement_group ?? "none"}</span>,
                ],
              };
            })}
          />
        </Card>
        <Card title={`WhatsApp Placement Group – add requests (${groupQueue.length})`}>
          <p className="mb-2 text-xs text-muted">Students who accepted the placement terms and pressed “Join Placement Group”. Add their number to the group (the link is never shown to students), then mark them added.</p>
          <ul className="space-y-2">
            {groupQueue.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-[5px] border border-line px-3 py-2 text-[13px]">
                <span><b className="font-medium text-navy">{s.full_name}</b> · {s.phone ?? "no phone"}</span>
                <form action={setPlacementGroupAction.bind(null, s.id, "added")}><button className="btn-primary py-1 text-xs">Mark added</button></form>
              </li>
            ))}
            {!groupQueue.length && <li className="text-sm text-muted">No pending requests.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
