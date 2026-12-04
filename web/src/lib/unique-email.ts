import type { Store } from "./store/types";

/**
 * Another student already using this email (case and spaces ignored), or null. One email belongs to one student:
 * the portal login is made from it, so two records sharing it could let one student see or act as the other.
 */
export async function studentWithEmail(db: Store, email: string | null | undefined, exceptId?: string) {
  const e = (email ?? "").trim();
  if (!e) return null;
  const rows = await db.select<{ id: string; full_name: string; enrollment_no: string }>("students", { ieq: { email: e }, limit: 5 });
  return rows.find((r) => r.id !== exceptId) ?? null;
}

export const emailTakenMessage = (email: string, other: { full_name: string; enrollment_no: string }) =>
  `The email ${email.trim()} is already used by ${other.full_name} (${other.enrollment_no}). Each student needs their own email.`;
