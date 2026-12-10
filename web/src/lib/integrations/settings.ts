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
let cache: { at: number; value: IntegrationSettings } | null = null;

async function stored(): Promise<IntegrationSettings> {
  if (cache && Date.now() - cache.at < 60_000) return cache.value;
  let value: IntegrationSettings = {};
  try {
    const f = await readFile(PATH);
    if (f) value = JSON.parse(new TextDecoder().decode(f.bytes)) as IntegrationSettings;
  } catch {
    value = {};
  }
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

async function write(next: IntegrationSettings) {
  await putFile(PATH, new File([JSON.stringify(next)], "integrations.json", { type: "application/json" }), { upsert: true });
  cache = null;
}

/** Records a status (test result, last import, meeting name) without counting as an admin change. */
export async function recordIntegrationStatus(patch: Pick<IntegrationSettings, "zoom_last_test" | "zoom_last_sync" | "zoom_meeting_topic" | "ontime_last_sync">) {
  cache = null;
  await write({ ...(await stored()), ...patch });
}

/** Saves the admin's changes; blank secret fields keep the saved secret. */
export async function saveIntegrationSettings(patch: Partial<Record<keyof IntegrationSettings, string>>, by: string) {
  const current = await stored();
  const next: IntegrationSettings = { ...current };
  for (const [k, v] of Object.entries(patch) as [keyof IntegrationSettings, string | undefined][]) {
    const val = (v ?? "").trim();
    if (SECRET_FIELDS.includes(k) && !val) continue;
    (next as Record<string, unknown>)[k] = val || undefined;
  }
  // A different meeting ID: its name must be looked up again.
  if ((patch.zoom_meeting_id ?? current.zoom_meeting_id) !== current.zoom_meeting_id) next.zoom_meeting_topic = undefined;
  next.updated_at = new Date().toISOString();
  next.updated_by = by;
  await write(next);
  return next;
}
