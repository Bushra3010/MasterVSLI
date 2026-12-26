import "server-only";
import { readFile, putFile } from "../storage";

/**
 * Connection settings for Zoom, TeamViewer and biometric devices, entered by an admin in the ERP (Student Desk →
 * Integrations) and kept in the private storage bucket. A Cloudflare variable with the same name wins when set.
 */
export interface IntegrationSettings {
  zoom_account_id?: string;
  zoom_client_id?: string;
  zoom_client_secret?: string;
  /** The class meeting students register for and attend (e.g. 82236222190). */
  zoom_meeting_id?: string;
  /** TeamViewer Management Console script token with "Connection reporting: read" (and "Computers & Contacts: read"). */
  teamviewer_token?: string;
  /** Key the lab PC tool sends with each PC's TeamViewer connection log (Settings → TeamViewer → Create key). */
  lab_pc_key?: string;
  /** SHA-256 of the token the institute's attendance software sends with punches. The token itself is never stored. */
  punch_token_hash?: string;
  punch_token_at?: string;
  /** Serial numbers of the biometric machines allowed to push punches (comma-separated). Empty = any device with the key. */
  biometric_devices?: string;
  /** OnTime Employee Manager attendance API address (processed or raw-punch endpoint). Empty = the standard address. */
  ontime_url?: string;
  /** OnTime access key, if they issue one (sent as Bearer token and x-api-key). */
  ontime_key?: string;
  /** Turns the 10-minute OnTime import on. */
  ontime_on?: string;
  /** Last OnTime import result. */
  ontime_last_sync?: { at: string; ok: boolean; by: string; rows?: number; saved?: number; unknown?: string[]; error?: string };
  /** Zoom app → Event Subscriptions → Secret Token: real-time join / leave events (optional; the 10-minute import works without it). */
  zoom_webhook_secret?: string;
  /** Meeting names whose join / leave events count for attendance (comma-separated). The class meeting ID always counts. */
  zoom_attendance_meetings?: string;
  /** The class meeting's name as Zoom reports it, found when saving or testing. */
  zoom_meeting_topic?: string;
  /** Last "Test Zoom" result, check by check. */
  zoom_last_test?: { at: string; checks: ZoomCheck[] };
  /** Last Zoom approvals + attendance import (scheduled or "Run now"). */
  zoom_last_sync?: ZoomSyncStatus;
  updated_at?: string;
  updated_by?: string;
}
export type ZoomCheck = { label: string; status: "ok" | "warn" | "fail"; detail: string };
export type ZoomSyncStatus = {
  at: string; ok: boolean; by: string; approved?: number; denied?: number; waiting?: number;
  saved?: number; meetings?: number; unknown?: number; error?: string;
};

const ENV: Partial<Record<keyof IntegrationSettings, string>> = {
  zoom_account_id: "ZOOM_ACCOUNT_ID",
  zoom_client_id: "ZOOM_CLIENT_ID",
  zoom_client_secret: "ZOOM_CLIENT_SECRET",
  zoom_meeting_id: "ZOOM_REGISTRATION_MEETING_ID",
  teamviewer_token: "TEAMVIEWER_SCRIPT_TOKEN",
  biometric_devices: "BIOMETRIC_DEVICES",
};
/** Fields that are secrets: never sent back to the browser. */
export const SECRET_FIELDS: (keyof IntegrationSettings)[] = ["zoom_client_secret", "teamviewer_token", "zoom_webhook_secret", "ontime_key"];
const PATH = "settings/integrations.json";
/**
 * Test results, last imports and the meeting name live in their own file: the 10-minute job writes them all the time,
 * and if they shared the admin's file, a status write racing a Save could put back the old keys (a saved token "lost").
 */
const STATUS_PATH = "settings/integrations-status.json";
const STATUS_KEYS = ["zoom_last_test", "zoom_last_sync", "zoom_meeting_topic", "ontime_last_sync"] as const;
type StatusPatch = Pick<IntegrationSettings, (typeof STATUS_KEYS)[number]>;
let cache: { at: number; value: IntegrationSettings } | null = null;

