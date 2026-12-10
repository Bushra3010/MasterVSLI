import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card } from "@/components/ui";
import { istDateTime } from "@/lib/format";
import { listRegistrants, unlinkedZoomPeople, loadMatchData, registrationMeetingId, verdictFor, zoomRegistrationAvailable, zoomRegistrationConfigured, type RegistrantStatus } from "@/lib/integrations/zoom-registrants";
import type { Store } from "@/lib/store/types";
import { getRepo } from "@/lib/server";
import { todayISO } from "@/lib/format";
import { decideZoomAction, importZoomStudentsAction, syncZoomAction } from "./zoom-actions";

const VIEWS: [RegistrantStatus, string][] = [["pending", "Pending Approval"], ["approved", "Approved"], ["denied", "Denied"]];

/**
 * Zoom class-meeting registrants, decided against the admission list: the registration email must match the student's
 * admission-form email (or their Zoom email); active students are approved, on hold / validity completed are denied.
 */
export async function ZoomApprovals({ db, sp }: { db: Store; sp: Record<string, string | string[] | undefined> }) {
  if (!(await zoomRegistrationAvailable())) return <ZoomSetup />;
  if (sp.view === "import") return <ZoomImport db={db} />;
  const view = (VIEWS.find(([k]) => k === sp.view)?.[0] ?? "pending") as RegistrantStatus;
  const connected = await zoomRegistrationConfigured();
  const meetingId = await registrationMeetingId();
  const d = await loadMatchData(db);
  let lists: Record<RegistrantStatus, Awaited<ReturnType<typeof listRegistrants>>>;
  try {
    const [pending, approved, denied] = await Promise.all(VIEWS.map(([k]) => listRegistrants(k, d.students)));
    lists = { pending, approved, denied };
  } catch (e) {
    return <Card title="Zoom approvals" bodyClass="p-4 text-sm text-red-700">Could not read the Zoom registrants: {e instanceof Error ? e.message : "unknown error"}</Card>;
  }
  const rows = lists[view];
  return (
    <Card
      title={`Registrants for the class meeting${connected ? ` · ${meetingId}` : " · demo list (Zoom not connected)"}`}
      actions={<form action={syncZoomAction}><button className="btn-primary py-1 text-xs">Sync with Zoom now</button></form>}
      bodyClass="p-3"
    >
      <p className="mb-2 text-[12px] text-[#475569]">
        A registrant is approved only when the email they registered with matches the email in the admission form (or the student&apos;s Zoom email under Access)
        and the student is active. Students put on hold or whose validity is complete are moved to Denied automatically. Emails not found in admissions wait here for you.
      </p>
      <div className="mb-2 flex flex-wrap gap-1">
        {VIEWS.map(([k, l]) => (
          <Link key={k} href={`/student-desk?tab=zoom&view=${k}`} className={`rounded-[6px] border px-3 py-1 text-[12px] ${k === view ? "border-[#c65d25] bg-[#c65d25] text-white" : "border-[#cdd8e4] bg-white text-[#23354b]"}`}>
            {l} ({lists[k].length})
          </Link>
        ))}
        <Link href="/student-desk?tab=zoom&view=import" className="rounded-[6px] border border-[#cdd8e4] bg-white px-3 py-1 text-[12px] font-medium text-[#c65d25]">+ Add Zoom students to admissions</Link>
      </div>
      <DataGrid
        fileName={`zoom-${view}`}
        minWidth="min-w-[64rem]"
        empty="No registrants here."
        columns={[
          { key: "n", label: "Registrant" }, { key: "e", label: "Email address" }, { key: "d", label: "Registration date" },
          { key: "s", label: "Student in admissions" }, { key: "f", label: "Email in admission form" }, { key: "m", label: "Match" }, { key: "a", label: "Action" },
        ]}
        rows={rows.map((r) => {
          const v = verdictFor(r.email, d);
          const same = Boolean(v.student?.email && v.student.email.trim().toLowerCase() === r.email.trim().toLowerCase());
          const name = [r.first_name, r.last_name].filter(Boolean).join(" ");
          return {
            key: r.id,
            values: [name, r.email, r.create_time ?? "", v.student?.full_name ?? "", v.student?.email ?? "", v.reason, ""],
            cells: [
              name || "—",
              <span key="e" className="text-xs">{r.email}</span>,
              <span key="d" className="whitespace-nowrap text-xs">{r.create_time ? istDateTime(r.create_time) : "—"}</span>,
              v.student ? <span key="s"><Link href={`/students/${v.student.id}`} className="font-medium text-navy hover:underline">{v.student.full_name}</Link> <Badge tone={v.student.status === "active" ? "green" : "red"}>{v.student.status.replace("_", " ")}</Badge></span> : <span key="s" className="text-muted">Not in admissions</span>,
              <span key="f" className="text-xs">{v.student?.email ?? "—"}{v.student && <div className={same ? "text-emerald-700" : "text-amber-700"}>{same ? "✓ same as Zoom" : "≠ Zoom email"}</div>}</span>,
              <Badge key="m" tone={v.action === "approve" ? "green" : v.action === "deny" ? "red" : "amber"}>{v.reason}</Badge>,
              <span key="a" className="flex gap-1.5">
                {view !== "approved" && <form action={decideZoomAction.bind(null, r.id, r.email, "approve", view)}><button className="rounded-[5px] border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-800">Approve</button></form>}
                {view !== "denied" && <form action={decideZoomAction.bind(null, r.id, r.email, "deny", view)}><button className="rounded-[5px] border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] text-red-700">Deny</button></form>}
              </span>,
            ],
          };
        })}
      />
    </Card>
  );
}

