import { zoomEmailIndex } from "./zoom-identity";
import "server-only";
import { istDate } from "../format";
import type { createRepo } from "../repo";
import type { Store } from "../store/types";
import type { AccessRow, LabSystem, Student } from "../types";
import { readFile, putFile } from "../storage";
import { integrationSettings } from "./settings";
import { zoom, zoomConfig } from "./zoom-registrants";

type Repo = ReturnType<typeof createRepo>;
const lc = (s?: string | null) => (s ?? "").trim().toLowerCase();
const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "");
const minutes = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000));

/** One student's sessions on one day from one source, merged: first in, last out, total minutes. */
type Session = { student_id: string; day: string; ref: string; in: string; out: string; mins: number };
function merge(rows: Session[]) {
  const by = new Map<string, Session>();
  for (const r of rows) {
    const k = `${r.student_id}|${r.day}|${r.ref}`;
    const m = by.get(k);
    if (!m) by.set(k, { ...r });
    else {
      if (r.in < m.in) m.in = r.in;
      if (r.out > m.out) m.out = r.out;
      m.mins += r.mins;
    }
  }
  return [...by.values()];
}
// One write per batch, including replays after a timeout. A joined/left event and
// the final report share the same attendance key. Recheck access before writing.
async function save(db: Store, source: "zoom" | "teamviewer", rows: Session[]) {
  const merged = merge(rows);
  if (!merged.length) return { saved: 0, blocked: 0 };
  const access = await db.select<AccessRow>("student_access", { eq: { channel: source } });
  const enabled = new Set(access.filter(a => a.enabled).map(a => a.student_id));
  const records = merged.filter(s => enabled.has(s.student_id)).map(s => ({
    student_id: s.student_id, source, session_date: s.day, check_in: s.in,
    check_out: s.out, duration_minutes: s.mins, external_ref: s.ref,
  }));
  if (records.length) await db.upsert("attendance_records", records, "student_id,source,session_date,external_ref");
  return { saved: records.length, blocked: merged.length - records.length };
}

// ---------------------------------------------------------------- Zoom
/** Finds the student for a Zoom participant: Zoom email under Access, admission email, enrolment no. in the name, exact unique name. */
export function zoomMatcher(students: Student[], access: AccessRow[]) {
  const byEmail = zoomEmailIndex(students, access);
  const byEnrol = new Map(students.map((s) => [lc(s.enrollment_no), s.id]));
  const names = new Map<string, string[]>();
  for (const s of students) names.set(lc(s.full_name).replace(/\s+/g, " "), [...(names.get(lc(s.full_name).replace(/\s+/g, " ")) ?? []), s.id]);
  return (email?: string | null, name?: string | null) => {
    const e = lc(email);
    if (e && byEmail.has(e)) return byEmail.get(e) ?? null;
    const enrol = (name ?? "").match(/\bMVL\s*-?\s*\d{5,}\b/i)?.[0].replace(/[\s-]/g, "").toLowerCase();
    if (enrol && byEnrol.get(enrol)) return byEnrol.get(enrol)!;
    const same = names.get(lc(name).replace(/\s+/g, " ")) ?? [];
    return same.length === 1 ? same[0] : null;
  };
}

/**
 * Pulls attendance for the class meeting from Zoom's participant report (each occurrence in the last `days` days).
 * Needs the Zoom app scope to read meeting reports (report:read:list_meeting_participants:admin).
 */
