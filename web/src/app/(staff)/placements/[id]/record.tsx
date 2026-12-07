import Link from "@/components/link";
import { notFound } from "next/navigation";
import { DataGrid } from "@/components/data-grid";
import { RecordHeader } from "@/components/form-sections";
import { RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Badge, PageHeader, StatusBadge } from "@/components/ui";
import { fmtDate, istDateTime } from "@/lib/format";
import { driveColumns } from "@/lib/drive-columns";
import { getRepo } from "@/lib/server";
import { getStore, requireStaff } from "@/lib/session";
import type { DriveResponse, HrContact, StudentListItem } from "@/lib/types";
import { CONFIRMATIONS, confirmationTone } from "@/lib/types-hr";
import { recordResponseAction, setDriveStatusAction, setStageAction } from "../../actions";
import { Block, FieldTable, Panel, Register, Tiles, Timeline } from "../../enrich/record-kit";
import { SyncButton } from "../sync-button";

export const DRIVE_RECORD_TABS = [
  { id: "overview", label: "Overview" },
  { id: "details", label: "Drive Details" },
  { id: "responses", label: "Eligible Students & Responses" },
  { id: "pipeline", label: "Interview Pipeline" },
  { id: "offers", label: "Selected & Offers" },
  { id: "sheet", label: "Sheet & Sync" },
  { id: "history", label: "History" },
];

const STAGES = ["Applied", "Shortlisted", "Interview", "No-show", "Offered", "Rejected", "Joined"];
const stageTone = (s?: string | null) =>
  (s === "Offered" || s === "Joined" ? "green" : s === "Rejected" || s === "No-show" ? "red" : s === "Interview" || s === "Shortlisted" ? "blue" : "slate") as "green" | "red" | "blue" | "slate";

