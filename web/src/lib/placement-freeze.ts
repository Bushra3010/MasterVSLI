import type { Store } from "@/lib/store/types";
import type { Student } from "@/lib/types";
import type { StudentApplication, StudentExtra } from "@/lib/types-profile";

/** Where a placed student was placed, or null when they aren't placed. */
export function placedAt(student: Pick<Student, "extra"> | null | undefined, applications: Pick<StudentApplication, "status" | "company">[] = []): string | null {
  // A super admin reopened placement: the placements recorded up to then no longer close it (a new one does).
  const x = student?.extra as StudentExtra | null | undefined;
  const count = applications.filter((a) => a.status === "placed").length + (x?.placement?.status && /^placed$/i.test(x.placement.status) ? 1 : 0);
  if (x?.placement_reopen && count <= x.placement_reopen.placed_count) return null;
  const app = applications.find((a) => a.status === "placed");
  if (app) return app.company || "a company";
  const p = (student?.extra as StudentExtra | null | undefined)?.placement;
  if (p?.status && /^placed$/i.test(p.status)) return p.company || "a company";
  return null;
}

/**
 * Once a student is placed, their placement is frozen: they stop being eligible and their placement channel is
 * switched off, so they can't answer further drives. Returns the company when frozen.
 */
export async function freezeIfPlaced(db: Store, studentId: string): Promise<string | null> {
  const [[student], apps] = await Promise.all([
    db.select<Student>("students", { eq: { id: studentId } }),
    db.select<StudentApplication>("student_applications", { eq: { student_id: studentId } }),
  ]);
  const company = placedAt(student, apps);
  if (!student || !company) return null;
  await Promise.all([
    student.placement_eligible ? db.update<Student>("students", { id: studentId }, { placement_eligible: false }) : null,
    db.update("student_access", { student_id: studentId, channel: "placement" }, { enabled: false }),
  ]);
  return company;
}
