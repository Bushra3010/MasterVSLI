import type { Store } from "./store/types";
import type { AcademicRefRow, StudentExtra } from "./types-profile";

/**
 * Academic references (BGV) checked against every other record:
 *  - a reference's mobile or email may not belong to any registered student (a classmate's number given as a professor);
 *  - one mobile or email belongs to one professor: if another student listed it for a different faculty name, it is refused;
 *  - none may be the student's own mobile or email.
 * The same professor given by several students (same name with the same mobile / email) is normal and allowed.
 * Two professors may share a name (two "Shashwat Das"), so names alone never block — mobile and email decide.
 */

type Row = { id: string; full_name: string; enrollment_no: string; phone?: string | null; alt_phone?: string | null; email?: string | null; extra?: StudentExtra | null };

const TITLES = /\b(dr|prof|professor|mr|mrs|ms|miss|sir|madam|smt|shri|sri)\b\.?/g;
export const normName = (n?: string | null) => (n ?? "").toLowerCase().replace(TITLES, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const normPhone = (p?: string | null) => (p ?? "").replace(/\D/g, "").slice(-10);
const normEmail = (e?: string | null) => (e ?? "").trim().toLowerCase();
const isNA = (v?: string | null) => ["", "na", "n/a", "-"].includes((v ?? "").trim().toLowerCase());

async function others(db: Store, studentId: string) {
  return (await db.select<Row>("students")).filter((s) => s.id !== studentId);
}

/**
 * The first problem with these references, or null. `forStaff` names the other student; a student only sees
 * that the number / email is already in use, never whose it is.
 */
export async function referenceConflict(db: Store, studentId: string, refs: AcademicRefRow[] | undefined, forStaff = false): Promise<string | null> {
  const count: Record<string, number> = {};
  const list = (refs ?? []).filter((r) => r.level).map((r) => ({ r, n: (count[r.level!] = (count[r.level!] ?? 0) + 1) })).filter(({ r }) => r.phone || r.email);
  if (!list.length) return null;
  // (Two of the student's own references sharing a mobile / email is refused earlier, in parseProfileForm.)
  const all = await db.select<Row>("students");
  const me = all.find((x) => x.id === studentId);
  if (me) {
    const mine = [me.phone, me.alt_phone, me.extra?.whatsapp].map(normPhone).filter((x) => x.length === 10);
    for (const { r, n } of list) {
      const who = `Academic reference ${r.level} – ${n}`;
      if (!isNA(r.phone) && mine.includes(normPhone(r.phone))) return `${who}: ${r.phone} is your own mobile number. Give the professor's mobile number.`;
      if (!isNA(r.email) && normEmail(r.email) && normEmail(me.email) === normEmail(r.email)) return `${who}: ${r.email} is your own email. Give the professor's official email ID.`;
    }
  }
  const rest = all.filter((x) => x.id !== studentId);
  for (const { r, n } of list) {
    const who = `Academic reference ${r.level} – ${n}`;
    const p = isNA(r.phone) ? "" : normPhone(r.phone);
    const e = isNA(r.email) ? "" : normEmail(r.email);
    for (const s of rest) {
      const own = [s.phone, s.alt_phone, s.extra?.whatsapp].map(normPhone).filter((x) => x.length === 10);
      const whose = forStaff ? ` of ${s.full_name} (${s.enrollment_no})` : " of another registered student";
      if (p.length === 10 && own.includes(p)) return `${who}: the mobile ${r.phone} is the personal number${whose}, not a faculty member's. Give the professor's own mobile number.`;
      if (e && normEmail(s.email) === e) return `${who}: the email ${r.email} is the personal email${whose}, not a faculty member's. Give the professor's official email ID.`;
      for (const o of s.extra?.academic_refs ?? []) {
        if (!o.faculty) continue;
        const sameName = normName(o.faculty) === normName(r.faculty);
        if (sameName) continue; // the same professor, listed by another student too
        const by = forStaff ? ` by ${s.full_name} (${s.enrollment_no})` : " by another student";
        if (p.length === 10 && normPhone(o.phone) === p)
          return `${who}: the mobile ${r.phone} is already listed${by} for a different faculty member (${o.faculty}). Each professor has their own mobile — please check the number.`;
        if (e && normEmail(o.email) === e)
          return `${who}: the email ${r.email} is already listed${by} for a different faculty member (${o.faculty}). Each professor has their own email — please check it.`;
      }
    }
  }
  return null;
}

export type RefNote = { tone: "green" | "amber" | "red"; text: string };

/** What the office should know about each reference, for verification (same order as the student's references). */
export async function referenceNotes(db: Store, studentId: string, refs: AcademicRefRow[] | undefined): Promise<RefNote[][]> {
  const rest = await others(db, studentId);
  const all = refs ?? [];
  const count: Record<string, number> = {};
  const labels = all.map((r) => `${r.level} reference ${(count[r.level ?? ""] = (count[r.level ?? ""] ?? 0) + 1)}`);
  return all.map((r, idx) => {
    const notes: RefNote[] = [];
    const p = normPhone(r.phone), e = normEmail(r.email), n = normName(r.faculty);
    // Same name as another of this student's references: allowed (two professors can share a name), but verify.
    all.forEach((o, j) => {
      if (j !== idx && n && normName(o.faculty) === n)
        notes.push({ tone: "amber", text: `Same name as ${labels[j]} — verify these are two different professors (not an alternate number)` });
    });
    const student = rest.find((s) => [s.phone, s.alt_phone, s.extra?.whatsapp].map(normPhone).includes(p) && p.length === 10) ?? rest.find((s) => e && normEmail(s.email) === e);
    if (student) notes.push({ tone: "red", text: `Mobile / email belongs to student ${student.full_name} (${student.enrollment_no})` });
    let same = 0;
    const altNumbers = new Set<string>();
    for (const s of rest)
      for (const o of s.extra?.academic_refs ?? []) {
        const op = normPhone(o.phone), oe = normEmail(o.email), on = normName(o.faculty);
        const contactMatch = (p.length === 10 && op === p) || (!!e && oe === e);
        if (contactMatch && on !== n) notes.push({ tone: "red", text: `Same contact listed by ${s.full_name} for ${o.faculty}` });
        else if (contactMatch) same++;
        else if (on && on === n && normName(o.college) === normName(r.college) && (op !== p || oe !== e)) altNumbers.add([o.phone, o.email].filter(Boolean).join(" · "));
      }
    if (same) notes.push({ tone: "green", text: `Same professor given by ${same} other student${same > 1 ? "s" : ""}` });
    for (const a of altNumbers) notes.push({ tone: "amber", text: `Same name & college elsewhere with ${a} — verify it isn't an alternate number` });
    return notes;
  });
}