export async function importZoomAttendance(db: Store, days = 3) {
  const c = await zoomConfig();
  if (!c) throw new Error("Zoom is not connected yet.");
  const [students, access] = await Promise.all([db.select<Student>("students"), db.select<AccessRow>("student_access", { eq: { channel: "zoom" } })]);
  const match = zoomMatcher(students, access);
  const since = Date.now() - days * 864e5;
  const inst = (await zoom(`/past_meetings/${c.meetingId}/instances`)) as { meetings?: { uuid: string; start_time: string }[] };
  const occurrences = (inst.meetings ?? []).filter((m) => Date.parse(m.start_time) >= since);
  const rows: Session[] = [];
  let unknown = 0;
  for (const m of occurrences) {
    const uuid = m.uuid.startsWith("/") || m.uuid.includes("//") ? encodeURIComponent(encodeURIComponent(m.uuid)) : encodeURIComponent(m.uuid);
    let next = "";
    for (let page = 0; page < 10; page++) {
      const j = (await zoom(`/report/meetings/${uuid}/participants?page_size=300${next ? `&next_page_token=${encodeURIComponent(next)}` : ""}`)) as {
        participants?: { name?: string; user_email?: string; join_time: string; leave_time?: string; duration?: number }[]; next_page_token?: string;
      };
      for (const p of j.participants ?? []) {
        const id = match(p.user_email, p.name);
        if (!id) { unknown++; continue; }
        const out = p.leave_time ?? p.join_time;
        rows.push({ student_id: id, day: istDate(p.join_time), ref: m.uuid, in: p.join_time, out, mins: p.duration != null ? Math.round(p.duration / 60) : minutes(p.join_time, out) });
      }
      next = j.next_page_token ?? "";
      if (!next) break;
      if (page === 9) throw new Error("Zoom report exceeded the page limit.");
    }
  }
  return { meetings: occurrences.length, ...(await save(db, "zoom", rows)), unknown };
}

