import "server-only";
import { istDate } from "../format";
import type { createRepo } from "../repo";
import type { Store } from "../store/types";
import { recordPunches, type Punch } from "./attendance-import";
import { integrationSettings } from "./settings";

/**
 * OnTime Employee Manager (biometric attendance software) → ERP attendance.
 * Two API formats, both called with ?StartDate=YYYY-MM-DD&EndDate=YYYY-MM-DD (India dates):
 *   Processed (…/DataAPI/…):    { STATUS, Data: [{ EMP_ID, Card_Number, Employee_Name, In_Time, Out_Time, Device_Code, … }] }
 *   Raw punches (…/RawDataAPI/…): { STATUS, Data: [{ card_number, NAME, Punch_Date, Is_Fingure_Based, Is_RF_Based }] }
 * Times come without a time zone and are India time. The card number is matched to the student's biometric ID
 * (Access tab), else their enrolment number or its digits.
 */
type Repo = ReturnType<typeof createRepo>;
export const ONTIME_DEFAULT_URL = "https://ontimeemployeemanager.com/DataAPI/api/Attendance/EmployeeAttendance_PeriodWise";
type Row = Record<string, unknown>;

/** Field by name, ignoring case and stray spaces (the vendor's sample has "Transaction_ID "). */
function field(r: Row, ...names: string[]) {
  // The first name listed wins, so a card number is used ahead of the employee ID when both are sent.
  for (const name of names) {
    const want = name.toLowerCase();
    for (const [k, v] of Object.entries(r)) if (k.trim().toLowerCase() === want && v != null && String(v).trim() !== "") return String(v).trim();
  }
  return "";
}
/** "2023-07-01T10:00:00" (India time, no zone) → ISO instant; empty / 1900 placeholder dates → "". */
export function ontimeTime(t: string) {
  if (!t || /^1900-/.test(t) || /^0001-/.test(t)) return "";
  const s = t.replace(" ", "T");
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s.length === 16 ? `${s}:00` : s}+05:30`;
  return Number.isNaN(Date.parse(iso)) ? "" : new Date(iso).toISOString();
}

/** Converts either API's rows into punches (processed rows give an in and an out punch). */
export function ontimePunches(data: Row[]): Punch[] {
  const out: Punch[] = [];
  for (const r of data) {
    const code = field(r, "Card_Number", "card_number", "EMP_ID", "emp_id");
    if (!code) continue;
    const device = `ONTIME-${field(r, "Device_Code", "device_code") || "1"}`;
    const name = field(r, "Employee_Name", "employee_name", "NAME", "Name") || undefined;
    const raw = ontimeTime(field(r, "Punch_Date", "punch_date", "Punch_Time"));
    if (raw) { out.push({ device_id: device, user_code: code, timestamp: raw, name }); continue; }
    const tin = ontimeTime(field(r, "In_Time", "in_time"));
    const tout = ontimeTime(field(r, "Out_Time", "out_time"));
    if (tin) out.push({ device_id: device, user_code: code, timestamp: tin, name });
    if (tout && tout !== tin) out.push({ device_id: device, user_code: code, timestamp: tout, name });
  }
  return out;
}

/** Reads OnTime for the last `days` days (India dates, today included). */
export async function fetchOnTime(days = 1) {
  const s = await integrationSettings();
  const base = (s.ontime_url || ONTIME_DEFAULT_URL).trim().split("?")[0];
  const end = istDate();
  const start = istDate(Date.now() - Math.max(0, days - 1) * 864e5);
  const url = `${base}?StartDate=${start}&EndDate=${end}`;
  const headers: Record<string, string> = { accept: "application/json" };
  if (s.ontime_key) { headers.authorization = `Bearer ${s.ontime_key}`; headers["x-api-key"] = s.ontime_key; }
  let r: Response;
  try {
    r = await fetch(url, { headers, signal: AbortSignal.timeout(25000) });
  } catch (e) {
    throw new Error(`Could not reach the OnTime server (${e instanceof Error ? e.message : e}). If OnTime only allows one static IP, the server's IP is not on their list yet.`);
  }
  const text = await r.text();
  if (!r.ok) throw new Error(`OnTime replied ${r.status}${r.status === 401 || r.status === 403 ? " (access refused — the IP or key is not allowed)" : ""}: ${text.slice(0, 160)}`);
  let j: { STATUS?: unknown; Data?: Row[] | string | null; data?: Row[] | string | null };
  try { j = JSON.parse(text); } catch { throw new Error(`OnTime did not send JSON: ${text.slice(0, 120)}`); }
  let data = j.Data ?? j.data ?? [];
  // With no punches in the period OnTime sends the text "Record not found" in place of the list.
  if (typeof data === "string" && /not found|no record/i.test(data)) data = [];
  if (String(j.STATUS ?? "true").toLowerCase() === "false" && !data.length) return { start, end, rows: [] as Row[] };
  if (!Array.isArray(data)) throw new Error("OnTime reply has no Data list.");
  return { start, end, rows: data };
}

/** Pulls OnTime attendance into the ERP (every 10 minutes, and from Settings). */
export async function importOnTime(db: Store, repo: Repo, days = 1) {
  const { start, end, rows } = await fetchOnTime(days);
  const punches = ontimePunches(rows);
  const r = punches.length ? await recordPunches(db, repo, punches) : { saved: 0, blocked: 0, unknown: [] as string[] };
  return { start, end, rows: rows.length, punches: punches.length, saved: r.saved, blocked: r.blocked, unknown: [...new Set(r.unknown)] };
}

/** Runs the import and records the result for the Settings page. */
export async function runOnTime(db: Store, repo: Repo, by: string, days = 1) {
  const { recordIntegrationStatus } = await import("./settings");
  try {
    const r = await importOnTime(db, repo, days);
    await recordIntegrationStatus({ ontime_last_sync: { at: new Date().toISOString(), ok: true, by, rows: r.rows, saved: r.saved, unknown: r.unknown.slice(0, 30) } }).catch(() => null);
    return r;
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await recordIntegrationStatus({ ontime_last_sync: { at: new Date().toISOString(), ok: false, by, error: error.slice(0, 400) } }).catch(() => null);
    throw e;
  }
}
