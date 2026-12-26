import "server-only";
import { getServiceStore } from "../session";
import { putFile, readFile } from "../storage";
import { importZoomAttendance } from "./attendance-import";
import { recordZoomSync } from "./zoom-check";

type Job = "scheduled" | "manual";
type Result = { at: string } & (Awaited<ReturnType<typeof importZoomAttendance>> | { error: string });
const path = (job: Job) => `settings/attendance-${job}.json`;

export async function lastAttendance(job: Job): Promise<Result | null> {
  const file = await readFile(path(job));
  return file ? JSON.parse(new TextDecoder().decode(file.bytes)) : null;
}

export async function syncAttendance(job: Job) {
  const at = new Date().toISOString();
  const result = await importZoomAttendance(getServiceStore(), job === "manual" ? 7 : 3)
    .catch((e: unknown) => ({ error: e instanceof Error ? e.message.slice(0, 220) : "Zoom import failed" }));
  await putFile(path(job), new File([JSON.stringify({ at, ...result })], "attendance.json", { type: "application/json" }), { upsert: true });
  // Punches whose number was given to a student later now count for that student.
  await import("./punches").then((m) => m.relinkPunches(getServiceStore())).catch(() => null);
  await recordZoomSync(job === "scheduled" ? "10-minute job" : "Attendance only", { skipped: "Separate" }, result);
  return result;
}
