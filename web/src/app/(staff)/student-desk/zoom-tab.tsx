import Link from "next/link";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card } from "@/components/ui";
import { istDateTime } from "@/lib/format";
import { listRegistrants, loadMatchData, registrationMeetingId, verdictFor, zoomRegistrationAvailable, zoomRegistrationConfigured, type RegistrantStatus } from "@/lib/integrations/zoom-registrants";
import type { Store } from "@/lib/store/types";
import { decideZoomAction, syncZoomAction } from "./zoom-actions";

const VIEWS: [RegistrantStatus, string][] = [["pending", "Pending Approval"], ["approved", "Approved"], ["denied", "Denied"]];

/**
 * Zoom class-meeting registrants, decided against the admission list: the registration email must match the student's
 * admission-form email (or their Zoom email); active students are approved, on hold / validity completed are denied.
 */
export async function ZoomApprovals({ db, sp }: { db: Store; sp: Record<string, string | string[] | undefined> }) {
  const view = (VIEWS.find(([k]) => k === sp.view)?.[0] ?? "pending") as RegistrantStatus;
  if (!zoomRegistrationAvailable()) return <ZoomSetup />;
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
      title={`Registrants for the class meeting${zoomRegistrationConfigured() ? ` · ${registrationMeetingId()}` : " · demo list (Zoom not connected)"}`}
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

function ZoomSetup() {
  return (
    <Card title="Zoom approvals — connect Zoom" bodyClass="p-4 text-[13px] space-y-2">
      <p>To approve and deny class-meeting registrants from here, the ERP needs a Zoom <b>Server-to-Server OAuth</b> app (Zoom App Marketplace → Develop → Build app):</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>Create the app in the Zoom account that hosts <b>MASTERVLSI_REGULAR_CLASS_MEETING</b> and add the scopes to <b>view meeting registrants</b> and <b>update registrant status</b>.</li>
        <li>Add these four secrets to the ERP on Cloudflare: <code>ZOOM_ACCOUNT_ID</code>, <code>ZOOM_CLIENT_ID</code>, <code>ZOOM_CLIENT_SECRET</code>, and <code>ZOOM_REGISTRATION_MEETING_ID</code> (the meeting ID, e.g. 82236222190).</li>
        <li>In the same Zoom app (or the existing attendance app), subscribe to the event <b>meeting.registration_created</b> with the endpoint <code>/api/webhooks/zoom</code>, so new registrations are approved the moment they arrive.</li>
      </ol>
      <p className="text-muted">Until then nothing is sent to Zoom. Once connected: active admitted students are approved, students on hold or with validity complete are denied (also checked daily), and unknown emails wait here.</p>
    </Card>
  );
}
