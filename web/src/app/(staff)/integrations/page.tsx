import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Badge, Card, PageHeader } from "@/components/ui";
import Link from "@/components/link";
import { istDateTime } from "@/lib/format";
import { isSuperAdmin, requireStaff, getServiceStore } from "@/lib/session";
import { getServiceRepo } from "@/lib/server";
import { listFolder } from "@/lib/storage";
import { integrationSettings } from "@/lib/integrations/settings";
import { labPcReports, teamviewerDevices } from "@/lib/integrations/attendance-import";
import { lastAttendance, syncAttendance } from "@/lib/integrations/attendance-job";
import type { AccessRow } from "@/lib/types";
import { readJob } from "@/lib/integrations/job-status";
import { emailConfigured, smsConfigured, whatsappConfigured } from "@/lib/messaging";
import { SyncButton } from "./sync-button";

export const metadata = { title: "Integration Dashboard" };

async function guard() {
  if (!isSuperAdmin(await requireStaff())) redirect("/dashboard");
}

async function runImport() {
  "use server";
  await guard();
  await syncAttendance("manual");
  revalidatePath("/integrations");
  revalidatePath("/attendance");
}

function Result({ data }: { data: Awaited<ReturnType<typeof lastAttendance>> }) {
  if (!data) return <p>No run recorded yet</p>;
  return <>
    <p className="my-2 text-sm font-semibold">{istDateTime(data.at)} IST</p>
    {"error" in data ? <p className="break-words text-red-800">{data.error}</p> :
      <p>{data.meetings} classes · {data.saved} attendance rows saved or updated · {data.unknown} unmatched entries · {data.blocked} blocked</p>}
  </>;
}

