import "server-only";
import type { Repo } from "./repo";
import { ALLOWED_TYPES, MAX_UPLOAD_BYTES, contentTypeFor, fileExists, putFile, safeFileName, signedUploadUrl } from "./storage";
import { DOC_KINDS } from "./types";

export type UploadResult = { ok: true } | { ok: false; message: string };

/** Validates and stores one uploaded file for a student. Callers check permissions first. */
export type StageResult = { ok: true; path: string; url: string | null } | { ok: false; message: string };

const checkFile = (kind: string, allowedKinds: string[], size: number, type: string) =>
  !allowedKinds.includes(kind) ? "Choose a document type."
    : size === 0 ? "Choose a file to upload."
    : size > MAX_UPLOAD_BYTES ? "Files must be 5 MB or smaller."
    : !ALLOWED_TYPES[type] ? "Upload a PDF, JPG, PNG, WEBP or Word file."
    : kind === "photo" && !PHOTO_TYPES.includes(type) ? PHOTO_ONLY
    : null;
/** The photo goes on the ID card and visiting card, so only an image is accepted (for staff and students alike). */
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_ONLY = "The photo must be a JPG or PNG image — PDF and Word files can't be used as a photo.";

/**
 * Step 1 of a direct upload: checks the file's details and returns where to put it and a one-time upload link,
 * so the browser sends the file straight to storage. url is null in demo mode (send the file with the form).
 * Callers check permissions first.
 */
export async function stageStudentDocument(studentId: string, kind: string, name: string, size: number, type: string, allowedKinds = Object.keys(DOC_KINDS)): Promise<StageResult> {
  const bad = checkFile(kind, allowedKinds, size, type);
  if (bad) return { ok: false, message: bad };
  const path = `${studentId}/${kind}/${Date.now()}-${safeFileName(name)}`;
  try {
    return { ok: true, path, url: await signedUploadUrl(path) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Upload failed" };
  }
}

export async function uploadStudentDocument(repo: Repo, studentId: string, form: FormData, allowedKinds = Object.keys(DOC_KINDS)): Promise<UploadResult> {
  const kind = String(form.get("kind") ?? "");
  // Step 2 of a direct upload: the browser already put the file in storage; record it.
  const staged = String(form.get("staged") ?? "");
  if (staged) {
    if (!allowedKinds.includes(kind) || !staged.startsWith(`${studentId}/${kind}/`) || staged.includes("..")) return { ok: false, message: "Upload failed. Please try again." };
    try {
      if (!(await fileExists(staged))) return { ok: false, message: "The file didn't reach storage. Please try again." };
      await repo.addDocument(studentId, kind, staged);
      return { ok: true };
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : "Upload failed" };
    }
  }
  const file = form.get("file");
  if (!allowedKinds.includes(kind)) return { ok: false, message: "Choose a document type." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose a file to upload." };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, message: "Files must be 5 MB or smaller." };
  // Some Windows setups send no type for .jpg / .pdf files; work it out from the name.
  const type = ALLOWED_TYPES[file.type] ? file.type : contentTypeFor(file.name.replace(/\.jpeg$/i, ".jpg"));
  if (!ALLOWED_TYPES[type]) return { ok: false, message: "Upload a PDF, JPG, PNG, WEBP or Word file." };
  if (kind === "photo" && !PHOTO_TYPES.includes(type)) return { ok: false, message: PHOTO_ONLY };
  const path = `${studentId}/${kind}/${Date.now()}-${safeFileName(file.name)}`;
  try {
    await putFile(path, file.type === type ? file : new File([file], file.name, { type }));
    await repo.addDocument(studentId, kind, path);
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Upload failed" };
  }
}
