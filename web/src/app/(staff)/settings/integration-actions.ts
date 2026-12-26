"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { importZoomAttendance, labPcReports, teamviewerDevices, teamviewerPing } from "@/lib/integrations/attendance-import";
import { newLabPcKey, newPunchToken, saveIntegrationSettings } from "@/lib/integrations/settings";
import { syncRegistrants, zoomConfig } from "@/lib/integrations/zoom-registrants";
import { lookupMeetingTopic, recordZoomSync, runZoomCheck } from "@/lib/integrations/zoom-check";
import { getServiceRepo } from "@/lib/server";
import { getServiceStore, isAdmin, requireStaff } from "@/lib/session";

const back = (key: "saved" | "error", msg: string): never => redirect(`/settings?${key}=${encodeURIComponent(msg)}#connections`);
const why = (e: unknown) => (e instanceof Error ? e.message : "unknown error");

async function admin() {
  const s = await requireStaff();
  if (!isAdmin(s)) back("error", "Only admins can change the Zoom, TeamViewer and biometric connections.");
  return s;
}

/** Saves the connection details (blank secret boxes keep the saved secret). */
export async function saveIntegrationsAction(form: FormData) {
  const s = await admin();
  const g = (k: string) => String(form.get(k) ?? "").trim();
  try {
    await saveIntegrationSettings(
      {
        zoom_account_id: g("zoom_account_id"), zoom_client_id: g("zoom_client_id"), zoom_client_secret: g("zoom_client_secret"),
        zoom_meeting_id: g("zoom_meeting_id").replace(/\D/g, ""), teamviewer_token: g("teamviewer_token"),
        biometric_devices: g("biometric_devices").toUpperCase(),
        zoom_webhook_secret: g("zoom_webhook_secret"),
        ontime_url: g("ontime_url"), ontime_key: g("ontime_key"), ontime_on: form.get("ontime_on") ? "yes" : "no",
        zoom_attendance_meetings: g("zoom_attendance_meetings").split(",").map((x) => x.trim()).filter(Boolean).join(", "),
      },
      s.name ?? s.email ?? "admin",
    );
  } catch (e) {
    back("error", `Could not save: ${why(e)}`);
  }
  revalidatePath("/settings");
  // Confirm the class meeting by its name in Zoom, so a wrong meeting ID is noticed straight away.
  const c = await zoomConfig();
  const topic = c ? await lookupMeetingTopic() : null;
  back("saved", c
    ? topic ? `Connections saved. Zoom meeting ${c.meetingId} is “${topic}” — press Test Zoom to check everything.` : `Connections saved. Press Test Zoom to check the connection and the meeting.`
    : "Connections saved. Use “Test” to check each one.");
}

/** Checks every part of the Zoom connection; the results stay on the Settings page. */
export async function testZoomAction() {
  await admin();
  const checks = await runZoomCheck();
  revalidatePath("/settings");
  const fails = checks.filter((c) => c.status === "fail").length;
  back(fails ? "error" : "saved", fails ? `Zoom test: ${fails} problem${fails > 1 ? "s" : ""} to fix — see the results below.` : "Zoom test passed — see the results below.");
}

/** Reads OnTime for the last 7 days and saves the attendance. */
export async function ontimeNowAction() {
  const s = await admin();
  let msg = "";
  try {
    const { runOnTime } = await import("@/lib/integrations/ontime");
    const r = await runOnTime(getServiceStore(), getServiceRepo(), s.name ?? "admin", 7);
    msg = `OnTime connected (${r.start} to ${r.end}): ${r.rows} rows, ${r.saved} attendance day(s) saved${r.unknown.length ? `, ${r.unknown.length} card number(s) not linked to a student: ${r.unknown.slice(0, 8).join(", ")}` : ""}.`;
  } catch (e) {
    back("error", `OnTime: ${why(e)}`);
  }
  revalidatePath("/attendance");
  revalidatePath("/settings");
  back("saved", msg);
}

/** Runs the 10-minute job now: approvals, then attendance for the last few days. */
export async function syncNowAction(kind: "zoom" | "teamviewer") {
  const s = await admin();
  const db = getServiceStore();
  let msg = "";
  try {
    if (kind === "zoom") {
      const r = await syncRegistrants(db).catch((e) => ({ error: why(e) }) as const);
      const a = await importZoomAttendance(db, 7).catch((e) => ({ error: why(e) }));
      await recordZoomSync(s.name ?? "admin", r, a);
      if ("error" in r) throw new Error(r.error);
      msg = `Zoom: ${r.approved} approved, ${r.denied} denied, ${r.waiting} waiting (not in admissions). Attendance: ${"error" in a ? `could not read the report — ${a.error}` : `${a.saved} saved from ${a.meetings} class(es) in the last 7 days, ${a.unknown} participants not matched`}.`;
    } else {
      await teamviewerPing();
      const [devices, systems] = await Promise.all([teamviewerDevices(), getServiceRepo().labSystems()]);
      const reports = await labPcReports(systems.map((l) => l.code));
      const live = systems.filter((l) => { const at = reports.get(l.code)?.at; return at && Date.now() - Date.parse(at) < 30 * 60000; });
      const silent = systems.filter((l) => l.status !== "maintenance" && !live.includes(l)).map((l) => l.code);
      msg = `TeamViewer connected: ${devices.length} computers, ${devices.filter((d) => d.online_state === "Online").length} online. Lab PC tool reporting from ${live.length} of ${systems.length} lab PCs${silent.length ? ` — not reporting: ${silent.join(", ")}` : ""}.`;
    }
  } catch (e) {
    back("error", `${kind === "zoom" ? "Zoom" : "TeamViewer"}: ${why(e)}`);
  }
  revalidatePath("/attendance");
  back("saved", msg);
}

/** Creates the key the lab PC tool needs (a new key stops PCs set up with the old one until they're set up again). */
export async function newLabPcKeyAction() {
  const s = await admin();
  try {
    await newLabPcKey(s.name ?? s.email ?? "admin");
  } catch (e) {
    back("error", `Could not create the key: ${why(e)}`);
  }
  revalidatePath("/settings");
  back("saved", "Lab PC key created. Now run the setup line on each lab PC.");
}

export type PunchTokenResult = { token?: string; error?: string };
/** Creates the token the institute's attendance software sends with punches. It is returned once; only its hash is saved. */
export async function newPunchTokenAction(): Promise<PunchTokenResult> {
  const s = await requireStaff();
  if (!isAdmin(s)) return { error: "Only admins can create the punch token." };
  try {
    const token = await newPunchToken(s.name ?? s.email ?? "admin");
    revalidatePath("/settings");
    return { token };
  } catch (e) {
    return { error: `Could not create the token: ${why(e)}` };
  }
}
