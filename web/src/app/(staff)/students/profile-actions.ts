"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createProfileRepo, parseProfileForm } from "@/lib/profile";
import { getRepo } from "@/lib/server";
import { getStore, requireStaff } from "@/lib/session";
import type { ApplicationStatus, MasterCategory, Student } from "@/lib/types";
import { todayISO } from "@/lib/format";
import { freezeIfPlaced } from "@/lib/placement-freeze";

export type ProfileResult = { ok: boolean; message: string } | null;
const CATEGORIES: MasterCategory[] = ["board", "university", "stream", "contact_position", "validity_months", "designation"];

/** Office edit of the full profile. */
export async function saveProfileAction(id: string, _: ProfileResult, form: FormData): Promise<ProfileResult> {
  await requireStaff();
  const repo = await getRepo();
  const [current] = await (await getStore()).select<Student>("students", { eq: { id } });
  if (!current) return { ok: false, message: "Student not found" };
  try {
    const { patch, education, refs, contacts } = parseProfileForm(form, "staff", current);
    const { emailTakenMessage, studentWithEmail } = await import("@/lib/unique-email");
    const other = patch.email ? await studentWithEmail(await getStore(), patch.email, id) : null;
    if (other) return { ok: false, message: emailTakenMessage(patch.email!, other) };
    const { referenceConflict } = await import("@/lib/reference-check");
    const refIssue = await referenceConflict(await getStore(), id, patch.extra?.academic_refs, true);
    if (refIssue) return { ok: false, message: refIssue };
    await repo.updateStudent(id, patch);
    await repo.replaceEducation(id, education);
    if (refs) await repo.setExternalRefs(id, refs);
    // Recorded-video learning: videos completed per topic (never more than the topic has).
    if (form.has("lp.present")) {
      const db = await getStore();
      const mods = await db.select<{ id: string; total_videos: number }>("course_modules");
      const rows = [...form.keys()].map((k) => k.match(/^lp\.([\w-]+)\.done$/)?.[1]).filter(Boolean).map((mid) => {
        const total = Number(mods.find((m) => m.id === mid)?.total_videos ?? 0);
        const done = Math.max(0, Math.min(total || Infinity, Math.round(Number(form.get(`lp.${mid}.done`)) || 0)));
        return { student_id: id, module_id: mid!, videos_done: done, updated_at: new Date().toISOString() };
      });
      if (rows.length) await db.upsert("module_progress", rows, "student_id,module_id");
    }
    // Lead ID: link the chosen lead to this student (and unlink a lead that was linked before).
    if (form.has("lead_id")) {
      const db = await getStore();
      const leadId = String(form.get("lead_id") ?? "");
      const linked = await db.select<{ id: string }>("leads", { eq: { student_id: id } });
      for (const l of linked) if (l.id !== leadId) await db.update("leads", { id: l.id }, { student_id: null });
      if (leadId && !linked.some((l) => l.id === leadId)) await db.update("leads", { id: leadId }, { student_id: id });
    }
    const collegeId = (patch.category ?? current.category) === "college" ? (patch.college_id ?? current.college_id) : null;
    if (collegeId) await createProfileRepo(await getStore()).saveCollegeContacts(collegeId, contacts);
    // Corporate student: the HR named on the Corporate details card goes to the HR master (once per company and mobile / email).
    const co = patch.extra?.corporate;
    if ((patch.category ?? current.category) === "corporate" && co?.hr_name) {
      const db = await getStore();
      const clientId = patch.client_id ?? current.client_id;
      const [client] = clientId ? await db.select<{ name: string }>("clients", { eq: { id: clientId } }) : [];
      const company = client?.name ?? "";
      const contact = (co.hr_contact ?? "").trim();
      const email = contact.includes("@") ? contact : undefined;
      const phone = email ? undefined : contact || undefined;
      const known = await db.select<{ full_name?: string | null; email?: string | null; phone?: string | null; current_company?: string | null }>("hr_contacts");
      const dup = known.some((k) => (k.current_company ?? "").toLowerCase() === company.toLowerCase()
        && ((email && k.email === email) || (phone && k.phone === phone) || (k.full_name ?? "").trim().toLowerCase() === co.hr_name!.trim().toLowerCase()));
      if (!dup) await repo.save("hr_contacts", { full_name: co.hr_name.trim(), designation: "HR", email, phone, current_company: company || undefined, company_type: "Corporate training client" });
    }
    // A placed student's placement is frozen, whatever the eligibility box says.
    await freezeIfPlaced(await getStore(), id);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not save" };
  }
  revalidatePath("/", "layout");
  redirect(`/students/${id}?saved=1`);
}

