"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getRepo } from "@/lib/server";
import { getServiceStore, requireStaff } from "@/lib/session";
import { createStudent360Repo } from "@/lib/student360";
import { ALLOWED_TYPES, MAX_UPLOAD_BYTES, putFile, safeFileName } from "@/lib/storage";

/**
 * Staff side of the student's Resume Library (the same list the student keeps in the portal): each resume has a
 * name, a domain (RTL, GLS, DV …) and a version (v1, v2 …).
 */
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const done = (id: string, msg: string, ok = true): never =>
  redirect(`/students/${id}?tab=resumes&${ok ? "saved" : "error"}=${encodeURIComponent(msg)}#resumes`);
const lib = () => createStudent360Repo(getServiceStore());
const same = (a?: string | null, b?: string | null) => (a ?? "").trim().replace(/\s+/g, " ").toLowerCase() === (b ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export async function addStudentResumeAction(studentId: string, form: FormData) {
  await requireStaff();
  const title = str(form, "title").slice(0, 80);
  if (title.length < 2) done(studentId, "Give the resume a name.", false);
  const picked = str(form, "domain");
  const domain = (picked === "Other" ? str(form, "domain_other") : picked).slice(0, 60);
  if (!domain || domain.length < 2) done(studentId, "Choose the domain (RTL, GLS, DV …).", false);
  const version = (str(form, "version") || "v1").slice(0, 20);
  const mine = await lib().resumes(studentId);
  if (mine.some((r) => same(r.title, title) && same(r.domain, domain) && same(r.version, version))) {
    const top = Math.max(1, ...mine.filter((r) => same(r.title, title) && same(r.domain, domain)).map((r) => Number(/(\d+)/.exec(r.version)?.[1] ?? 1)));
    done(studentId, `"${title}" for ${domain} is already there as ${version}. Use v${top + 1} for an updated copy.`, false);
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) done(studentId, "Choose the resume file.", false);
  const f = file as File;
  if (f.size > MAX_UPLOAD_BYTES) done(studentId, "Files must be 5 MB or smaller.", false);
  if (!ALLOWED_TYPES[f.type]) done(studentId, "Upload a PDF or Word file.", false);
  const path = `${studentId}/resume/${Date.now()}-${safeFileName(f.name)}`;
  await putFile(path, f);
  const doc = await (await getRepo()).addDocument(studentId, "resume", path);
  await lib().addResume({ student_id: studentId, title, domain, version, document_id: doc?.id ?? null });
  revalidatePath(`/students/${studentId}`);
  done(studentId, "Resume added to the library.");
}

/** A resume file that came in without library details (older uploads): give it a name, domain and version. */
export async function tagResumeAction(studentId: string, documentId: string, form: FormData) {
  await requireStaff();
  const title = str(form, "title").slice(0, 80) || "Resume";
  const domain = str(form, "domain").slice(0, 60);
  const version = (str(form, "version") || "v1").slice(0, 20);
  if (!domain) done(studentId, "Choose the domain for that resume.", false);
  const mine = await lib().resumes(studentId);
  if (mine.some((r) => same(r.title, title) && same(r.domain, domain) && same(r.version, version)))
    done(studentId, `"${title}" for ${domain} ${version} is already in the library: use the next version.`, false);
  await lib().addResume({ student_id: studentId, title, domain, version, document_id: documentId });
  revalidatePath(`/students/${studentId}`);
  done(studentId, "Resume added to the library.");
}

export async function setStudentDefaultResumeAction(studentId: string, id: string) {
  await requireStaff();
  await lib().setDefaultResume(studentId, id);
  revalidatePath(`/students/${studentId}`);
  done(studentId, "Default resume updated.");
}
