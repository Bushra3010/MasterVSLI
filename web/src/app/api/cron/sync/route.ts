import { recordJob } from "@/lib/integrations/job-status";
import { NextResponse } from "next/server";
import { createCalendarRepo } from "@/lib/calendar";
import { safeEqual } from "@/lib/integrations/crypto";
import { importZoomAttendance } from "@/lib/integrations/attendance-import";
import { integrationSettings } from "@/lib/integrations/settings";
import { syncRegistrants, zoomRegistrationConfigured } from "@/lib/integrations/zoom-registrants";
import { getServiceRepo } from "@/lib/server";
import { getServiceStore } from "@/lib/session";
import { recordZoomSync } from "@/lib/integrations/zoom-check";
import { runOnTime } from "@/lib/integrations/ontime";

/**
 * Every 10 minutes (Cloudflare cron worker, Authorization: Bearer $CRON_SECRET):
 * Zoom registrants approved / denied against admissions, then Zoom and TeamViewer attendance pulled in, and due
 * calendar reminders sent (so "15 minutes before" alarms, e.g. HR follow-ups, go out on time).
 */
async function run(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = getServiceStore();
  const repo = getServiceRepo();
  const err = (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) });
  const separate = new URL(req.url).searchParams.get("attendance") === "separate";
  const zoomOn = await zoomRegistrationConfigured();
  const settings = await integrationSettings();
  const ontimeOn = settings.ontime_on === "yes";
  const [registrants, zoomAttendance, teamviewer, ontime] = await Promise.all([
    zoomOn ? syncRegistrants(db).catch(err) : { skipped: "Zoom not connected" },
    separate ? { skipped: "Independent attendance job" } : zoomOn ? importZoomAttendance(db, 1).catch(err) : { skipped: "Zoom not connected" },
    { skipped: "Lab attendance comes from the lab PC tool (POST /api/webhooks/lab-pc)" },
    ontimeOn ? runOnTime(db, repo, "10-minute job", 1).catch(err) : { skipped: "OnTime biometric not switched on" },
  ]);
  const failed = "error" in registrants;
  await recordJob("approvals", failed ? { error: "Zoom registration sync failed. Check Zoom access and scopes." }
    : "skipped" in registrants ? { error: registrants.skipped } : registrants);
  if (zoomOn && !separate) await recordZoomSync("10-minute job", registrants as never, zoomAttendance as never);
  // On the hour the hourly job sends them; running both at once could send a reminder twice.
  const reminders = new URL(req.url).searchParams.get("calendar") === "separate" || new Date().getUTCMinutes() < 5 ? { skipped: "hourly job" } : await createCalendarRepo(db).sendDue(await repo.staff()).catch(err);
  return NextResponse.json({ ok: !failed, registrants, zoomAttendance, teamviewer, ontime, reminders }, { status: failed ? 502 : 200 });
}
export const GET = run;
export const POST = run;
