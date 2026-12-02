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
  updated_at?: string;
  updated_by?: string;
}
const ENV: Partial<Record<keyof IntegrationSettings, string>> = {
  zoom_account_id: "ZOOM_ACCOUNT_ID",
  zoom_client_id: "ZOOM_CLIENT_ID",
  zoom_client_secret: "ZOOM_CLIENT_SECRET",
  zoom_meeting_id: "ZOOM_REGISTRATION_MEETING_ID",
  teamviewer_token: "TEAMVIEWER_SCRIPT_TOKEN",
  biometric_devices: "BIOMETRIC_DEVICES",
};
/** Fields that are secrets: never sent back to the browser. */
export const SECRET_FIELDS: (keyof IntegrationSettings)[] = ["zoom_client_secret", "teamviewer_token"];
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
    if (v) out[k] = v;
  }
  if (!out.zoom_meeting_id) out.zoom_meeting_id = "82236222190";
  return out;
}

/** Which fields come from Cloudflare (read-only in the form). */
export const fromCloudflare = () => (Object.entries(ENV) as [keyof IntegrationSettings, string][]).filter(([, e]) => Boolean(process.env[e]?.trim())).map(([k]) => k);

/** Saves the admin's changes; blank secret fields keep the saved secret. */
export async function saveIntegrationSettings(patch: IntegrationSettings, by: string) {
  const current = await stored();
  const next: IntegrationSettings = { ...current };
  for (const [k, v] of Object.entries(patch) as [keyof IntegrationSettings, string | undefined][]) {
    const val = (v ?? "").trim();
    if (SECRET_FIELDS.includes(k) && !val) continue;
    next[k] = val || undefined;
  }
  next.updated_at = new Date().toISOString();
  next.updated_by = by;
  await putFile(PATH, new File([JSON.stringify(next)], "integrations.json", { type: "application/json" }), { upsert: true });
  cache = null;
  return next;
}
