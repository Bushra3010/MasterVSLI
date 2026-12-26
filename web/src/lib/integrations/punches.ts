import "server-only";
import { istDate } from "../format";
import { putFile, readFile } from "../storage";
import type { Store } from "../store/types";
import type { AccessRow, AttendanceRecord, Student } from "../types";
import { biometricMatcher, logPunches } from "./attendance-import";

/**
 * Punches sent by the attendance software at the institute (one request a minute, see the client's requirements pack).
 * Every punch is stored once and never changed: the key is device + biometric number + punch time. A day's attendance
 * is worked out again from the stored punches each time punches for that day arrive, so late punches correct the day.
 */
export type PunchRecord = {
  device_id: number; biometric_id: string; punch_time: string; machine_name: string | null; counts_attendance: boolean;
  card_no: string | null; student_id: string | null; student_name: string | null; verify_method: string | null;
  io_code: number | null; record_id: number | null; received_at: string;
};
export class WrongPunch extends Error {}
export const MAX_PUNCH_BYTES = 2_000_000;
export const MAX_PUNCH_RECORDS = 1000;

function text(r: Record<string, unknown>, key: string, limit: number, needed = false) {
  const v = r[key];
  if (v == null && !needed) return null;
  if (typeof v !== "string" || !v.trim() || v.length > limit) throw new WrongPunch(key + " is missing or not valid");
  return v;
}
function number(r: Record<string, unknown>, key: string, needed = false) {
  const v = r[key];
  if (v == null && !needed) return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v >= 2 ** 53) throw new WrongPunch(key + " is missing or not valid");
  return v;
}
/** Type, length and date of every field are checked before anything is stored. */
export function checkPunch(raw: unknown, received_at: string): PunchRecord {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new WrongPunch("a record is not an object");
  const r = raw as Record<string, unknown>;
  const t = text(r, "punch_time", 19, true)!;
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
  if (!m || !d || +m[1] < 2000 || d.toISOString().slice(0, 19).replace("T", " ") !== t) throw new WrongPunch("punch_time is not valid");
  if (typeof r.counts_attendance !== "boolean") throw new WrongPunch("counts_attendance is missing or not valid");
  return {
    device_id: number(r, "device_id", true)!, biometric_id: text(r, "biometric_id", 40, true)!, punch_time: t,
    machine_name: text(r, "machine_name", 100), counts_attendance: r.counts_attendance, card_no: text(r, "card_no", 40),
    student_id: text(r, "student_id", 60), student_name: text(r, "student_name", 150), verify_method: text(r, "verify_method", 40),
    io_code: number(r, "io_code"), record_id: number(r, "record_id"), received_at,
  };
}

const dayPath = (day: string) => `attendance/punches/${day}.json`;
const STATUS = "attendance/punch-status.json";
export type PunchStatus = { received_at?: string; last_punch?: string; total?: number; unmatched?: string[] };
const json = (v: unknown) => new File([JSON.stringify(v)], "punches.json", { type: "application/json" });
async function read<T>(path: string, empty: T): Promise<T> {
  const f = await readFile(path);
  return f ? (JSON.parse(new TextDecoder().decode(f.bytes)) as T) : empty;
}
const keyOf = (p: PunchRecord) => `${p.device_id}|${p.biometric_id}|${p.punch_time}`;
/** punch_time is always India time. */
const iso = (t: string) => new Date(t.replace(" ", "T") + "+05:30").toISOString();
export const punchesOf = (day: string) => read<PunchRecord[]>(dayPath(day), []);
export const punchStatus = () => read<PunchStatus>(STATUS, {});

