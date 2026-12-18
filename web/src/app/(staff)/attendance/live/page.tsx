import { incomingReport } from "@/lib/integrations/teamviewer-report";
import type { LabSystem } from "@/lib/types";
import { redirect } from "next/navigation";
import { isSuperAdmin, requireStaff, getServiceStore } from "@/lib/session";
import { istDate, todayISO, istDateTime } from "@/lib/format";
import { buildReport, type ZoomDay } from "@/lib/attendance-report";
import {
  zoom,
  zoomConfig,
  listRegistrants,
} from "@/lib/integrations/zoom-registrants";
import {
  teamviewerDevices,
  zoomMatcher,
} from "@/lib/integrations/attendance-import";
import { lastAttendance } from "@/lib/integrations/attendance-job";
import { seenDevices } from "@/lib/integrations/adms";
import { integrationSettings } from "@/lib/integrations/settings";
import { listFolder } from "@/lib/storage";
import type { AttendanceRecord, AccessRow, Student, Batch } from "@/lib/types";
import { Report } from "./report";

export const metadata = { title: "Live attendance report" };
async function readZoom(date: string) {
  const c = await zoomConfig();
  if (!c) throw Error("No connection");
  const id = c.meetingId;
  const [past, meeting] = await Promise.all([
    zoom(`/past_meetings/${id}/instances`) as Promise<{
      meetings: { uuid: string; start_time: string }[];
    }>,
    zoom(`/meetings/${id}`) as Promise<{ host_email: string; host_id: string }>,
  ]);
  const latest = past.meetings
    .map((x) => istDate(x.start_time))
    .sort()
    .pop();
  const selected = past.meetings.filter((x) => istDate(x.start_time) === date);
  const sessions: ZoomDay["sessions"] = [];
  for (const x of selected) {
    const encoded = encodeURIComponent(x.uuid);
    const uuid =
      x.uuid.startsWith("/") || x.uuid.includes("//")
        ? encodeURIComponent(encoded)
        : encoded;
    const participants: ZoomDay["sessions"][number]["participants"] = [];
    let next = "";
    do {
      const page = await zoom(
        `/report/meetings/${uuid}/participants?page_size=300&next_page_token=${encodeURIComponent(next)}`,
      );
      participants.push(...page.participants);
      next = page.next_page_token || "";
      if (next && participants.length >= 3000) throw Error("Incomplete report");
    } while (next);
    sessions.push({ uuid: x.uuid, start: x.start_time, participants });
  }
  const roster = selected.length
    ? await listRegistrants("approved").catch(() => [])
    : [];
  return {
    latest,
    day: {
      sessions,
      roster,
      host: meeting.host_email?.toLowerCase(),
      hostId: meeting.host_id,
    },
  };
}

export default async function Live({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; source?: string }>;
}) {
  if (!isSuperAdmin(await requireStaff())) redirect("/dashboard");
  const today = todayISO(),
    raw = (await searchParams).date;
  const date =
    raw &&
    /^\d{4}-\d{2}-\d{2}$/.test(raw) &&
    raw <= today &&
    Number.isFinite(Date.parse(raw)) &&
    istDate(raw) === raw
      ? raw
      : today;
  const db = getServiceStore();
  const [
    records,
    students,
    access,
    batches,
    live,
    devices,
    pcs,
    machines,
    settings,
    last,
    lab,
    saved,
    incoming,
  ] = await Promise.all([
    db.select<AttendanceRecord>("attendance_records", {
      eq: { session_date: date },
    }),
    db.select<Student>("students"),
    db.select<AccessRow>("student_access", { eq: { channel: "zoom" } }),
    db.select<Batch>("batches"),
    readZoom(date).catch(() => null),
    teamviewerDevices().catch(() => null),
    listFolder("settings/lab-pcs"),
    seenDevices(),
    integrationSettings(),
    lastAttendance("scheduled"),
    db.select<LabSystem>("lab_systems"),
    db.select<AttendanceRecord>("attendance_records", {
      eq: { source: "teamviewer" },
      order: { column: "session_date", ascending: false },
      limit: 1,
    }),
    incomingReport(date),
  ]);
  const deviceRows = (devices ?? []).map((device, i) => {
    const id = String(device.remotecontrol_id || "").replace(/\D/g, "");
    const system = lab.find(
      (s) => id && String(s.teamviewer_id || "").replace(/\D/g, "") === id,
    );
    const file =
      system &&
      pcs.find(
        (p) =>
          p.name ===
          system.code.toUpperCase().replace(/[^A-Z0-9_-]/g, "_") + ".json",
      );
    return {
      name: device.alias || system?.code || "Device " + (i + 1),
      system: system?.code || "Not linked",
      state: device.online_state || "Unknown",
      last: file ? istDateTime(file.updatedAt) : "No report",
    };
  });
  const report = buildReport(
    records,
    students,
    live?.day ?? null,
    zoomMatcher(students, access),
  );
  const heartbeat = pcs.filter(
    (p) => Date.parse(p.updatedAt) > new Date().getTime() - 25 * 60000,
  ).length;
  const uploaded = machines
    .map((m) => m.last_upload)
    .filter(Boolean)
    .sort()
    .pop();
  const batchNames = new Map(batches.map((b) => [b.id, b.name]));
  const roster = students
    .filter(
      (s) =>
        s.status === "active" &&
        s.batch_id &&
        s.admission_date <= date &&
        (!s.validity_end || s.validity_end >= date),
    )
    .map((s) => ({
      name: s.full_name,
      enrollment: s.enrollment_no,
      id: s.batch_id!,
      batch: batchNames.get(s.batch_id!) || "",
    }))
    .filter((s) => s.batch);
  return (
    <Report
      key={date + ((await searchParams).source || "")}
      tv={{
        items: deviceRows,
        incoming,
        latest: saved[0]?.session_date,
        active: (await searchParams).source === "TeamViewer",
      }}
      date={date}
      today={today}
      {...report}
      roster={roster}
      latest={live?.latest}
      sync={
        last
          ? istDateTime(last.at) + ("error" in last ? " · failed" : "")
          : "No scheduled run"
      }
      checked={istDateTime(new Date().toISOString())}
      messages={{
        Zoom: live
          ? live.day.sessions.length
            ? `${live.day.sessions.length} completed class(es) · host excluded`
            : "No completed class found for this date"
          : "Zoom report unavailable · ERP records only",
        TeamViewer:
          (devices
            ? `${devices.filter((d) => d.online_state === "Online").length}/${devices.length} devices online`
            : "Device API unavailable") + ` · ${heartbeat} recent PC reports`,
        Biometric: uploaded
          ? "Last upload " + istDateTime(uploaded)
          : `No device upload recorded · OnTime ${settings.ontime_on === "yes" ? "on" : "off"}`,
      }}
    />
  );
}