async function readJson<T>(path: string): Promise<T> {
  try {
    const f = await readFile(path);
    return f ? (JSON.parse(new TextDecoder().decode(f.bytes)) as T) : ({} as T);
  } catch {
    return {} as T;
  }
}
const withoutStatus = (v: IntegrationSettings) => {
  const out = { ...v };
  for (const k of STATUS_KEYS) delete out[k];
  return out;
};

async function stored(): Promise<IntegrationSettings> {
  if (cache && Date.now() - cache.at < 15_000) return cache.value;
  const [config, status] = await Promise.all([readJson<IntegrationSettings>(PATH), readJson<StatusPatch>(STATUS_PATH)]);
  // Older saves kept the status inside the admin's file: the status file wins once it exists.
  const value: IntegrationSettings = { ...config, ...status };
  cache = { at: Date.now(), value };
  return value;
}

/** Effective settings: Cloudflare variable, else what the admin saved. */
export async function integrationSettings(): Promise<IntegrationSettings> {
  const s = await stored();
  const out: IntegrationSettings = { ...s };
  for (const [k, env] of Object.entries(ENV) as [keyof IntegrationSettings, string][]) {
    const v = process.env[env]?.trim();
    if (v) (out as Record<string, unknown>)[k] = v;
  }
  if (!out.zoom_meeting_id) out.zoom_meeting_id = "82236222190";
  // The webhook secret typed in the ERP wins over the older Cloudflare one, so the client's own Zoom app can be connected.
  out.zoom_webhook_secret = s.zoom_webhook_secret || process.env.ZOOM_WEBHOOK_SECRET?.trim() || undefined;
  return out;
}

/** Which fields come from Cloudflare (read-only in the form). */
export const fromCloudflare = () => (Object.entries(ENV) as [keyof IntegrationSettings, string][]).filter(([, e]) => Boolean(process.env[e]?.trim())).map(([k]) => k);

const json = (v: unknown, name: string) => new File([JSON.stringify(v)], name, { type: "application/json" });

/** Records a status (test result, last import, meeting name) without touching the admin's settings. */
export async function recordIntegrationStatus(patch: StatusPatch) {
  const current = await readJson<StatusPatch>(STATUS_PATH);
  await putFile(STATUS_PATH, json({ ...current, ...patch }, "integrations-status.json"), { upsert: true });
  cache = null;
}

/** Creates (or replaces) the punch token. Only its hash is kept, so it is shown once; the old token stops at once. */
export async function newPunchToken(by: string) {
  const current = withoutStatus(await readJson<IntegrationSettings>(PATH));
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const punch_token_hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  await putFile(PATH, json({ ...current, punch_token_hash, punch_token_at: new Date().toISOString(), updated_at: new Date().toISOString(), updated_by: by }, "integrations.json"), { upsert: true });
  cache = null;
  return token;
}

/** Creates (or replaces) the key the lab PC tool uses; PCs set up with an old key stop sending until set up again. */
export async function newLabPcKey(by: string) {
  const current = withoutStatus(await readJson<IntegrationSettings>(PATH));
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const key = "lab_" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  await putFile(PATH, json({ ...current, lab_pc_key: key, updated_at: new Date().toISOString(), updated_by: by }, "integrations.json"), { upsert: true });
  cache = null;
  return key;
}

/** Saves the admin's changes; blank secret fields keep the saved secret. */
export async function saveIntegrationSettings(patch: Partial<Record<keyof IntegrationSettings, string>>, by: string) {
  // Always the latest file (not this server's 1-minute copy), so nothing saved meanwhile is undone.
  const current = withoutStatus(await readJson<IntegrationSettings>(PATH));
  const next: IntegrationSettings = { ...current };
  for (const [k, v] of Object.entries(patch) as [keyof IntegrationSettings, string | undefined][]) {
    if ((STATUS_KEYS as readonly string[]).includes(k)) continue;
    const val = (v ?? "").trim();
    if (SECRET_FIELDS.includes(k) && !val) continue;
    (next as Record<string, unknown>)[k] = val || undefined;
  }
  next.updated_at = new Date().toISOString();
  next.updated_by = by;
  await putFile(PATH, json(next, "integrations.json"), { upsert: true });
  cache = null;
  // A different meeting ID: its name must be looked up again.
  if ((patch.zoom_meeting_id ?? current.zoom_meeting_id) !== current.zoom_meeting_id) await recordIntegrationStatus({ zoom_meeting_topic: undefined });
  return next;
}