export default async function Integrations() {
  await guard();
  const [auto, manual, settings, systems, files, links, devices, approvals, reminders] = await Promise.all([
    lastAttendance("scheduled"), lastAttendance("manual"), integrationSettings(),
    getServiceRepo().labSystems(), listFolder("settings/lab-pcs"),
    getServiceStore().select<AccessRow>("student_access", { eq: { channel: "teamviewer" } }),
    teamviewerDevices().catch(() => null), readJob("approvals"), readJob("reminders"),
  ]);
  const bioLinks = await getServiceStore().select<AccessRow>("student_access", { eq: { channel: "biometric" } });
  const ontime = settings.ontime_last_sync;
  const ontimeOn = settings.ontime_on === "yes";
  const codes = new Set(systems.map(s => s.code));
  const known = new Set(systems.map(s => s.code.toUpperCase().replace(/[^A-Z0-9_-]/g, "_")));
  for (const file of files) {
    const name = file.name.replace(/\.json$/, "");
    if (!known.has(name)) codes.add(name);
  }
  const reports = await labPcReports([...codes]);
  const cutoff = new Date().getTime() - 25 * 60_000;
  const recent = (at: string) => Date.parse(at) >= cutoff;
  const ready = settings.zoom_client_secret && settings.zoom_account_id && settings.zoom_client_id && settings.zoom_meeting_id;
  const live = [...reports.values()].filter(r => recent(r.at) && r.system && r.log_found !== false).length;
  const healthy = auto && !("error" in auto) && recent(auto.at);
  return <>
    <PageHeader title="Integration Dashboard" subtitle="Attendance imports and lab activity · All times in India"
      actions={<><Link className="btn-primary" href="/attendance/live">Live Attendance Report</Link><Link className="btn-ghost bg-white" href="/integrations/ids">All connected IDs</Link><a className="btn-ghost bg-white" href="/integrations">Refresh status</a></>} />
    <div className="space-y-4 text-xs leading-6 text-slate-700">
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Zoom · Automatic attendance" actions={<Badge tone={healthy && ready ? "green" : "amber"}>
          {!ready ? "Setup required" : !auto ? "Awaiting first run" : "error" in auto ? "Failed" : healthy ? "On schedule" : "Overdue"}
        </Badge>}>
          <Result data={auto} />
          <p>Every 10 minutes · Rechecks the last 72 hours for delayed reports.</p>
          <div className="flex flex-wrap gap-4">
            <Link className="underline" href="/attendance">View attendance</Link>
            <Link className="underline" href="/student-desk?tab=zoom&view=import">Review unlinked Zoom participants</Link>
            <Link className="underline" href="/integrations/ids?tab=zoom">All Zoom IDs</Link>
          </div>
          {auto && "unknown" in auto && auto.unknown > 0 && <p className="text-amber-800">
            Unmatched entries are excluded. Verify student enrolment numbers before linking. Shared email addresses need review.
          </p>}
        </Card>
        <Card title="Zoom · Recover missed attendance">
          <Result data={manual} />
          <p>Rechecks the last 7 days. Registrations and approvals stay unchanged.</p>
          <form action={runImport}><SyncButton enabled={Boolean(ready)} /></form>
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Zoom · Student mapping & approvals" actions={<Link href="/student-desk?tab=zoom" className="underline">Registrations</Link>}>
          {!approvals ? "Awaiting first run" : <>
            <p>{istDateTime(approvals.at)} IST · {recent(approvals.at) ? "Last check" : "Overdue"}</p>
            {"error" in approvals ? <p className="text-red-800">{approvals.error}</p> : <>
              <p className="font-semibold">{approvals.linked} matched emails · {approvals.review} for review</p>
              <p>{approvals.approved} approved · {approvals.denied} denied · {approvals.waiting} pending review this run</p>
            </>}
          </>}
          <p>Matches use a unique admission email, verified alternate email or linked Zoom email. Shared addresses require review.</p>
        </Card>
        <Card title="Calendar reminders" actions={<Link href="/calendar" className="underline">Calendar</Link>}>
          {!reminders ? "Awaiting first run" : <>
            <p>{istDateTime(reminders.at)} IST · {recent(reminders.at) ? "Last check" : "Overdue"}</p>
            {"error" in reminders ? <p className="text-red-800">{reminders.error}</p> :
              <p>{reminders.sent} sent · {reminders.failed} failed · {reminders.skipped} expired · {reminders.not_configured} missing setup or recipient</p>}
          </>}
          <div className="flex flex-wrap gap-2">
            {Object.entries({Email: emailConfigured(), WhatsApp: whatsappConfigured(), SMS: smsConfigured()}).map(([name, on]) =>
              <Badge key={name} tone={on ? "green" : "amber"}>{name} · {on ? "Configured" : "Setup required"}</Badge>)}
          </div>
        </Card>
      </div>
      <Card title="Biometric · OnTime Employee Manager" actions={<><Link className="underline" href="/integrations/ids?tab=biometric">All card numbers</Link><Link className="underline" href="/settings">Connection settings</Link></>}>
        <div className="mb-3 flex flex-wrap gap-3">
          <Badge tone={ontimeOn ? "green" : "amber"}>{ontimeOn ? "Importing every 10 minutes" : "Import switched off"}</Badge>
          <Badge tone={settings.ontime_url ? "green" : "amber"}>{settings.ontime_url ? "API address saved" : "API address not entered"}</Badge>
          <span>{bioLinks.filter(a => a.external_ref?.trim()).length} students with a biometric card number</span>
        </div>
        {!ontime ? <p>No import has run yet.</p> : <>
          <p className="my-2 text-sm font-semibold">{istDateTime(ontime.at)} IST · {ontime.by}</p>
          {ontime.ok
            ? <p>{ontime.rows ?? 0} punches read · {ontime.saved ?? 0} attendance rows saved or updated · {ontime.unknown?.length ?? 0} card numbers not linked to a student</p>
            : <p className="break-words text-red-800">{ontime.error}</p>}
        </>}
        <p className="mt-2 text-[#9a3412]">
          {!settings.ontime_url ? "Paste the attendance API address OnTime issued for MasterVLSI in Settings, then press Test OnTime and switch the import on."
            : !ontimeOn ? "The address is saved. Press Test OnTime in Settings, then tick Import every 10 minutes."
            : "Each OnTime card number must be the student's biometric ID, or the digits of the enrolment number."}
        </p>
      </Card>
      <Card title="TeamViewer · Lab tracking" actions={<><a className="underline" href="/attendance/live?source=TeamViewer">Devices &amp; sessions</a><Link className="underline" href="/integrations/ids?tab=teamviewer">All TeamViewer IDs</Link><Link className="underline" href="/lab">Link student IDs</Link></>}>
        <div className="mb-3 flex flex-wrap gap-3">
          <Badge tone={devices ? "green" : "amber"}>{devices ? `API connected · ${devices.length} devices` : "Check API token"}</Badge>
          <Badge tone={live && live === systems.length ? "green" : "amber"}>{live} of {systems.length} PCs reporting</Badge>
          <span>{links.filter(a => a.external_ref?.trim()).length} students with TeamViewer IDs</span>
        </div>
        <p>{settings.lab_pc_key ? "Lab key ready." : "Create a lab PC key in Settings."} Run the setup line from Settings on each Windows lab PC as Administrator. Reports arrive every 10 minutes. Link student IDs in Lab Management.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="table whitespace-nowrap">
            <thead><tr>{["Lab PC", "Device", "Log status", "Last report", "Sessions", "Saved", "Unlinked IDs", "Blocked"].map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{[...codes].map(code => {
              const sys = systems.find(s => s.code === code);
              const device = devices?.find(d => sys?.teamviewer_id && d.remotecontrol_id?.replace(/\D/g, "") === sys.teamviewer_id.replace(/\D/g, ""));
              const r = reports.get(code);
              return <tr key={code}>
                <td>{code}</td><td>{device?.online_state ?? "—"}</td>
                <td>{!sys ? "Unregistered PC" : !r ? "No report" : !recent(r.at) ? "Overdue" : r.log_found === false ? "Log missing" : "Reporting"}</td>
                <td>{r ? istDateTime(r.at) : "—"}</td>
                <td>{r?.sessions ?? "—"}</td><td>{r?.saved ?? "—"}</td><td>{r?.unknown.length ?? "—"}</td><td>{r?.blocked ?? "—"}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </Card>
      <Link href="/settings" className="btn-ghost">Connection settings &amp; PC setup</Link>
    </div>
  </>;
}
