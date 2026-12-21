import "server-only";
import { isSupabaseConfigured } from "@/lib/supabase/clients";
import { supabaseAdmin } from "@/lib/supabase/clients";
import { read, saveDemo } from "@/app/workspace/store";
import type { Row } from "@/app/workspace/model";

/** What a tenant may fill in. Rent, deposit, dates and notice stay with the office. */
export const tenantFields: [key: string, label: string, type: string, required?: boolean][] = [
  ["name", "Full name", "text", true],
  ["phone", "Mobile", "tel", true],
  ["altPhone", "Alternate mobile", "tel"],
  ["email", "Email", "email"],
  ["dob", "Date of birth", "date"],
  ["guardian", "Father / spouse name", "text"],
  ["occupation", "Occupation", "text"],
  ["company", "Company", "text"],
  ["emergencyName", "Emergency contact name", "text", true],
  ["emergencyPhone", "Emergency contact mobile", "tel", true],
  ["address", "Permanent address", "text", true],
  ["state", "Native state", "text"],
];
export const memberFields: [key: string, label: string, type: string][] = [
  ["name", "Name", "text"],
  ["relation", "Relation", "text"],
  ["phone", "Mobile", "tel"],
  ["dob", "Date of birth", "date"],
  ["occupation", "Occupation", "text"],
];
export const MEMBERS = 6;

const demo = () => !isSupabaseConfigured();
const validKey = (key: unknown): key is string => typeof key === "string" && /^[a-f0-9]{40}$/.test(key);
const find = (payload: Row, key: string): Row | undefined =>
  (payload.tenant360?.profiles || []).find((p: Row) => p.linkKey === key && !p.vacant && p.flat !== "Owner");

export async function tenantByKey(key: unknown) {
  if (!validKey(key)) return null;
  return find((await read(demo())).payload, key) ?? null;
}

const clean = (v: FormDataEntryValue | null, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Saves the tenant's own details. Returns a message when something needs correcting. */
export async function saveTenant(key: unknown, form: FormData): Promise<string | null> {
  if (!validKey(key)) return "This link is not valid. Ask the office for a new one.";
  const values: Row = {};
  for (const [k, label, type, required] of tenantFields) {
    const v = clean(form.get(k), k === "address" ? 400 : 120);
    if (required && !v) return `Enter ${label.toLowerCase()}.`;
    if (v && type === "tel" && !/^\+?\d{10,15}$/.test(v.replace(/[\s-]/g, ""))) return `${label}: enter at least 10 digits.`;
    if (v && type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${label}: enter a valid date.`;
    if (v && type === "email" && !/^\S+@\S+\.\S+$/.test(v)) return "Enter a valid email.";
    values[k] = v;
  }
  const aadhaar = clean(form.get("aadhaarFull")).replace(/\s/g, "");
  if (aadhaar && !/^\d{12}$/.test(aadhaar)) return "Aadhaar number must have 12 digits.";
  if (aadhaar) values.aadhaarFull = aadhaar;
  // The office may be saving at the same moment, so a changed revision is read again.
  for (let attempt = 0; attempt < 4; attempt++) {
    const { revision, payload } = await read(demo());
    const profile = find(payload, key);
    if (!profile) return "This link is no longer active. Ask the office for a new one.";
    Object.assign(profile, values, { tenantUpdated: new Date().toISOString() });
    const before: Row[] = profile.members || [];
    const members: Row[] = [];
    for (let i = 0; i < Math.max(MEMBERS, before.length); i++) {
      if (!form.has(`m${i}.name`)) {
        if (before[i]) members.push(before[i]);
        continue;
      }
      const row = Object.fromEntries(memberFields.map(([k]) => [k, clean(form.get(`m${i}.${k}`), 120)]));
      if (row.name) members.push({ type: "Family member", idStatus: "Pending", ...before[i], ...row });
      else if (before[i]) (profile.removedMembers ??= []).push({ ...before[i], removedOn: new Date().toISOString().slice(0, 10) });
    }
    profile.members = members;
    if (demo()) {
      if (saveDemo(revision, payload)) return null;
      continue;
    }
    const { data, error } = await supabaseAdmin().rpc("save_erp_workspace", { p_revision: revision, p_payload: payload, p_changes: [] });
    if (error) throw error;
    if (data === true) return null;
  }
  return "The office is updating records right now. Please press Save again.";
}
