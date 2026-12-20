import "server-only";
import { isSupabaseConfigured, supabaseAdmin } from "./supabase/clients";

/**
 * Student document files. Supabase Storage (private bucket "student-docs", written with the service
 * role after the app has checked permissions); in demo mode, an in-memory map.
 */
const BUCKET = "student-docs";
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

const g = globalThis as unknown as { __mvlFiles?: Map<string, { bytes: Uint8Array; type: string; at?: string }> };
const demoFiles = () => (g.__mvlFiles ??= new Map());
const supabaseMode = () => isSupabaseConfigured();

export function contentTypeFor(path: string) {
  const ext = path.split(".").pop()?.toLowerCase();
  return Object.entries(ALLOWED_TYPES).find(([, e]) => e === ext)?.[0] ?? "application/octet-stream";
}

export function safeFileName(name: string) {
  const cleaned = name.normalize("NFKD").replace(/[^\w.\- ]+/g, "").replace(/\s+/g, "_").slice(-80);
  return cleaned || "file";
}

export async function putFile(path: string, file: File, opts: { upsert?: boolean } = {}) {
  if (!supabaseMode()) {
    demoFiles().set(path, { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type, at: new Date().toISOString() });
    return;
  }
  const { error } = await supabaseAdmin().storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: opts.upsert ?? false });
  if (error) throw new Error(`Upload failed: ${error.message}`);
}

/**
 * A one-time link the browser can upload one file to directly (Supabase), so the file itself never passes
 * through the app server. Null in demo mode, where the file is sent with the form as before.
 */
export async function signedUploadUrl(path: string): Promise<string | null> {
  if (!supabaseMode()) return null;
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error(`Upload failed: ${error?.message ?? "no upload link"}`);
  return data.signedUrl;
}

/** True when a file exists at this exact path. */
export async function fileExists(path: string) {
  if (!supabaseMode()) return demoFiles().has(path);
  const slash = path.lastIndexOf("/");
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).list(path.slice(0, slash), { search: path.slice(slash + 1), limit: 5 });
  return !error && (data ?? []).some((f) => f.name === path.slice(slash + 1));
}

export async function deleteFile(path: string) {
  if (!supabaseMode()) {
    demoFiles().delete(path);
    return;
  }
  await supabaseAdmin().storage.from(BUCKET).remove([path]);
}

/** A short-lived link (Supabase) or the bytes themselves (demo). */
export async function openFile(path: string): Promise<{ url: string } | { bytes: Uint8Array; type: string } | null> {
  if (!supabaseMode()) return demoFiles().get(path) ?? null;
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUrl(path, 120);
  return error || !data ? null : { url: data.signedUrl };
}

/** The file's bytes, read with the service role (for files the app serves itself, e.g. branding images). */
export async function readFile(path: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (!supabaseMode()) return demoFiles().get(path) ?? null;
  // Mutable connection settings and PC heartbeats reuse their object names.
  // A cached download can otherwise hide a new key or a just-completed import.
  const fresh = /^settings\/(integrations(-status)?\.json|job-(approvals|reminders)\.json|attendance-(manual|scheduled)\.json|lab-pcs\/|punch-log\/)/.test(path);
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).download(path,
    fresh ? { cacheNonce: String(Date.now()) } : undefined);
  if (error || !data) return null;
  return { bytes: new Uint8Array(await data.arrayBuffer()), type: data.type };
}

/** Files directly inside a folder, with their last-modified time. */
export async function listFolder(folder: string): Promise<{ name: string; updatedAt: string }[]> {
  if (!supabaseMode()) {
    const prefix = `${folder}/`;
    return [...demoFiles().entries()]
      .filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes("/"))
      .map(([k, v]) => ({ name: k.slice(prefix.length), updatedAt: v.at ?? "" }));
  }
  const { data, error } = await supabaseAdmin().storage.from(BUCKET).list(folder, { limit: 100 });
  if (error || !data) return [];
  return data.filter((f) => f.id).map((f) => ({ name: f.name, updatedAt: f.updated_at ?? f.created_at ?? "" }));
}
