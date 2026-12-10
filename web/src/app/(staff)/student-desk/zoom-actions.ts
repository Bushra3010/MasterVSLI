"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setRegistrantStatus, syncRegistrants } from "@/lib/integrations/zoom-registrants";
import { importZoomAttendance } from "@/lib/integrations/attendance-import";
import { getRepo } from "@/lib/server";
import { getStore, requireStaff } from "@/lib/session";
import type { AccessRow, Student, TrainingMode } from "@/lib/types";

const back = (view: string, key: "saved" | "error", msg: string): never => redirect(`/student-desk?tab=zoom&view=${view}&${key}=${encodeURIComponent(msg)}`);

/** "Sync with Zoom now": approve admitted active students, deny on hold / validity completed. */
export async function syncZoomAction() {
  await requireStaff();
  let msg = "";
  try {
    const r = await syncRegistrants(await getStore());
    msg = `Synced with Zoom: ${r.approved} approved, ${r.denied} denied, ${r.waiting} not in admissions (waiting for you).`;
  } catch (e) {
    back("pending", "error", e instanceof Error ? e.message : "Could not reach Zoom");
  }
  revalidatePath("/student-desk");
  back("pending", "saved", msg);
}

/** Approve or deny one registrant by hand (e.g. someone whose Zoom email differs from the admission form). */
export async function decideZoomAction(id: string, email: string, action: "approve" | "deny", view: string) {
  await requireStaff();
  try {
    await setRegistrantStatus(action, [{ id, email }]);
  } catch (e) {
    back(view, "error", e instanceof Error ? e.message : "Could not reach Zoom");
  }
  revalidatePath("/student-desk");
  back(view, "saved", `${email} ${action === "approve" ? "approved" : "denied"} in Zoom.`);
}

/**
 * "Add Zoom students to admissions": ticked people are admitted (one bulk insert) with their Zoom email; a row with an
 * enrolment no. links the email to that existing student instead. Then registrations are synced and recent class
 * attendance re-imported (14 days), so the new students' past classes count too.
 */
export async function importZoomStudentsAction(fd: FormData) {
  await requireStaff();
  const db = await getStore();
  const repo = await getRepo();
  const str = (k: string) => String(fd.get(k) ?? "").trim();
  const course_id = str("course_id");
  const admission_date = str("admission_date");
  const mode = str("training_mode");
  const training_mode: TrainingMode = mode === "offline" || mode === "hybrid" ? mode : "online";
  const count = Math.min(1000, Number(str("count")) || 0);
  const picked = new Set(fd.getAll("pick").map(String));
  const students = await db.select<Student>("students");
  const byEnrol = new Map(students.map((s) => [s.enrollment_no.toLowerCase(), s]));
  const known = new Set(students.map((s) => (s.email ?? "").toLowerCase()).filter(Boolean));
  const links: { student: Student; email: string }[] = [];
  const admit: { full_name: string; email: string }[] = [];
  const bad: string[] = [];
  for (let i = 0; i < count; i++) {
    const email = str(`email_${i}`).toLowerCase();
    if (!email) continue;
    const link = str(`link_${i}`).split(/\s/)[0].toLowerCase();
    if (link) {
      const st = byEnrol.get(link) ?? byEnrol.get(`mvl${link.replace(/\D/g, "")}`);
      if (st) links.push({ student: st, email }); else bad.push(link);
    } else if (picked.has(String(i)) && !known.has(email)) {
      admit.push({ full_name: str(`name_${i}`) || email.split("@")[0], email });
      known.add(email);
    }
  }
  if (bad.length) back("import", "error", `Enrolment no. not found: ${bad.join(", ")}. Nothing was saved.`);
  if (admit.length && !course_id) back("import", "error", "Choose the course for the new admissions.");
  if (!admit.length && !links.length) back("import", "error", "Tick at least one person, or enter an enrolment no. to link.");
  let msg = "";
  try {
    const added = await repo.createStudentsBulk(admit.map((a) => ({ ...a, course_id, training_mode, admission_date: admission_date || new Date().toISOString().slice(0, 10), total_fee: 0, allocations: [], lead_source: "Zoom import" })));
    for (const l of links) await db.update<AccessRow>("student_access", { student_id: l.student.id, channel: "zoom" }, { external_ref: l.email });
    msg = `${added.length} student(s) added to admissions${added.length ? ` (${added[0].enrollment_no}${added.length > 1 ? ` – ${added[added.length - 1].enrollment_no}` : ""})` : ""}, ${links.length} Zoom email(s) linked to existing students.`;
  } catch (e) {
    back("import", "error", e instanceof Error ? e.message : "Could not save");
  }
  // Best effort: the 10-minute job does both anyway.
  const sync = await syncRegistrants(db).catch(() => null);
  const att = await importZoomAttendance(db, repo, 14).catch(() => null);
  if (sync) msg += ` Zoom: ${sync.approved} registration(s) approved.`;
  if (att) msg += ` ${att.saved} attendance record(s) saved from the last 14 days.`;
  revalidatePath("/student-desk");
  revalidatePath("/students");
  revalidatePath("/attendance");
  back("import", "saved", msg);
}