/** One placement drive, laid out like the ERP 360 record pages. Uses the same forms as /placements?drive=…. */
export async function DriveRecord({ id, initial }: { id: string; initial?: string }) {
  await requireStaff();
  const repo = await getRepo();
  const db = await getStore();
  const [drives, rs, students, hrs, { columns: sheetColumns }] = await Promise.all([repo.drives(), repo.responses(id), repo.students(), db.select<HrContact>("hr_contacts").catch(() => [] as HrContact[]), driveColumns(id)]);
  const d = drives.find((x) => x.id === id);
  if (!d) notFound();
  const byId = new Map(students.map((s) => [s.id, s]));
  const eligible = students.filter((s) => s.status === "active" && s.placement_consent);
  const roster = [...new Map([...eligible, ...rs.map((r) => byId.get(r.student_id)).filter((x): x is StudentListItem => Boolean(x))].map((x) => [x.id, x])).values()]
    .map((s) => ({ s, r: rs.find((r) => r.student_id === s.id) }))
    .sort((a, b) => Number(b.r?.response === "yes") - Number(a.r?.response === "yes") || a.s.full_name.localeCompare(b.s.full_name));
  const yes = rs.filter((r) => r.response === "yes");
  const no = rs.filter((r) => r.response === "no");
  const unanswered = roster.filter((x) => !x.r || x.r.response === "pending");
  const offers = yes.filter((r) => r.stage === "Offered" || r.stage === "Joined");
  const notSynced = yes.filter((r) => !r.synced_to_sheet);
  const hr = hrs.find((h) => h.id === d.hr_id);
  const stageCount = (s: string) => yes.filter((r) => (r.stage ?? "Applied") === s).length;
  const name = (r: DriveResponse) => byId.get(r.student_id)?.full_name ?? r.student_id;
  const studentLink = (sid: string) => {
    const s = byId.get(sid);
    return <Link href={`/students/${sid}`} className="font-medium text-navy hover:text-brand">{s?.full_name ?? sid}</Link>;
  };
  const closed = d.status === "closed";
  const confirmation = CONFIRMATIONS.find(([k]) => k === d.confirmation)?.[1] ?? "Pending";

  const answerForm = (sid: string, r?: DriveResponse) =>
    closed ? (
      r ? <StatusBadge status={r.response} /> : <span className="text-xs text-muted">No answer</span>
    ) : (
      <form action={recordResponseAction.bind(null, d.id)} className="flex gap-1">
        <input type="hidden" name="student_id" value={sid} />
        <button name="response" value="yes" aria-pressed={r?.response === "yes"} className={`btn py-1 text-xs ${r?.response === "yes" ? "bg-emerald-600 text-white" : "border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50"}`}>Yes</button>
        <button name="response" value="no" aria-pressed={r?.response === "no"} className={`btn py-1 text-xs ${r?.response === "no" ? "bg-red-600 text-white" : "border border-red-200 bg-white text-red-700 hover:bg-red-50"}`}>No</button>
      </form>
    );
  const stageForm = (sid: string, r: DriveResponse) => (
    <form action={async (f: FormData) => { "use server"; await setStageAction(d.id, sid, String(f.get("stage"))); }} className="flex gap-1">
      <select name="stage" defaultValue={r.stage ?? "Applied"} aria-label="Stage" className="input w-auto py-1 text-xs">
        {STAGES.map((x) => <option key={x}>{x}</option>)}
      </select>
      <button className="btn-ghost py-1 text-xs">Save</button>
    </form>
  );
  const syncBadge = (r?: DriveResponse) => (r?.response !== "yes" ? "—" : r.synced_to_sheet ? <Badge tone="green">Synced {fmtDate(r.synced_at)}</Badge> : <Badge tone="amber">Not synced</Badge>);

  const history = [
    ...(d.created_at ? [{ at: d.created_at, when: istDateTime(d.created_at), text: <>Drive created — <b>{d.company}</b>, {d.job_role}</> }] : []),
    ...rs.filter((r) => r.updated_at).map((r) => ({
      at: r.updated_at!,
      when: istDateTime(r.updated_at),
      text: <>{studentLink(r.student_id)} answered <StatusBadge status={r.response} />{r.response === "yes" && r.stage ? <> · stage <Badge tone={stageTone(r.stage)}>{r.stage}</Badge></> : null}</>,
    })),
    ...rs.filter((r) => r.synced_at).map((r) => ({ at: r.synced_at!, when: istDateTime(r.synced_at), text: <>{name(r)} synced to the Google Sheet</> })),
  ];

  return (
    <RecordTabs tabs={DRIVE_RECORD_TABS} initial={initial}>
      <PageHeader
        title="Placement Management 360°"
        subtitle={`${d.company} · ${d.job_role}${d.drive_date ? ` · ${fmtDate(d.drive_date)}` : ""}`}
        actions={<><Link href="/placements" className="btn-ghost">All drives</Link><Link href={`/placements?drive=${d.id}`} className="btn-ghost">Drive list view</Link></>}
        tabs={<RecordTabStrip label="Drive sections" />}
      />
      <RecordHeader name={d.company} code={d.job_role} status={<StatusBadge status={d.status} />}>
        <Badge tone={confirmationTone(d.confirmation)}>{confirmation}</Badge>
        <span className="text-[12px] text-[#475569]">{yes.length} interested · {offers.length} offers</span>
        {(["upcoming", "open", "closed"] as const).filter((s) => s !== d.status).map((s) => (
          <form key={s} action={setDriveStatusAction.bind(null, d.id, s)}>
            <button className="rounded-[6px] border border-[#dce4ed] bg-[#eef5fc] px-2 py-0.5 text-xs text-[#20354b] capitalize hover:bg-[#e1ebf5]">Mark {s}</button>
          </form>
        ))}
        <a href={`/api/export/drive?drive=${d.id}`} className="btn-ghost py-1 text-xs">Download sheet</a>
      </RecordHeader>

      {/* ------------------------------------------------------------ Overview */}
      <TabPanel id="overview" className="space-y-3">
        <Tiles items={[
          ["Eligible students", roster.length],
          ["Interested (yes)", yes.length, "green"],
          ["Not interested", no.length, "red"],
          ["No answer yet", unanswered.length, "amber"],
          ["In interviews", stageCount("Shortlisted") + stageCount("Interview"), "blue"],
          ["Offers / joined", offers.length, "green"],
        ]} />
        <Block title="Drive details" to="details">
          <FieldTable rows={[
            ["Company", d.company], ["Job role", d.job_role],
            ["Drive date", d.drive_date ? fmtDate(d.drive_date) : null], ["Interview mode", d.interview_mode],
            ["Location", d.location], ["CTC", d.ctc],
            ["Eligibility", d.eligibility], ["Visibility", <StatusBadge key="s" status={d.status} />],
          ]} />
        </Block>
        <Block title="Interested students" to="responses">
          <Register head={["Student", "Course", "Stage", "Google Sheet"]} rows={yes.slice(0, 8).map((r) => [studentLink(r.student_id), byId.get(r.student_id)?.course_name, <Badge key="s" tone={stageTone(r.stage)}>{r.stage ?? "Applied"}</Badge>, syncBadge(r)])} empty="No one has said yes yet." />
        </Block>
        <Block title="Interview pipeline" to="pipeline">
          <div className="flex flex-wrap gap-1.5">{STAGES.map((s) => <Badge key={s} tone={stageTone(s)}>{s}: {stageCount(s)}</Badge>)}</div>
        </Block>
        <Block title="Sheet & sync" to="sheet">
          <p className="text-[13px]">{yes.length - notSynced.length} of {yes.length} interested students synced to the Google Sheet{notSynced.length ? <> · <b className="text-amber-700">{notSynced.length} waiting</b></> : null}.</p>
        </Block>
      </TabPanel>

      {/* ------------------------------------------------------------ Drive details */}
      <TabPanel id="details" className="space-y-3">
        <Panel title="Drive details" actions={<Link href={`/hr-contacts?tab=drives&drive=${d.id}`} className="btn-ghost py-1 text-xs">Edit HR-side configuration</Link>}>
          <FieldTable rows={[
            ["Company", d.company], ["Job role", d.job_role],
            ["Location", d.location], ["Drive date", d.drive_date ? fmtDate(d.drive_date) : null],
            ["Interview mode", d.interview_mode], ["CTC", d.ctc],
            ["Eligibility", d.eligibility], ["Visibility to students", <StatusBadge key="s" status={d.status} />],
            ["Company confirmation", <Badge key="c" tone={confirmationTone(d.confirmation)}>{confirmation}</Badge>], ["Current HR", hr ? <Link key="h" href={`/hr-contacts/${hr.id}`} className="text-navy hover:text-brand">{hr.full_name}</Link> : null],
            ["Coordinator", d.coordinator], ["Vacancies", d.vacancies ?? null],
            ["Qualification", d.qualification], ["Branches", d.branches],
            ["Pass-out", d.passout], ["Experience", d.experience],
            ["Interest closes", d.interest_close_at ? istDateTime(d.interest_close_at) : null], ["Excel due", d.excel_due_at ? istDateTime(d.excel_due_at) : null],
            ["Sending mode", d.sending_mode === "automatic" ? "Automatic" : d.sending_mode ? "After approval" : null], ["JD", d.jd_url ? <a key="j" href={d.jd_url} target="_blank" rel="noreferrer" className="text-brand underline">Open JD</a> : null],
            ["Created", d.created_at ? istDateTime(d.created_at) : null], ["Drive ID", <span key="i" className="font-mono text-[11px]">{d.id}</span>],
          ]} />
          <p className="mt-2 text-[12px] text-muted">Change who sees the drive with the Mark buttons at the top. Company, HR, deadlines and sheet format are set in HR Contacts › Drives & Reminders.</p>
        </Panel>
      </TabPanel>

      {/* ------------------------------------------------------------ Eligible students & responses */}
      <TabPanel id="responses" className="space-y-3">
        <Panel title={`Eligible students & responses (${roster.length})`} actions={<span className="text-[12px] text-muted">{[d.eligibility, `${unanswered.length} haven't responded`].filter(Boolean).join(" · ")}</span>}>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[40rem] text-[13px]">
              <thead><tr><th>Student</th><th>Enrollment · course</th><th>Interested?</th><th>Answered</th></tr></thead>
              <tbody>
                {roster.map(({ s, r }) => (
                  <tr key={s.id}>
                    <td className="px-2 py-1.5">{studentLink(s.id)}</td>
                    <td className="px-2 py-1.5 text-[12px] text-muted">{s.enrollment_no} · {s.course_name}</td>
                    <td className="px-2 py-1.5">{answerForm(s.id, r)}</td>
                    <td className="px-2 py-1.5 text-[12px]">{r?.updated_at ? istDateTime(r.updated_at) : "—"}</td>
                  </tr>
                ))}
                {!roster.length && <tr><td colSpan={4} className="px-2 py-2 text-muted">No active students with placement consent yet</td></tr>}
              </tbody>
            </table>
          </div>
        </Panel>
      </TabPanel>

      {/* ------------------------------------------------------------ Interview pipeline */}
      <TabPanel id="pipeline" className="space-y-3">
        <div className="flex flex-wrap gap-1.5">{STAGES.map((s) => <Badge key={s} tone={stageTone(s)}>{s}: {stageCount(s)}</Badge>)}</div>
        <Panel title={`Interview pipeline (${yes.length})`}>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[36rem] text-[13px]">
              <thead><tr><th>Student</th><th>Course</th><th>Current stage</th><th>Move to stage</th></tr></thead>
              <tbody>
                {yes.map((r) => (
                  <tr key={r.student_id}>
                    <td className="px-2 py-1.5">{studentLink(r.student_id)}</td>
                    <td className="px-2 py-1.5 text-[12px]">{byId.get(r.student_id)?.course_name ?? "—"}</td>
                    <td className="px-2 py-1.5"><Badge tone={stageTone(r.stage)}>{r.stage ?? "Applied"}</Badge></td>
                    <td className="px-2 py-1.5">{stageForm(r.student_id, r)}</td>
                  </tr>
                ))}
                {!yes.length && <tr><td colSpan={4} className="px-2 py-2 text-muted">Stages open once a student says yes. <TabLink to="responses" className="text-brand underline">Record answers</TabLink></td></tr>}
              </tbody>
            </table>
          </div>
        </Panel>
      </TabPanel>

      {/* ------------------------------------------------------------ Selected & offers */}
      <TabPanel id="offers" className="space-y-3">
        <Panel title={`Selected & offers (${offers.length})`}>
          <DataGrid
            fileName={`drive-${d.company}-offers`}
            empty="No offers yet. Move a student to Offered or Joined in the Interview Pipeline."
            columns={[{ key: "s", label: "Student" }, { key: "e", label: "Enrollment no." }, { key: "c", label: "Course" }, { key: "p", label: "Phone" }, { key: "st", label: "Stage" }, { key: "ctc", label: "CTC" }]}
            rows={offers.map((r) => {
              const s = byId.get(r.student_id);
              return { key: r.student_id, values: [s?.full_name, s?.enrollment_no, s?.course_name, s?.phone, r.stage, d.ctc], cells: [studentLink(r.student_id), s?.enrollment_no, s?.course_name, s?.phone, <Badge key="s" tone={stageTone(r.stage)}>{r.stage}</Badge>, d.ctc ?? "—"] };
            })}
          />
        </Panel>
        <Panel title={`Not selected / no-show (${yes.filter((r) => r.stage === "Rejected" || r.stage === "No-show").length})`}>
          <Register head={["Student", "Course", "Stage"]} rows={yes.filter((r) => r.stage === "Rejected" || r.stage === "No-show").map((r) => [studentLink(r.student_id), byId.get(r.student_id)?.course_name, <Badge key="s" tone="red">{r.stage}</Badge>])} empty="Nobody rejected or absent." />
        </Panel>
      </TabPanel>

      {/* ------------------------------------------------------------ Sheet & sync */}
      <TabPanel id="sheet" className="space-y-3">
        <Panel
          title="Google Sheet"
          actions={<div className="flex flex-wrap items-center gap-2"><a href={`/api/export/drive?drive=${d.id}`} className="btn-ghost py-1.5 text-xs">Download sheet (Excel)</a><SyncButton driveId={d.id} pending={notSynced.length} /></div>}
        >
          <p className="mb-2 text-[12px] text-muted">Each drive gets its own tab. Every “Yes” is appended with these columns:</p>
          <div className="flex flex-wrap gap-1">{sheetColumns.map((c) => <Badge key={c}>{c}</Badge>)}</div>
          <p className="mt-2 text-[11px] text-muted">Change the columns for this drive in <a href={`/placements?drive=${d.id}#sheet-columns`} className="underline">Placement Management → Google Sheet columns</a>.</p>
        </Panel>
        <Panel title={`Sync status (${yes.length - notSynced.length} / ${yes.length} synced)`}>
          <DataGrid
            fileName={`drive-${d.company}-sync`}
            empty="No interested students to sync yet."
            columns={[{ key: "s", label: "Student" }, { key: "e", label: "Enrollment no." }, { key: "st", label: "Stage" }, { key: "g", label: "Google Sheet" }]}
            rows={yes.map((r) => ({ key: r.student_id, values: [name(r), byId.get(r.student_id)?.enrollment_no, r.stage ?? "Applied", r.synced_to_sheet ? `Synced ${fmtDate(r.synced_at)}` : "Not synced"], cells: [studentLink(r.student_id), byId.get(r.student_id)?.enrollment_no, r.stage ?? "Applied", syncBadge(r)] }))}
          />
        </Panel>
      </TabPanel>

      {/* ------------------------------------------------------------ History */}
      <TabPanel id="history" className="space-y-3">
        <Panel title="History">
          <Timeline items={history} empty="Nothing recorded for this drive yet." />
        </Panel>
      </TabPanel>
    </RecordTabs>
  );
}
