import "server-only";
import { integrationSettings } from "./settings";

/** Zoom attendance settings shared by the webhook and the Attendance page. */
export const norm = (s?: string | null) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Meetings whose join / leave events count for attendance: set in Settings → Attendance & Zoom connections,
 * else ZOOM_ATTENDANCE_MEETINGS, else the class meeting's usual names. The class meeting ID always counts.
 */
export async function attendanceMeetingNames() {
  const s = await integrationSettings();
  return (s.zoom_attendance_meetings || process.env.ZOOM_ATTENDANCE_MEETINGS || "Regular Meeting,MASTERVLSI_REGULAR_CLASS_MEETING")
    .split(",").map((x) => x.trim()).filter(Boolean);
}
export const attendanceMeetings = async () => (await attendanceMeetingNames()).map(norm);