/** The attendance of the given days, from all their stored punches: first punch in, last punch out. */
export async function rebuildDays(db: Store, days: string[], known?: Map<string, PunchRecord[]>) {
  const [match, students, access] = await Promise.all([
    biometricMatcher(db), db.select<Student>("students"),
    db.select<AccessRow>("student_access", { eq: { channel: "biometric" } }),
  ]);
  const byEnrol = new Map(students.map((s) => [s.enrollment_no.trim().toLowerCase(), s.id]));
  const blocked = new Set(access.filter((a) => !a.enabled).map((a) => a.student_id));
  const records: Partial<AttendanceRecord>[] = [];
  const open: string[] = [];
  for (const day of days) {
    const first = new Map<string, string>(), last = new Map<string, string>();
    let unmatched = false;
    for (const p of known?.get(day) ?? (await punchesOf(day))) {
      // Places that are not for attendance, such as a gate, are stored but not counted.
      if (!p.counts_attendance) continue;
      const id = (p.student_id && byEnrol.get(p.student_id.trim().toLowerCase())) || match(p.biometric_id) || (p.card_no ? match(p.card_no) : null);
      if (!id) { unmatched = true; continue; }
      if (!first.has(id) || p.punch_time < first.get(id)!) first.set(id, p.punch_time);
      if (!last.has(id) || p.punch_time > last.get(id)!) last.set(id, p.punch_time);
    }
    if (unmatched) open.push(day);
    for (const [student_id, t] of first) {
      if (blocked.has(student_id)) continue;
      const out = last.get(student_id)!;
      // One punch only: the day is incomplete, so there is no check-out.
      records.push({
        student_id, source: "biometric", session_date: day, external_ref: "institute", check_in: iso(t),
        check_out: out > t ? iso(out) : null, duration_minutes: out > t ? Math.round((Date.parse(iso(out)) - Date.parse(iso(t))) / 60000) : 0,
      });
    }
  }
  if (records.length) await db.upsert("attendance_records", records as AttendanceRecord[], "student_id,source,session_date,external_ref");
  return { saved: records.length, unmatched: open };
}

/** Stores new punches (repeats are left out without an error) and works out the days they belong to again. */
export async function storePunches(db: Store, rows: PunchRecord[]) {
  const byDay = new Map<string, PunchRecord[]>();
  for (const r of rows) byDay.set(r.punch_time.slice(0, 10), [...(byDay.get(r.punch_time.slice(0, 10)) ?? []), r]);
  const changed = new Map<string, PunchRecord[]>();
  const fresh: PunchRecord[] = [];
  for (const [day, list] of byDay) {
    const all = await punchesOf(day);
    const seen = new Set(all.map(keyOf));
    const add = list.filter((p) => !seen.has(keyOf(p)) && seen.add(keyOf(p)));
    if (!add.length) continue;
    const next = [...all, ...add].sort((a, b) => a.punch_time.localeCompare(b.punch_time));
    await putFile(dayPath(day), json(next), { upsert: true });
    changed.set(day, next);
    fresh.push(...add);
  }
  const status = await punchStatus();
  let unmatched = new Set(status.unmatched ?? []);
  if (changed.size) {
    const r = await rebuildDays(db, [...changed.keys()], changed);
    for (const d of changed.keys()) unmatched.delete(d);
    for (const d of r.unmatched) unmatched.add(d);
    // The list of all numbers seen in the last month, registered or not, for the office.
    const recent = istDate(Date.now() - 31 * 864e5);
    const match = await biometricMatcher(db);
    await logPunches(
      fresh.filter((p) => p.punch_time.slice(0, 10) >= recent).map((p) => ({ device_id: p.machine_name || "Machine " + p.device_id, user_code: p.biometric_id, timestamp: iso(p.punch_time), name: p.student_name ?? undefined })),
      match,
    ).catch(() => null);
  }
  unmatched = new Set([...unmatched].sort().slice(-400));
  const last = rows.map((r) => r.punch_time).sort().pop();
  await putFile(STATUS, json({
    received_at: rows.length ? new Date().toISOString() : status.received_at,
    last_punch: [status.last_punch, last].filter(Boolean).sort().pop(),
    total: (status.total ?? 0) + fresh.length, unmatched: [...unmatched],
  } satisfies PunchStatus), { upsert: true });
  return { stored: fresh.length, repeated: rows.length - fresh.length };
}

/** When a number is given to a student later, the old punches of that number appear for the student. */
export async function relinkPunches(db: Store, limit = 40) {
  const status = await punchStatus();
  const days = (status.unmatched ?? []).slice(-limit);
  if (!days.length) return { days: 0 };
  const r = await rebuildDays(db, days);
  const still = new Set(r.unmatched);
  await putFile(STATUS, json({ ...(await punchStatus()), unmatched: (status.unmatched ?? []).filter((d) => !days.includes(d) || still.has(d)) }), { upsert: true });
  return { days: days.length, saved: r.saved };
}

/** Nothing for 3 hours on a working day (Monday to Saturday, 9 am to 8 pm India time) is worth a warning. */
export function punchWarning(status: PunchStatus, now = Date.now()) {
  if (!status.received_at) return "";
  const ist = new Date(now + 330 * 60000), hour = ist.getUTCHours();
  if (ist.getUTCDay() === 0 || hour < 12 || hour >= 20) return "";
  return now - Date.parse(status.received_at) > 3 * 3600_000 ? "No punch received for more than 3 hours. Check the attendance computer at the institute and its internet." : "";
}

export async function sha256Hex(v: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
