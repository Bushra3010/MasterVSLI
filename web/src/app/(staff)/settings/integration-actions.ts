"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { importTeamViewerAttendance, importZoomAttendance, teamviewerPing } from "@/lib/integrations/attendance-import";
import { saveIntegrationSettings } from "@/lib/integrations/settings";
import { listRegistrants, syncRegistrants, zoomConfig } from "@/lib/integrations/zoom-registrants";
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
      },
      s.name ?? s.email ?? "admin",
    );
  } catch (e) {
    back("error", `Could not save: ${why(e)}`);
  }
  revalidatePath("/settings");
  back("saved", "Connections saved. Use “Test” to check each one.");
}

/** Signs in to Zoom and reads the class meeting's registrants. */
export async function testZoomAction() {
  await admin();
  let msg = "";
  try {
    if (!(await zoomConfig())) back("error", "Fill in the Zoom Account ID, Client ID, Client Secret and meeting ID first.");
    const [p, a] = await Promise.all([listRegistrants("pending"), listRegistrants("approved")]);
    msg = `Zoom connected: ${p.length} pending and ${a.length} approved registrants on the class meeting.`;
  } catch (e) {
    back("error", `Zoom test failed: ${why(e)}`);
  }
  back("saved", msg);
}

/** Runs the 10-minute job now: approvals, then attendance for the last few days. */
export async function syncNowAction(kind: "zoom" | "teamviewer") {
  await admin();
  const db = getServiceStore();
  let msg = "";
  try {
    if (kind === "zoom") {
      const r = await syncRegistrants(db);
      const a = await importZoomAttendance(db, getServiceRepo(), 7).catch((e) => ({ error: why(e) }));
      msg = `Zoom: ${r.approved} approved, ${r.denied} denied, ${r.waiting} waiting (not in admissions). Attendance: ${"error" in a ? `could not read the report — ${a.error}` : `${a.saved} saved from ${a.meetings} class(es) in the last 7 days, ${a.unknown} participants not matched`}.`;
    } else {
      await teamviewerPing();
      const r = await importTeamViewerAttendance(db, getServiceRepo(), 7);
      msg = `TeamViewer connected. Attendance: ${r.saved} saved from the last 7 days, ${r.unknown} connections not linked to an assigned lab system.`;
    }
  } catch (e) {
    back("error", `${kind === "zoom" ? "Zoom" : "TeamViewer"}: ${why(e)}`);
  }
  revalidatePath("/attendance");
  back("saved", msg);
}