export async function addMasterOptionAction(category: MasterCategory, value: string): Promise<{ ok: boolean; value?: string; message?: string }> {
  await requireStaff();
  if (!CATEGORIES.includes(category)) return { ok: false, message: "Unknown list" };
  try {
    const v = await createProfileRepo(await getStore()).addOption(category, value);
    revalidatePath("/", "layout");
    return { ok: true, value: v };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not add" };
  }
}

export async function removeMasterOptionAction(category: MasterCategory, value: string): Promise<{ ok: boolean }> {
  const me = await requireStaff();
  if (me.role !== "super_admin" && me.role !== "admin") return { ok: false };
  if (!CATEGORIES.includes(category)) return { ok: false };
  await createProfileRepo(await getStore()).removeOption(category, value);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveApplicationAction(studentId: string, form: FormData) {
  await requireStaff();
  const g = (k: string) => String(form.get(k) ?? "").trim();
  if (!g("company")) throw new Error("Company is required");
  await createProfileRepo(await getStore()).saveApplication({
    id: g("id") || undefined,
    student_id: studentId,
    company: g("company"),
    role: g("role") || null,
    applied_on: g("applied_on") || todayISO(),
    rounds: Number(g("rounds") || 0),
    status: (g("status") || "applied") as ApplicationStatus,
    package: g("package") || null,
    doj: g("doj") || null,
    hr_name: g("hr_name") || null,
    hr_email: g("hr_email") || null,
    job_location: g("job_location") || null,
  });
  // Placed → placement frozen (no further drives).
  await freezeIfPlaced(await getStore(), studentId);
  revalidatePath(`/students/${studentId}`);
}

export async function removeApplicationAction(studentId: string, id: string) {
  await requireStaff();
  await createProfileRepo(await getStore()).removeApplication(id);
  revalidatePath(`/students/${studentId}`);
}

export async function addNoteAction(studentId: string, form: FormData) {
  const me = await requireStaff();
  const note = String(form.get("note") ?? "").trim();
  if (note.length < 2) return;
  await createProfileRepo(await getStore()).addNote(studentId, note, me.name);
  revalidatePath(`/students/${studentId}`);
}

export async function verifyProfileAction(studentId: string) {
  const me = await requireStaff();
  const [st] = await (await getStore()).select<Student>("students", { eq: { id: studentId } });
  const { socialDone } = await import("@/lib/social");
  // Enrollment isn't complete until the student has followed every official MasterVLSI social page.
  if (!socialDone(st?.extra)) redirect(`/students/${studentId}?error=${encodeURIComponent("Can't verify yet: the student hasn't followed all MasterVLSI social media pages (step 1 in their portal profile).")}`);
  await (await getRepo()).updateStudent(studentId, { profile_verified_by: me.name, profile_verified_at: new Date().toISOString() });
  revalidatePath(`/students/${studentId}`);
}

/** Inline "Master Data" edit on the profile: branch, course, batch, training mode and validity. */
export async function saveMasterDataAction(id: string, form: FormData) {
  await requireStaff();
  const [cur] = await (await getStore()).select<Student>("students", { eq: { id } });
  if (!cur) throw new Error("Student not found");
  const g = (k: string) => String(form.get(k) ?? "").trim();
  const mode = g("training_mode");
  const months = Number(g("validity_months")) || null;
  const extra = { ...(cur.extra ?? {}) };
  const patch: Partial<Student> = {
    branch_id: g("branch_id") || null,
    course_id: g("course_id") || cur.course_id,
    batch_id: g("batch_id") || null,
    training_mode: mode === "online" || mode === "offline" || mode === "hybrid" ? mode : cur.training_mode,
  };
  if (months && months !== extra.validity_months) {
    extra.validity_months = months;
    patch.extra = extra;
    // Valid until = joining date + validity + any complementary months.
    if (cur.admission_date) {
      const { addMonths } = await import("@/lib/format");
      patch.validity_end = addMonths(cur.admission_date, months + Number(extra.complementary_months ?? 0) + Number(extra.renewed_months ?? 0));
    }
  }
  await (await getRepo()).updateStudent(id, patch);
  revalidatePath(`/students/${id}`);
  redirect(`/students/${id}?saved=master#overview`);
}

/** Remove a college or company from the master — only when no student is linked to it. */
export async function removeOrgAction(kind: "college" | "client", id: string): Promise<{ ok: boolean; message: string }> {
  const me = await requireStaff();
  if (me.role !== "super_admin" && me.role !== "admin") return { ok: false, message: "Only admins can remove entries." };
  const db = await getStore();
  const linked = await db.select<Student>("students", { eq: { [kind === "college" ? "college_id" : "client_id"]: id } });
  if (linked.length) return { ok: false, message: `Can't remove: ${linked.length} student(s) are linked to it.` };
  await db.remove(kind === "college" ? "colleges" : "clients", { id });
  revalidatePath("/", "layout");
  return { ok: true, message: "Removed." };
}

/** Upload the office video catalogue (CSV: Topic, Title, Date) for a course; topics become course modules with their video counts. */
export async function uploadCatalogueAction(courseId: string, studentId: string, form: FormData) {
  await requireStaff();
  const back = (k: "saved" | "error", m: string): never => redirect(`/students/${studentId}?tab=training&${k}=${encodeURIComponent(m)}`);
  const file = form.get("catalogue");
  if (!(file instanceof File) || !file.size) back("error", "Choose the catalogue CSV file.");
  if ((file as File).size > 2 * 1024 * 1024) back("error", "The CSV must be 2 MB or smaller.");
  const { parseCatalogue, saveCatalogue } = await import("@/lib/catalogue");
  let msg = "";
  try {
    const c = parseCatalogue(await (file as File).text());
    await saveCatalogue(courseId, c);
    const db = await getStore();
    const mods = await db.select<{ id: string; name: string; seq: number; total_videos: number }>("course_modules", { eq: { course_id: courseId } });
    let seq = Math.max(0, ...mods.map((m) => m.seq));
    for (const t of c.topics) {
      const m = mods.find((x) => x.name.trim().toLowerCase() === t.topic.toLowerCase());
      if (m) { if (m.total_videos !== t.total) await db.update("course_modules", { id: m.id }, { total_videos: t.total }); }
      else await db.insert("course_modules", [{ course_id: courseId, seq: ++seq, name: t.topic, total_videos: t.total }]);
    }
    msg = `Catalogue uploaded: ${c.videos} videos in ${c.topics.length} topics.`;
    // The file also says which videos this student has completed → fill Completed and the student's dates per topic.
    if (c.progress) {
      const all = await db.select<{ id: string; name: string; total_videos: number }>("course_modules", { eq: { course_id: courseId } });
      const now = new Date().toISOString();
      const rows: { student_id: string; module_id: string; videos_done: number; updated_at: string }[] = [];
      const [st] = await db.select<{ extra: Record<string, unknown> | null }>("students", { eq: { id: studentId } });
      const dates = { ...((st?.extra?.learning_dates as Record<string, { start?: string; end?: string }>) ?? {}) };
      let done = 0;
      for (const p of c.progress) {
        const m = all.find((x) => x.name.trim().toLowerCase() === p.topic.toLowerCase());
        if (!m) continue;
        const n = Math.min(p.done, Number(m.total_videos) || p.done);
        done += n;
        rows.push({ student_id: studentId, module_id: m.id, videos_done: n, updated_at: now });
        if (p.start || p.end) dates[m.id] = { ...dates[m.id], ...(p.start ? { start: p.start } : {}), ...(p.end ? { end: p.end } : {}) };
      }
      if (rows.length) await db.upsert("module_progress", rows, "student_id,module_id");
      if (st) await db.update("students", { id: studentId }, { extra: { ...(st.extra ?? {}), learning_dates: dates } });
      msg += ` This student has completed ${done} of ${c.videos} videos (${Math.round((100 * done) / c.videos)}%).`;
    }
  } catch (e) {
    back("error", e instanceof Error ? e.message : "Could not read the catalogue");
  }
  revalidatePath("/", "layout");
  back("saved", msg);
}
