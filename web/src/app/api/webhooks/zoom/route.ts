import { NextResponse } from "next/server";
import type { AccessRow, Student } from "@/lib/types";
import { zoomMatcher } from "@/lib/integrations/attendance-import";
import { istDate } from "@/lib/format";
import { hmacHex, safeEqual } from "@/lib/integrations/crypto";
import { attendanceMeetings, norm } from "@/lib/integrations/zoom";
import { integrationSettings } from "@/lib/integrations/settings";
import { loadMatchData, registrationMeetingId, setRegistrantStatus, verdictFor, zoomRegistrationConfigured } from "@/lib/integrations/zoom-registrants";
import { getServiceRepo } from "@/lib/server";
import { getServiceStore } from "@/lib/session";

/**
 * Zoom → attendance and registration approval. Subscribe your Zoom app to:
 *   meeting.participant_joined, meeting.participant_left, meeting.registration_created
 * Endpoint: https://<app>/api/webhooks/zoom   Secret: ZOOM_WEBHOOK_SECRET
 * Only meetings whose topic is in ZOOM_ATTENDANCE_MEETINGS count (comma-separated; default "Regular Meeting").
 * Participants are matched by email (student_access(zoom).external_ref, then students.email), then by an enrollment
 * number in their Zoom display name (e.g. "MVL2026001 Rahul"), then by an exact, unique full name.
 */

export async function POST(req: Request) {
  // Secret Token from the Zoom app's Event Subscriptions (entered in Settings), else the older Cloudflare secret.
  const secret = (await integrationSettings()).zoom_webhook_secret;
  const raw = await req.text();
  const body = JSON.parse(raw || "{}");

  if (body.event === "endpoint.url_validation") {
    if (!secret) return NextResponse.json({ error: "Zoom webhook secret not set (Settings → Attendance & Zoom connections)" }, { status: 500 });
    const plainToken = body.payload?.plainToken;
    return NextResponse.json({ plainToken, encryptedToken: await hmacHex(secret, plainToken) });
  }

  if (secret) {
    const ts = req.headers.get("x-zm-request-timestamp") ?? "";
    const expected = "v0=" + (await hmacHex(secret, `v0:${ts}:${raw}`));
    if (!safeEqual(req.headers.get("x-zm-signature") ?? "", expected)) return NextResponse.json({ error: "bad signature" }, { status: 401 });
    if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return NextResponse.json({ error: "stale" }, { status: 401 });
  } else if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return NextResponse.json({ error: "Zoom webhook secret not set (Settings → Attendance & Zoom connections)" }, { status: 500 });
  }

  // A new registration for the class meeting: approve an active admitted student at once, deny on hold / expired.
  if (body.event === "meeting.registration_created") {
    const r = body.payload?.object?.registrant ?? {};
    const meeting = String(body.payload?.object?.id ?? "");
    const classMeeting = await registrationMeetingId();
    if (!(await zoomRegistrationConfigured()) || (classMeeting && meeting && meeting !== classMeeting) || !r.email || !r.id)
      return NextResponse.json({ ignored: "registration not for the class meeting or Zoom not connected" });
    const v = verdictFor(r.email, await loadMatchData(getServiceStore()));
    if (v.action !== "manual") await setRegistrantStatus(v.action, [{ id: r.id, email: r.email }]);
    return NextResponse.json({ registrant: r.email, action: v.action, reason: v.reason });
  }

  if (!["meeting.participant_joined", "meeting.participant_left"].includes(body.event)) return NextResponse.json({ ignored: body.event });

  const obj = body.payload?.object ?? {};
  // Attendance is taken only from the class meeting(s), e.g. "Regular Meeting".
  const isClassMeeting = String(obj.id ?? "").replace(/\D/g, "") === (await registrationMeetingId());
  if (!isClassMeeting && !(await attendanceMeetings()).includes(norm(obj.topic))) return NextResponse.json({ ignored: `meeting "${obj.topic ?? ""}" is not an attendance meeting` });
  const p = obj.participant ?? {};
  const email: string | undefined = p.email || undefined;
  const display: string = p.user_name ?? "";

  const repo = getServiceRepo();
  // The live webhook must reject shared addresses just like the scheduled report.
  const db = getServiceStore();
  const [students, access] = await Promise.all([
    db.select<Student>("students"),
    db.select<AccessRow>("student_access", { eq: { channel: "zoom" } }),
  ]);
  const studentId = zoomMatcher(students, access)(email, display);
  if (!studentId) return NextResponse.json({ ignored: "unknown or ambiguous participant" });

  const joined: string = p.join_time ?? new Date().toISOString();
  const left: string | undefined = body.event === "meeting.participant_left" ? (p.leave_time ?? new Date().toISOString()) : undefined;
  const result = await repo.recordAttendance({
    student_id: studentId,
    source: "zoom",
    session_date: istDate(joined),
    check_in: joined,
    check_out: left,
    duration_minutes: left ? Math.max(0, Math.round((Date.parse(left) - Date.parse(joined)) / 60000)) : 0,
    external_ref: String(obj.uuid ?? obj.id ?? "zoom"),
  });
  return NextResponse.json(result, { status: result.ok ? 200 : 403 });
}
