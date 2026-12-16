import type { AccessRow, Student } from "../types";

export function zoomEmailIndex(students: Student[], access: AccessRow[]) {
  const index = new Map<string, string | null>();
  const add = (email: string | null | undefined, id: string) => {
    const key = email?.trim().toLowerCase();
    if (!key || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(key)) return;
    index.set(key, index.has(key) && index.get(key) !== id ? null : id);
  };
  for (const a of access) if (a.channel === "zoom" || !a.channel) add(a.external_ref, a.student_id);
  for (const s of students) {
    add(s.email, s.id);
    if (s.profile_verified_at) add(s.alt_email, s.id);
  }
  return index;
}