/**
 * Real students who are on Zoom but were never entered in admissions: tick them (or link each to an existing student by
 * enrolment no.) and they are admitted in one go with their Zoom email, so approvals and attendance start working.
 */
async function ZoomImport({ db }: { db: Store }) {
  const repo = await getRepo();
  let people: Awaited<ReturnType<typeof unlinkedZoomPeople>>;
  try {
    people = await unlinkedZoomPeople(db);
  } catch (e) {
    return <Card title="Add Zoom students to admissions" bodyClass="p-4 text-sm text-red-700">Could not read Zoom: {e instanceof Error ? e.message : "unknown error"}</Card>;
  }
  const [courses, batches, students] = await Promise.all([repo.courses(), repo.batches(), db.select<{ enrollment_no: string; full_name: string }>("students")]);
  return (
    <Card
      title={`Add Zoom students to admissions · ${people.length} not in admissions`}
      actions={<Link href="/student-desk?tab=zoom" className="btn-ghost py-1 text-xs">← Back to registrants</Link>}
      bodyClass="p-3"
    >
      <p className="mb-3 text-[12px] text-[#475569]">
        Everyone registered for the class meeting or seen in its last 15 classes whose email is not linked to a student. Tick the real students to admit them
        with their Zoom email, or type an existing student&apos;s enrolment no. to link the email to that student instead. Then their Zoom registration is
        approved and the last 14 days of class attendance is recorded. Fees, phone and other details are added later on each profile.
      </p>
      {people.length === 0 ? <p className="text-sm text-emerald-700">Everyone on Zoom is linked to a student.</p> : (
        <form action={importZoomStudentsAction} data-free="">
          <div className="mb-3 grid gap-2 rounded-[8px] border border-[#e2e8f0] bg-slate-50 p-3 sm:grid-cols-4">
            <label className="text-xs">Course for new admissions *
              <select name="course_id" required className="input mt-1" defaultValue="">
                <option value="" disabled>Select course…</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="text-xs">Batch
              <select name="batch_id" className="input mt-1" defaultValue="">
                <option value="">— No batch —</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label className="text-xs">Training mode
              <select name="training_mode" className="input mt-1" defaultValue="online">
                <option value="online">Online</option><option value="hybrid">Hybrid</option><option value="offline">Offline</option>
              </select>
            </label>
            <label className="text-xs">Admission date *
              <input type="date" name="admission_date" required defaultValue={todayISO()} className="input mt-1" />
            </label>
          </div>
          <datalist id="zoom-link-students">
            {students.map((s) => <option key={s.enrollment_no} value={s.enrollment_no}>{s.full_name}</option>)}
          </datalist>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-[12px]">
              <thead><tr className="border-b text-left text-[#475569]">
                <th className="p-1.5">Add</th><th className="p-1.5">Name (editable)</th><th className="p-1.5">Zoom email</th><th className="p-1.5">Registration</th>
                <th className="p-1.5 text-right">Classes (last 15)</th><th className="p-1.5">Last attended</th><th className="p-1.5">Or link to existing student</th>
              </tr></thead>
              <tbody>
                {people.map((p, i) => (
                  <tr key={p.email} className="border-b border-[#eef2f6]">
                    <td className="p-1.5"><input type="checkbox" name="pick" value={i} defaultChecked={p.classes > 0 || p.registration === "approved"} /></td>
                    <td className="p-1.5"><input name={`name_${i}`} defaultValue={p.name} className="input py-0.5 text-[12px]" /><input type="hidden" name={`email_${i}`} value={p.email} /></td>
                    <td className="p-1.5">{p.email}</td>
                    <td className="p-1.5">{p.registration ? <Badge tone={p.registration === "approved" ? "green" : p.registration === "denied" ? "red" : "amber"}>{p.registration}</Badge> : <span className="text-muted">not registered</span>}</td>
                    <td className="p-1.5 text-right">{p.classes}</td>
                    <td className="p-1.5 whitespace-nowrap">{p.lastSeen ? istDateTime(p.lastSeen) : "—"}</td>
                    <td className="p-1.5"><input name={`link_${i}`} list="zoom-link-students" placeholder="e.g. MVL2026004" className="input py-0.5 text-[12px]" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <input type="hidden" name="count" value={people.length} />
          <div className="mt-3 flex items-center gap-3">
            <button className="btn-primary">Add ticked students &amp; link emails</button>
            <span className="text-[11px] text-muted">Pre-ticked: everyone who attended a class or whose registration is approved. Untick anyone who is not a student.</span>
          </div>
        </form>
      )}
    </Card>
  );
}

function ZoomSetup() {
  return (
    <Card title="Zoom approvals — connect Zoom" bodyClass="p-4 text-[13px] space-y-2">
      <p>Zoom is not connected yet. An admin connects it once in <Link href="/settings#connections" className="font-medium text-brand underline">Settings → Attendance &amp; Zoom connections</Link>: create a Zoom <b>Server-to-Server OAuth</b> app in the account that hosts <b>MASTERVLSI_REGULAR_CLASS_MEETING</b>, paste its Account ID, Client ID and Client Secret, and press <b>Test Zoom</b>.</p>
      <p className="text-muted">Once connected, every 10 minutes: registrants whose email matches an active admitted student are approved, students on hold or with validity complete are denied, and unknown emails wait here for you.</p>
    </Card>
  );
}
