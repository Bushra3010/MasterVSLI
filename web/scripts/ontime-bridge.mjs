#!/usr/bin/env node
/**
 * OnTime → MasterVLSI ERP bridge, for when OnTime only accepts calls from one static IP.
 * Run it on any always-on computer or small server whose internet has that static IP (Node 18+, no installs):
 *
 *   ERP_URL=https://mastervlsi-erp.mastervlsi-erp.workers.dev \
 *   BIOMETRIC_API_KEY=<the ERP's biometric key> \
 *   ONTIME_URL=https://ontimeemployeemanager.com/DataAPI/api/Attendance/EmployeeAttendance_PeriodWise \
 *   node ontime-bridge.mjs
 *
 * Optional: ONTIME_KEY (if OnTime issues an access key), EVERY_MINUTES (default 10), DAYS (default 2), ONCE=1 (run one pass).
 * Every pass reads today and yesterday from OnTime and sends the punches to the ERP's biometric endpoint.
 */
const env = (k, d) => (process.env[k] ?? d ?? "").trim();
const ERP = env("ERP_URL").replace(/\/$/, ""), KEY = env("BIOMETRIC_API_KEY"), ONTIME = env("ONTIME_URL").split("?")[0];
if (!ERP || !KEY || !ONTIME) { console.error("Set ERP_URL, BIOMETRIC_API_KEY and ONTIME_URL."); process.exit(1); }
const EVERY = Number(env("EVERY_MINUTES", "10")) || 10, DAYS = Number(env("DAYS", "2")) || 2;

const istDate = (ms) => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10);
const field = (r, ...names) => { for (const [k, v] of Object.entries(r)) if (names.map((n) => n.toLowerCase()).includes(k.trim().toLowerCase()) && v != null && String(v).trim()) return String(v).trim(); return ""; };
const time = (t) => {
  if (!t || /^(1900|0001)-/.test(t)) return "";
  const s = t.replace(" ", "T"), iso = /[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}+05:30`;
  return Number.isNaN(Date.parse(iso)) ? "" : new Date(iso).toISOString();
};
function punches(rows) {
  const out = [];
  for (const r of rows) {
    const code = field(r, "Card_Number", "EMP_ID"); if (!code) continue;
    const device_id = `ONTIME-${field(r, "Device_Code") || "1"}`;
    const name = field(r, "Employee_Name", "NAME") || undefined;
    const raw = time(field(r, "Punch_Date", "Punch_Time"));
    if (raw) { out.push({ device_id, user_code: code, timestamp: raw, name }); continue; }
    const a = time(field(r, "In_Time")), b = time(field(r, "Out_Time"));
    if (a) out.push({ device_id, user_code: code, timestamp: a, name });
    if (b && b !== a) out.push({ device_id, user_code: code, timestamp: b, name });
  }
  return out;
}

async function pass() {
  const end = istDate(Date.now()), start = istDate(Date.now() - (DAYS - 1) * 864e5);
  const headers = { accept: "application/json" };
  if (env("ONTIME_KEY")) { headers.authorization = `Bearer ${env("ONTIME_KEY")}`; headers["x-api-key"] = env("ONTIME_KEY"); }
  const r = await fetch(`${ONTIME}?StartDate=${start}&EndDate=${end}`, { headers });
  if (!r.ok) throw new Error(`OnTime replied ${r.status}: ${(await r.text()).slice(0, 160)}`);
  const j = await r.json();
  const list = punches(j.Data ?? j.data ?? []);
  let sent = 0, unknown = new Set();
  for (let i = 0; i < list.length; i += 400) {
    const res = await fetch(`${ERP}/api/webhooks/biometric`, { method: "POST", headers: { "content-type": "application/json", "x-api-key": KEY }, body: JSON.stringify({ punches: list.slice(i, i + 400) }) });
    if (!res.ok) throw new Error(`ERP replied ${res.status}: ${(await res.text()).slice(0, 160)}`);
    for (const x of (await res.json()).results ?? []) { if (x.reason === "unknown user") unknown.add(x.user_code); else sent++; }
  }
  console.log(`${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}  ${start}..${end}: ${list.length} punches, ${sent} saved${unknown.size ? `, card numbers not linked to a student: ${[...unknown].join(", ")}` : ""}`);
}

const loop = async () => { try { await pass(); } catch (e) { console.error(new Date().toISOString(), e.message); } };
await loop();
if (!env("ONCE")) setInterval(loop, EVERY * 60e3);
