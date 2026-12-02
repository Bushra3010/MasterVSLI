import "server-only";
import type { Store } from "../store/types";
import type { AccessRow, Student } from "../types";
import { integrationSettings } from "./settings";

/**
 * Zoom meeting registration ↔ admissions.
 * A person who registers for the class meeting is approved only when the email they registered with matches an admitted
 * student (the email in the admission form, or the student's Zoom email under Access), and that student is active with
 * Zoom allowed. On hold, expired, completed, dropped or Zoom-blocked students are moved to Denied.
 * Unknown emails stay Pending for the office to decide.
 *
 * Needs a Zoom "Server-to-Server OAuth" app with the scopes to list registrants and update their status:
 *   ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET — the app's credentials
 *   ZOOM_REGISTRATION_MEETING_ID — the class meeting's ID (e.g. 82236222190)
 */
export type RegistrantStatus = "pending" | "approved" | "denied";
export interface Registrant { id: string; email: string; first_name?: string; last_name?: string; create_time?: string; status: RegistrantStatus }
export type Verdict = { action: "approve" | "deny" | "manual"; student?: Student; reason: string };

/** Zoom app credentials and the class meeting: Cloudflare variables, else what the admin saved in the ERP. */
export async function zoomConfig() {
  const s = await integrationSettings();
  const c = { accountId: s.zoom_account_id ?? "", clientId: s.zoom_client_id ?? "", clientSecret: s.zoom_client_secret ?? "", meetingId: (s.zoom_meeting_id ?? "").replace(/\D/g, "") };
  return c.accountId && c.clientId && c.clientSecret && c.meetingId ? c : null;
}
export const zoomRegistrationConfigured = async () => Boolean(await zoomConfig());
/** No database configured = the local demo, where a practice list stands in for Zoom. Live without credentials = not connected. */
const demoMode = () => !process.env.NEXT_PUBLIC_SUPABASE_URL;
export const zoomRegistrationAvailable = async () => (await zoomRegistrationConfigured()) || demoMode();
export const registrationMeetingId = async () => (await zoomConfig())?.meetingId ?? (await integrationSettings()).zoom_meeting_id ?? "";
const lc = (s?: string | null) => (s ?? "").trim().toLowerCase();