// ---------------------------------------------------------------- TeamViewer
async function tv(path: string, token: string) {
  const r = await fetch(`https://webapi.teamviewer.com/api/v1${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`TeamViewer ${path.split("?")[0]} failed (${r.status}): ${(await r.text()).slice(0, 160)}`);
  return r.json();
}
/** Checks the TeamViewer token works (used by "Test connection"). */
export async function teamviewerPing() {
  const token = (await integrationSettings()).teamviewer_token;
  if (!token) throw new Error("TeamViewer is not connected yet.");
  const j = (await tv("/ping", token)) as { token_valid?: boolean };
  if (!j.token_valid) throw new Error("TeamViewer says the script token is not valid.");
  return true;
}

/** Lab PCs TeamViewer knows about (for "Test TeamViewer"). */
export async function teamviewerDevices() {
  const token = (await integrationSettings()).teamviewer_token;
  if (!token) throw new Error("TeamViewer is not connected yet.");
  return ((await tv("/devices", token)) as { devices?: { remotecontrol_id?: string; alias?: string; online_state?: string }[] }).devices ?? [];
}

/** One connection made from the company's own TeamViewer account (what the API reports on a Premium licence). */
export type TvConnection = { id: string; username?: string; deviceid?: string; devicename?: string; start_date?: string; end_date?: string };
/** Connections made from the company's TeamViewer account in a period. Students' own accounts are not part of this report. */
export async function teamviewerConnections(from: string, to: string) {
  const token = (await integrationSettings()).teamviewer_token;
  if (!token) throw new Error("TeamViewer is not connected yet.");
  const out: TvConnection[] = [];
  let offset = "", more = false;
  for (let i = 0; i < 5; i++) {
    const q = new URLSearchParams({ from_date: from, to_date: to, ...(offset ? { offset_id: offset } : {}) });
    const j = (await tv(`/reports/connections?${q}`, token)) as { records?: TvConnection[]; records_remaining?: number; next_offset?: string };
    out.push(...(j.records ?? []));
    more = Number(j.records_remaining ?? 0) > 0;
    if (!more || !j.next_offset || j.next_offset === offset) break;
    offset = j.next_offset;
  }
  return { records: out, more };
}

// ---------------------------------------------------------------- Lab PCs (TeamViewer log on each PC)
/**
 * Lab PCs are shared: any student may connect to any free PC from their own laptop's TeamViewer. TeamViewer's
 * web API only reports those incoming connections on a Corporate licence, so a small tool on each PC sends the PC's own
 * TeamViewer log (Connections_incoming.txt) here every 10 minutes. The connecting TeamViewer ID is matched to the
 * student's TeamViewer ID(s) under their Access tab.
 */
export type LabLogLine = { remote_id: string; remote_name?: string; start: string; end?: string };
export type LabPcReport = {
  at: string; pc: string; log_found?: boolean; system?: string; teamviewer_id?: string; sessions: number; saved: number; blocked: number;
  unknown: { id: string; name: string; last: string; count: number }[];
  recent: { student_id: string; name: string; start: string; end: string }[];
  /** Every TeamViewer ID that connected to this PC in the last 30 days, linked to a student or not. */
  ids?: LabId[];
};
export type LabId = { id: string; name: string; first: string; last: string; count: number; minutes: number; student_id: string | null };
const REPORTS = "settings/lab-pcs";
const reportPath = (code: string) => `${REPORTS}/${code.replace(/[^A-Za-z0-9_-]/g, "_").toUpperCase()}.json`;

/** TeamViewer writes local times like "17-05-2026 10:15:22" (or 2026-05-17 …); the PC sends its UTC offset. */
export function labTime(t: string | undefined, offsetMinutes: number) {
  const m = (t ?? "").trim().match(/^(\d{1,4})[-./](\d{1,2})[-./](\d{1,4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return "";
  const [y, mo, d] = m[1].length === 4 ? [+m[1], +m[2], +m[3]] : [+m[3], +m[2], +m[1]];
  const ms = Date.UTC(y, mo - 1, d, +m[4], +m[5], +(m[6] ?? 0)) - offsetMinutes * 60000;
  return Number.isNaN(ms) || y < 2000 ? "" : new Date(ms).toISOString();
}

/** TeamViewer IDs saved under each student's Access tab (several allowed, comma-separated) → student. */
export async function teamviewerIdMatcher(db: Store) {
  const [students, access] = await Promise.all([db.select<Student>("students"), db.select<AccessRow>("student_access", { eq: { channel: "teamviewer" } })]);
  const byId = new Map<string, string | null>();
  for (const a of access) for (const id of (a.external_ref ?? "").split(/[,;/]+/)) {
    const key = digits(id);
    if (key.length >= 6) byId.set(key, byId.has(key) && byId.get(key) !== a.student_id ? null : a.student_id);
  }
  const names = new Map<string, string[]>();
  for (const s of students) { const n = lc(s.full_name).replace(/\s+/g, " "); names.set(n, [...(names.get(n) ?? []), s.id]); }
  const nameOf = new Map(students.map((s) => [s.id, s.full_name]));
  return {
    match: (remoteId: string, remoteName?: string) => {
      const byTv = byId.get(digits(remoteId));
      if (byTv !== undefined) return byTv;
      const same = names.get(lc(remoteName).replace(/\s+/g, " ")) ?? [];
      return same.length === 1 ? same[0] : null;
    },
    nameOf: (id: string) => nameOf.get(id) ?? "",
  };
}

export async function recordLabLog(db: Store, pc: { name: string; log_found?: boolean; teamviewer_id?: string; utc_offset_minutes?: number }, lines: LabLogLine[], days = 3) {
  const systems = await db.select<LabSystem>("lab_systems");
  const tvId = digits(pc.teamviewer_id);
  const sys = systems.find((s) => tvId && digits(s.teamviewer_id) === tvId) ?? systems.find((s) => lc(s.code) === lc(pc.name));
  const ref = sys?.code ?? pc.name.toUpperCase();
  // The lab is in India: a PC reporting UTC has its time zone set wrongly and its log is in Indian time.
  const offset = pc.utc_offset_minutes || 330;
  const since = Date.now() - days * 864e5;
  const { match, nameOf } = await teamviewerIdMatcher(db);
  const rows: Session[] = [];
  const seen = new Set<string>();
  const unknown = new Map<string, { id: string; name: string; last: string; count: number }>();
  const ids = new Map<string, LabId>();
  const listSince = Date.now() - 30 * 864e5;
  let sessions = 0;
  for (const l of lines) {
    const start = labTime(l.start, offset), end = labTime(l.end, offset) || start;
    if (!start || Date.parse(start) < listSince || !digits(l.remote_id)) continue;
    const signature = [digits(l.remote_id), start, end].join("|");
    if (seen.has(signature)) continue;
    seen.add(signature);
    const id = match(l.remote_id, l.remote_name);
    // The full list of who connected (30 days), kept whether or not the ID belongs to a student.
    const k = digits(l.remote_id), was = ids.get(k);
    ids.set(k, {
      id: k, name: (l.remote_name ?? "").trim() || was?.name || "", student_id: id ?? was?.student_id ?? null,
      first: !was || start < was.first ? start : was.first, last: !was || start > was.last ? start : was.last,
      count: (was?.count ?? 0) + 1, minutes: (was?.minutes ?? 0) + (end > start ? minutes(start, end) : 0),
    });
    if (Date.parse(start) < since) continue;
    sessions++;
    if (!id) {
      const k = digits(l.remote_id), u = unknown.get(k);
      unknown.set(k, { id: k, name: (l.remote_name ?? "").trim() || u?.name || "", last: !u || start > u.last ? start : u.last, count: (u?.count ?? 0) + 1 });
      continue;
    }
    rows.push({ student_id: id, day: istDate(start), ref, in: start, out: end > start ? end : start, mins: minutes(start, end) });
  }
  const result = await save(db, "teamviewer", rows);
  const recent = [...rows].sort((a, b) => b.in.localeCompare(a.in)).slice(0, 10).map((r) => ({ student_id: r.student_id, name: nameOf(r.student_id), start: r.in, end: r.out }));
  const report: LabPcReport = { at: new Date().toISOString(), pc: pc.name, log_found: pc.log_found, system: sys?.code, teamviewer_id: tvId || undefined, sessions, ...result, unknown: [...unknown.values()], recent, ids: [...ids.values()].sort((a, b) => b.last.localeCompare(a.last)).slice(0, 1000) };
  await putFile(reportPath(ref), new File([JSON.stringify(report)], "report.json", { type: "application/json" }), { upsert: true });
  return { system: sys?.code ?? null, ...report };
}

/** Last report from each lab PC's tool, by lab system code. */
export async function labPcReports(codes: string[]) {
  const out = new Map<string, LabPcReport>();
  await Promise.all(codes.map(async (c) => {
    try {
      const f = await readFile(reportPath(c));
      if (f) out.set(c, JSON.parse(new TextDecoder().decode(f.bytes)) as LabPcReport);
    } catch { /* no report yet */ }
  }));
  return out;
}

// ---------------------------------------------------------------- Biometric
export type Punch = { device_id: string; user_code: string; timestamp: string; name?: string };
/** Every punch is kept for 30 days in a per-day log, so the office can see all card numbers, linked or not. */
export type PunchLogEntry = { code: string; name: string; at: string; device: string; student_id: string | null };
const PUNCH_LOG = "settings/punch-log";
export async function logPunches(punches: Punch[], match: (code: string) => string | null) {
  const byDay = new Map<string, Punch[]>();
  for (const p of punches) if (p.user_code && p.timestamp) byDay.set(istDate(p.timestamp), [...(byDay.get(istDate(p.timestamp)) ?? []), p]);
  for (const [day, list] of byDay) {
    const path = `${PUNCH_LOG}/${day}.json`;
    let old: PunchLogEntry[] = [];
    try { const f = await readFile(path); if (f) old = JSON.parse(new TextDecoder().decode(f.bytes)); } catch { old = []; }
    const keyOf = (e: { code: string; at: string }) => lc(e.code) + "|" + e.at;
    const all = new Map(old.map((e) => [keyOf(e), e]));
    for (const p of list) {
      const e: PunchLogEntry = { code: p.user_code.trim(), name: (p.name ?? "").trim(), at: p.timestamp, device: p.device_id, student_id: match(p.user_code) };
      const was = all.get(keyOf(e));
      all.set(keyOf(e), { ...e, name: e.name || was?.name || "" });
    }
    const rows = [...all.values()].sort((a, b) => a.at.localeCompare(b.at)).slice(-5000);
    await putFile(path, new File([JSON.stringify(rows)], "punches.json", { type: "application/json" }), { upsert: true });
  }
}
/** Punches of the last `days` days (India dates), from the per-day log. */
export async function punchLog(days = 7) {
  const out: PunchLogEntry[] = [];
  const dates = Array.from({ length: Math.max(1, Math.min(31, days)) }, (_, i) => istDate(Date.now() - i * 864e5));
  await Promise.all(dates.map(async (d) => {
    try { const f = await readFile(`${PUNCH_LOG}/${d}.json`); if (f) out.push(...(JSON.parse(new TextDecoder().decode(f.bytes)) as PunchLogEntry[])); } catch { /* no punches that day */ }
  }));
  return out;
}
/** Finds the student for a device user code: their biometric ID under Access, enrolment no., or the enrolment no.'s digits. */
export async function biometricMatcher(db: Store) {
  const [students, access] = await Promise.all([db.select<Student>("students"), db.select<AccessRow>("student_access", { eq: { channel: "biometric" } })]);
  const byRef = new Map(access.filter((a) => a.external_ref).map((a) => [lc(a.external_ref), a.student_id]));
  const byEnrol = new Map(students.map((s) => [lc(s.enrollment_no), s.id]));
  const byDigits = new Map<string, string[]>();
  for (const s of students) { const d = digits(s.enrollment_no).replace(/^0+/, ""); if (d) byDigits.set(d, [...(byDigits.get(d) ?? []), s.id]); }
  return (code: string) => byRef.get(lc(code)) ?? byEnrol.get(lc(code)) ?? ((byDigits.get(digits(code).replace(/^0+/, "")) ?? []).length === 1 ? byDigits.get(digits(code).replace(/^0+/, ""))![0] : null);
}
/** First punch of the day is check-in; the last one is check-out. */
export async function recordPunches(db: Store, repo: Repo, punches: Punch[]) {
  const match = await biometricMatcher(db);
  await logPunches(punches, match).catch(() => null);
  const rows: Session[] = [];
  const unknown: string[] = [];
  for (const p of punches) {
    const id = match(p.user_code);
    if (!id) { unknown.push(p.user_code); continue; }
    rows.push({ student_id: id, day: istDate(p.timestamp), ref: p.device_id, in: p.timestamp, out: p.timestamp, mins: 0 });
  }
  // Merge with what is already saved for the day so later uploads extend the check-out.
  const days = [...new Set(rows.map((r) => r.day))];
  for (const day of days) {
    for (const r of (await repo.attendance(day, day)).filter((a) => a.source === "biometric")) {
      if (r.check_in && rows.some((x) => x.student_id === r.student_id && x.day === day && x.ref === (r.external_ref ?? "")))
        rows.push({ student_id: r.student_id, day, ref: r.external_ref ?? "", in: r.check_in, out: r.check_out ?? r.check_in, mins: 0 });
    }
  }
  const merged = merge(rows).map((s) => ({ ...s, mins: minutes(s.in, s.out) }));
  let saved = 0, blocked = 0;
  const outcome = new Map<string, { ok: boolean; reason?: string }>();
  for (const s of merged) {
    const r = await repo.recordAttendance({ student_id: s.student_id, source: "biometric", session_date: s.day, check_in: s.in, check_out: s.out > s.in ? s.out : undefined, duration_minutes: s.mins, external_ref: s.ref });
    if (r.ok) saved++; else blocked++;
    outcome.set(s.student_id, r.ok ? { ok: true } : { ok: false, reason: r.reason });
  }
  // Per punch, for the JSON bridge's reply.
  const results = punches.map((p) => {
    const id = match(p.user_code);
    return id ? { user_code: p.user_code, ...(outcome.get(id) ?? { ok: true }) } : { user_code: p.user_code, ok: false, reason: "unknown user" };
  });
  return { saved, blocked, unknown, results };
}
