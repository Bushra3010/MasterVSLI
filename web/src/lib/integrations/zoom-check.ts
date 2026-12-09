import "server-only";
import { recordIntegrationStatus, type ZoomCheck } from "./settings";
import { listRegistrants, zoom, zoomConfig } from "./zoom-registrants";

/** Zoom's error: HTTP status and its own code / message (from the "failed (400): {...}" text zoom() throws). */
function zoomError(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  const status = Number(m.match(/failed \((\d{3})\)/)?.[1] ?? 0);
  let code = 0, message = m;
  try {
    const j = JSON.parse(m.slice(m.indexOf("{")));
    code = Number(j.code ?? 0);
    message = String(j.message ?? m);
  } catch { /* not JSON */ }
  return { status, code, message, scope: /scope/i.test(message) };
}

/** The class meeting's name in Zoom, or null when it can't be read (missing scope, wrong ID). Saved for the Settings page. */
export async function lookupMeetingTopic(): Promise<string | null> {
  const c = await zoomConfig();
  if (!c) return null;
  try {
    const m = (await zoom(`/meetings/${c.meetingId}`)) as { topic?: string };
    if (m.topic) await recordIntegrationStatus({ zoom_meeting_topic: m.topic });
    return m.topic ?? null;
  } catch {
    return null;
  }
}

/**
 * "Test Zoom": each part checked on its own, so the office knows exactly what to fix in the Zoom app.
 * Attendance needs sign-in, past classes and the participant report; registrations are optional.
 */
export async function runZoomCheck(): Promise<ZoomCheck[]> {
  const c = await zoomConfig();
  const checks: ZoomCheck[] = [];
  if (!c) {
    checks.push({ label: "Zoom app details", status: "fail", detail: "Fill in the Account ID, Client ID, Client Secret and class meeting ID, then save." });
    await recordIntegrationStatus({ zoom_last_test: { at: new Date().toISOString(), checks } });
    return checks;
  }
  // 1. Sign in with the Server-to-Server OAuth app.
  try {
    await zoom("/users/me/settings").catch((e) => {
      const z = zoomError(e);
      if (/sign-in failed/i.test(z.message)) throw e;
    });
    checks.push({ label: "Sign in to Zoom", status: "ok", detail: "The Account ID, Client ID and Client Secret are correct." });
  } catch (e) {
    checks.push({ label: "Sign in to Zoom", status: "fail", detail: `${e instanceof Error ? e.message : e} Copy them again from the app's App Credentials page and check the app is activated.` });
    await recordIntegrationStatus({ zoom_last_test: { at: new Date().toISOString(), checks } });
    return checks;
  }
  // 2. The class meeting and its name.
  try {
    const m = (await zoom(`/meetings/${c.meetingId}`)) as { topic?: string; settings?: { approval_type?: number } };
    if (m.topic) await recordIntegrationStatus({ zoom_meeting_topic: m.topic });
    checks.push({ label: "Class meeting", status: "ok", detail: `Meeting ${c.meetingId} is “${m.topic ?? "?"}”. Make sure this is the meeting students attend.` });
  } catch (e) {
    const z = zoomError(e);
    checks.push(
      z.status === 404 || z.code === 3001
        ? { label: "Class meeting", status: "fail", detail: `Meeting ${c.meetingId} was not found in this Zoom account. Check the meeting ID, and that the app belongs to the account that hosts it.` }
        : { label: "Class meeting", status: "warn", detail: z.scope ? "The meeting's name can't be shown: add the scope meeting:read:meeting:admin to the Zoom app (optional)." : `Couldn't read the meeting: ${z.message}` },
    );
  }
  // 3. Past classes of that meeting.
  let latest: string | null = null;
  try {
    const inst = (await zoom(`/past_meetings/${c.meetingId}/instances`)) as { meetings?: { uuid: string; start_time: string }[] };
    const list = (inst.meetings ?? []).sort((a, b) => b.start_time.localeCompare(a.start_time));
    latest = list[0]?.uuid ?? null;
    checks.push(list.length
      ? { label: "Past classes", status: "ok", detail: `${list.length} past class${list.length > 1 ? "es" : ""} found.` }
      : { label: "Past classes", status: "warn", detail: "No class has been held on this meeting yet. Attendance starts after the first class." });
  } catch (e) {
    const z = zoomError(e);
    checks.push({ label: "Past classes", status: "fail", detail: z.scope ? "Add the scope meeting:read:list_past_instances:admin to the Zoom app." : z.message });
  }
  // 4. The attendance (participants) report — this is what fills attendance.
  if (latest) {
    try {
      const uuid = latest.startsWith("/") || latest.includes("//") ? encodeURIComponent(encodeURIComponent(latest)) : encodeURIComponent(latest);
      await zoom(`/report/meetings/${uuid}/participants?page_size=1`);
      checks.push({ label: "Attendance report", status: "ok", detail: "Participant reports can be read: attendance will be imported every 10 minutes." });
    } catch (e) {
      const z = zoomError(e);
      checks.push({
        label: "Attendance report", status: "fail",
        detail: z.scope ? "Add the scope report:read:list_meeting_participants:admin to the Zoom app."
          : z.code === 200 || /paid|pro/i.test(z.message) ? "Zoom only gives attendance reports on a paid plan (Pro or above). Upgrade the account that hosts the meeting."
          : z.message,
      });
    }
  } else checks.push({ label: "Attendance report", status: "warn", detail: "Checked after the first class is held." });
  // 5. Registrations (optional: only if students register for the class meeting).
  try {
    const [p, a] = await Promise.all([listRegistrants("pending"), listRegistrants("approved")]);
    checks.push({ label: "Registrations", status: "ok", detail: `${p.length} pending and ${a.length} approved registrants — admitted students are approved automatically.` });
  } catch (e) {
    const z = zoomError(e);
    checks.push({
      label: "Registrations", status: "warn",
      detail: z.scope ? "Automatic approvals need the scopes meeting:read:list_registrants:admin and meeting:update:registrant_status:admin (optional — attendance works without them)."
        : z.code === 3000 || /registration/i.test(z.message) ? "Registration is off for this meeting, so there is nothing to approve (attendance still works)." : z.message,
    });
  }
  await recordIntegrationStatus({ zoom_last_test: { at: new Date().toISOString(), checks } });
  return checks;
}

type SyncResult = { approved?: number; denied?: number; waiting?: number } | { error: string } | { skipped: string };
type ImportResult = { saved?: number; meetings?: number; unknown?: number } | { error: string } | { skipped: string };

/** Records the latest Zoom approvals + attendance import for the Settings and Attendance pages. */
export async function recordZoomSync(by: string, registrants: SyncResult, attendance: ImportResult) {
  if ("skipped" in attendance && "skipped" in registrants) return;
  const err = [("error" in registrants && `Approvals: ${registrants.error}`), ("error" in attendance && `Attendance: ${attendance.error}`)].filter(Boolean).join(" · ");
  const r = "approved" in registrants || "denied" in registrants ? registrants : {};
  const a = "saved" in attendance || "meetings" in attendance ? attendance : {};
  await recordIntegrationStatus({
    zoom_last_sync: {
      at: new Date().toISOString(), ok: !("error" in attendance), by,
      approved: r.approved, denied: r.denied, waiting: r.waiting, saved: a.saved, meetings: a.meetings, unknown: a.unknown,
      ...(err ? { error: err.slice(0, 400) } : {}),
    },
  }).catch(() => null);
}