// ---------------------------------------------------------------- Zoom API
let cached: { token: string; until: number; key: string } | null = null;
async function token() {
  const c = await zoomConfig();
  if (!c) throw new Error("Zoom is not connected yet.");
  const key = `${c.accountId}:${c.clientId}`;
  if (cached && cached.key === key && cached.until > Date.now()) return cached.token;
  const basic = btoa(`${c.clientId}:${c.clientSecret}`);
  const r = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(c.accountId)}`, {
    method: "POST", headers: { authorization: `Basic ${basic}` },
  });
  if (!r.ok) throw new Error(`Zoom sign-in failed (${r.status}). Check the Account ID, Client ID and Client Secret.`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000, key };
  return j.access_token;
}
/** Calls the Zoom API with the server-to-server app. */
export async function zoom(path: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.zoom.us/v2${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${await token()}`, "content-type": "application/json" } });
  if (!r.ok) throw new Error(`Zoom ${init.method ?? "GET"} ${path.split("?")[0]} failed (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 ? null : r.json();
}

// Demo mode (no Zoom credentials, no database): a small in-memory list so the panel can be tried.
let demo: Registrant[] | null = null;
const demoList = (students: Student[]) =>
  (demo ??= [
    ...students.filter((s) => s.email).slice(0, 4).map((s, i) => ({ id: `demo-${i}`, email: s.email!, first_name: s.full_name, status: (i === 0 ? "approved" : "pending") as RegistrantStatus, create_time: new Date(Date.now() - i * 864e5).toISOString() })),
    { id: "demo-x", email: "someone.unknown@gmail.com", first_name: "Unknown Person", status: "pending", create_time: new Date().toISOString() },
  ]);

export async function listRegistrants(status: RegistrantStatus, demoStudents: Student[] = []): Promise<Registrant[]> {
  if (!(await zoomRegistrationConfigured())) {
    if (!demoMode()) throw new Error("Zoom is not connected yet.");
    return demoList(demoStudents).filter((r) => r.status === status);
  }
  const out: Registrant[] = [];
  let next = "";
  for (let page = 0; page < 20; page++) {
    const j = (await zoom(`/meetings/${await registrationMeetingId()}/registrants?status=${status}&page_size=300${next ? `&next_page_token=${next}` : ""}`)) as { registrants?: Omit<Registrant, "status">[]; next_page_token?: string };
    out.push(...(j.registrants ?? []).map((r) => ({ ...r, status })));
    next = j.next_page_token ?? "";
    if (!next) break;
  }
  return out;
}

/** Approve / deny (Zoom takes up to 30 people per call). */
export async function setRegistrantStatus(action: "approve" | "deny", people: { id: string; email: string }[]) {
  if (!people.length) return;
  if (!(await zoomRegistrationConfigured())) {
    if (!demoMode()) throw new Error("Zoom is not connected yet.");
    for (const p of people) { const r = demo?.find((x) => x.id === p.id); if (r) r.status = action === "approve" ? "approved" : "denied"; }
    return;
  }
  for (let i = 0; i < people.length; i += 30)
    await zoom(`/meetings/${await registrationMeetingId()}/registrants/status`, { method: "PUT", body: JSON.stringify({ action, registrants: people.slice(i, i + 30) }) });
}

// ---------------------------------------------------------------- matching
export async function loadMatchData(db: Store) {
  const [students, access] = await Promise.all([db.select<Student>("students"), db.select<AccessRow>("student_access", { eq: { channel: "zoom" } })]);
  return { students, access };
}

/** Which student (if any) a registration email belongs to, and what to do with it. */
export function verdictFor(email: string, d: { students: Student[]; access: AccessRow[] }): Verdict {
  const e = lc(email);
  const viaAccess = d.access.find((a) => lc(a.external_ref) === e);
  const student = d.students.find((s) => s.id === viaAccess?.student_id) ?? d.students.find((s) => lc(s.email) === e);
  if (!student) return { action: "manual", reason: "Email not found in admissions" };
  const zoomRow = d.access.find((a) => a.student_id === student.id);
  if (student.status !== "active") return { action: "deny", student, reason: student.status === "on_hold" ? "Student on hold" : student.status === "expired" ? "Validity completed" : `Student ${student.status}` };
  if (zoomRow && !zoomRow.enabled) return { action: "deny", student, reason: "Zoom access blocked" };
  return { action: "approve", student, reason: lc(student.email) === e ? "Email matches the admission form" : "Email matches the student's Zoom email" };
}

/**
 * One pass: approve pending registrants who are active students, deny pending/approved ones who are on hold, expired or
 * blocked. Unknown emails are left pending. Returns what changed.
 */
export async function syncRegistrants(db: Store) {
  const d = await loadMatchData(db);
  const [pending, approved, denied] = await Promise.all([listRegistrants("pending", d.students), listRegistrants("approved", d.students), listRegistrants("denied", d.students)]);
  // Denied students who are active again (renewed / re-activated) are approved again.
  const approve = [...pending, ...denied].filter((r) => verdictFor(r.email, d).action === "approve");
  const deny = [...pending, ...approved].filter((r) => verdictFor(r.email, d).action === "deny");
  await setRegistrantStatus("approve", approve.map((r) => ({ id: r.id, email: r.email })));
  await setRegistrantStatus("deny", deny.map((r) => ({ id: r.id, email: r.email })));
  const waiting = pending.filter((r) => verdictFor(r.email, d).action === "manual").length;
  return { approved: approve.length, denied: deny.length, waiting };
}

/** Best-effort sync after a student's status or Zoom access changes; never blocks the change itself. */
export async function syncAfterChange(db: Store) {
  if (!(await zoomRegistrationConfigured())) return;
  await syncRegistrants(db).catch((e) => console.error("Zoom registrant sync failed:", e));
}
