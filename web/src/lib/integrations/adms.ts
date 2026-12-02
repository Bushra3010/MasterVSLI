import "server-only";
import { readFile, putFile } from "../storage";
import { integrationSettings } from "./settings";

/**
 * eSSL / ZKTeco biometric machines ("ADMS" / Cloud Server setting): the machine itself pushes punches to
 *   https://<erp>/iclock/cdata?SN=<serial>
 * Only machines whose serial number is listed under Settings → Attendance connections are accepted.
 */
export const text = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/plain" } });

export async function allowedDevice(sn: string) {
  const list = ((await integrationSettings()).biometric_devices ?? "").split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
  return Boolean(sn) && list.includes(sn.trim().toUpperCase());
}

const SEEN = "settings/biometric-seen.json";
export type SeenDevice = { sn: string; last_seen: string; allowed: boolean; last_upload?: string; punches?: number };
/** Machines that have contacted the ERP (so the admin can see the serial to allow, and that uploads arrive). */
export async function seenDevices(): Promise<SeenDevice[]> {
  try {
    const f = await readFile(SEEN);
    return f ? (JSON.parse(new TextDecoder().decode(f.bytes)) as SeenDevice[]) : [];
  } catch {
    return [];
  }
}
export async function noteDevice(sn: string, allowed: boolean, punches?: number) {
  if (!sn) return;
  const list = await seenDevices();
  const now = new Date().toISOString();
  const cur = list.find((d) => d.sn === sn);
  // Write at most every 10 minutes per machine unless punches arrived (machines poll every few seconds).
  if (cur && cur.allowed === allowed && punches == null && Date.parse(now) - Date.parse(cur.last_seen) < 600_000) return;
  const next: SeenDevice = { ...(cur ?? { sn }), sn: sn.slice(0, 40), last_seen: now, allowed, ...(punches != null ? { last_upload: now, punches } : {}) };
  const out = [next, ...list.filter((d) => d.sn !== sn)].slice(0, 20);
  await putFile(SEEN, new File([JSON.stringify(out)], "biometric-seen.json", { type: "application/json" }), { upsert: true }).catch(() => null);
}

/** ATTLOG lines: PIN \t YYYY-MM-DD HH:MM:SS \t status \t verify … — machine local time is IST. */
export function parseAttlog(body: string, sn: string) {
  return body
    .split(/\r?\n/)
    .map((l) => l.split("\t"))
    .filter((c) => c.length >= 2 && c[0].trim() && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(c[1].trim()))
    .map((c) => ({ device_id: sn, user_code: c[0].trim(), timestamp: new Date(`${c[1].trim().replace(" ", "T")}${c[1].trim().length === 16 ? ":00" : ""}+05:30`).toISOString() }));
}
