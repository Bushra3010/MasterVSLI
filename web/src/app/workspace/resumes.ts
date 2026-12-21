"use server";

import { getServiceStore, getSession } from "@/lib/session";
import { deviceHeld } from "@/lib/device-held";
import { deleteFile } from "@/lib/storage";
import type { Student } from "@/lib/types";
import type { Row } from "./model";
import { read } from "./store";

/** A student removes or locks their own resume. Once locked, only the office can unlock or remove it. */
export async function changeResume(op: string, id: string) {
  const session = await getSession();
  const student = session?.role === "student";
  if (!session || (!student && !["staff", "admin", "super_admin"].includes(session.role)))
    return { error: "Sign in again." };
  if (typeof id !== "string" || !["remove", "lock", "unlock"].includes(op) || (student && op === "unlock"))
    return { error: "This change is not allowed." };
  if (student && (!session.studentId || (await deviceHeld(session.studentId))))
    return { error: "Your account is on hold. Contact the office." };
  const db = getServiceStore();
  const [doc] = await db.select<Row>("student_documents", { eq: { id }, limit: 1 });
  if (!doc || doc.kind !== "resume" || (student && doc.student_id !== session.studentId))
    return { error: "Resume not found. Reload the page." };
  const [owner] = await db.select<Student>("students", { eq: { id: doc.student_id }, limit: 1 });
  if (!owner) return { error: "Student not found." };
  const locked = ((owner.extra as Row | null)?.locked_resumes ?? []) as string[];
  if (op === "remove") {
    if (student && locked.includes(id)) return { error: "This resume is locked. Only the office can remove it." };
    const { payload } = await read(session.demo);
    const used = (payload.sharedDrives || []).find(
      (x: Row) => x.responses?.[owner.id]?.resumeId === id && x.responses[owner.id].value === "Interested",
    );
    if (used) return { error: "This resume was sent for a placement drive" + (used.Company ? " (" + used.Company + ")" : "") + ", so it cannot be removed." };
    await db.remove("student_resumes", { document_id: id, student_id: owner.id });
    await db.remove("student_documents", { id, student_id: owner.id });
    await deleteFile(doc.storage_path).catch(() => {});
  }
  const next = op === "lock" ? [...new Set([...locked, id])] : locked.filter((x) => x !== id);
  if (next.length !== locked.length)
    await db.update<Student>("students", { id: owner.id }, {
      extra: { ...owner.extra, locked_resumes: next },
      updated_at: new Date().toISOString(),
    } as Partial<Student>);
  return { op, id };
}
