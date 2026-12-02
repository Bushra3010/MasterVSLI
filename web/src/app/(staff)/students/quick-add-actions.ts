"use server";

import { revalidatePath } from "next/cache";
import { getRepo } from "@/lib/server";
import { getStore, isAdmin, requireStaff } from "@/lib/session";
import type { Batch, Branch, College, Course, Lead, Staff, Student } from "@/lib/types";

/** Result of adding a new entry to a dropdown's list from a form ("+" next to the dropdown). */
export type QuickAddResult = { ok: boolean; value?: string; label?: string; message?: string };
/** `counsellor` adds a staff member who takes leads (marked as a counsellor) and returns their name, as lead allocation uses names. */
export type QuickAddKind = "course" | "batch" | "branch" | "staff" | "counsellor" | "college";

const clean = (s: string) => s.trim().replace(/\s+/g, " ").slice(0, 120);

/**
 * Adds a course, batch, branch or staff member by name and returns its id, so the dropdown can select it at once.
 * An existing entry with the same name is reused instead of creating a duplicate. Other details are filled in later
 * in Course & Batch Management / Staff & HR.
 */
export async function quickAddAction(kind: QuickAddKind, rawName: string, courseId?: string): Promise<QuickAddResult> {
  await requireStaff();
  const name = clean(rawName);
  if (name.length < 2) return { ok: false, message: "Enter a name (at least 2 characters)." };
  const repo = await getRepo();
  const db = await getStore();
  const same = (x?: string | null) => (x ?? "").trim().toLowerCase() === name.toLowerCase();
  try {
    if (kind === "course") {
      const courses = await repo.courses();
      const found = courses.find((c) => same(c.name) || same(c.code));
      if (found) return { ok: true, value: found.id, label: found.name };
      // Code from the initials, e.g. "Analog Layout" → AL; numbered if already used.
      const base = name.split(" ").map((w) => w[0]).join("").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6) || "CRS";
      let code = base;
      for (let n = 2; courses.some((c) => c.code.toUpperCase() === code); n++) code = `${base}${n}`;
      const [row] = await db.insert<Course>("courses", [{ code, name, duration_months: 6, validity_months: 6, fee: 0 }]);
      revalidatePath("/", "layout");
      return { ok: true, value: row?.id, label: name };
    }
    if (kind === "batch") {
      if (!courseId) return { ok: false, message: "Choose the course first." };
      const found = (await repo.batches()).find((b) => b.course_id === courseId && same(b.name));
      if (found) return { ok: true, value: found.id, label: found.name };
      const [row] = await db.insert<Batch>("batches", [{ course_id: courseId, name, mode: "hybrid" }]);
      revalidatePath("/", "layout");
      return { ok: true, value: row?.id, label: name };
    }
    if (kind === "college") {
      const found = (await repo.list<College>("colleges")).find((c) => same(c.name));
      if (found) return { ok: true, value: found.id, label: found.name };
      const [row] = await db.insert<College>("colleges", [{ name, status: "prospect" }]);
      revalidatePath("/", "layout");
      return { ok: true, value: row?.id, label: name };
    }
    if (kind === "branch") {
      const found = (await repo.list<Branch>("branches")).find((b) => same(b.name));
      if (found) return { ok: true, value: found.id, label: found.name };
      const [row] = await db.insert<Branch>("branches", [{ name, company: "mastervlsi" }]);
      revalidatePath("/", "layout");
      return { ok: true, value: row?.id, label: name };
    }
    // Staff: the same employee-code rule as "Add staff member" in Staff & HR.
    const all = await repo.staff();
    const found = all.find((s) => same(s.full_name));
    const pick = (s: Staff) => (kind === "counsellor" ? { ok: true, value: s.full_name, label: s.full_name } : { ok: true, value: s.id, label: s.full_name });
    if (found) {
      // An existing person who doesn't take leads yet becomes a counsellor when added from a lead.
      if (kind === "counsellor" && (!found.counsellor || found.active === false)) await db.update<Staff>("staff", { id: found.id }, { counsellor: true, active: true });
      if (kind === "counsellor") revalidatePath("/", "layout");
      return pick(found);
    }
    const max = Math.max(0, ...all.map((s) => Number(s.employee_code?.match(/(\d+)$/)?.[1] ?? 0)));
    await repo.saveStaff({ full_name: name, employee_code: `MVE${String(max + 1).padStart(3, "0")}`, company: "mastervlsi" } as Parameters<typeof repo.saveStaff>[0]);
    const added = (await repo.staff()).find((s) => same(s.full_name));
    if (added && kind === "counsellor") await db.update<Staff>("staff", { id: added.id }, { counsellor: true, active: true });
    revalidatePath("/", "layout");
    return added ? pick(added) : { ok: false, message: "Could not add the staff member." };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not add" };
  }
}

/**
 * "−" next to a dropdown: removes the chosen entry from its list. Admins only.
 * A course, batch, branch or college is deleted only when nothing uses it; a person is deactivated (never deleted), so
 * every lead, task and record they worked on keeps their name.
 */
export async function quickRemoveAction(kind: QuickAddKind, value: string): Promise<QuickAddResult> {
  const me = await requireStaff();
  if (!isAdmin(me)) return { ok: false, message: "Only admins can remove entries from a list." };
  if (!value) return { ok: false, message: "Choose the entry to remove." };
  const db = await getStore();
  const inUse = (n: number, what: string) => ({ ok: false, message: `Can't remove: ${n} ${what}${n === 1 ? "" : "s"} still use${n === 1 ? "s" : ""} it. Change ${n === 1 ? "it" : "them"} first.` });
  try {
    if (kind === "staff" || kind === "counsellor") {
      const staff = await db.select<Staff>("staff");
      const s = staff.find((x) => (kind === "counsellor" ? x.full_name === value : x.id === value));
      if (!s) return { ok: false, message: "Person not found." };
      await db.update<Staff>("staff", { id: s.id }, kind === "counsellor" ? { counsellor: false, active: false } : { active: false });
      revalidatePath("/", "layout");
      return { ok: true, value, label: `${s.full_name} deactivated (history kept).` };
    }
    const students = await db.select<Student>("students");
    if (kind === "course") {
      const [batches, leads] = await Promise.all([db.select<Batch>("batches", { eq: { course_id: value } }), db.select<Lead>("leads")]);
      const course = (await db.select<Course>("courses", { eq: { id: value } }))[0];
      const n = students.filter((x) => x.course_id === value).length;
      if (n) return inUse(n, "student");
      if (batches.length) return inUse(batches.length, "batch");
      if (course && leads.some((l) => l.course_code === course.code)) return inUse(leads.filter((l) => l.course_code === course.code).length, "lead");
      await db.remove("courses", { id: value });
    } else if (kind === "batch") {
      const n = students.filter((x) => x.batch_id === value).length;
      if (n) return inUse(n, "student");
      await db.remove("batches", { id: value });
    } else if (kind === "branch") {
      const n = students.filter((x) => x.branch_id === value).length;
      if (n) return inUse(n, "student");
      const staff = (await db.select<Staff>("staff")).filter((x) => (x as Staff & { branch_id?: string | null }).branch_id === value).length;
      if (staff) return inUse(staff, "staff member");
      await db.remove("branches", { id: value });
    } else if (kind === "college") {
      const n = students.filter((x) => x.college_id === value).length;
      if (n) return inUse(n, "student");
      await db.remove("colleges", { id: value });
    }
    revalidatePath("/", "layout");
    return { ok: true, value };
  } catch (e) {
    // e.g. contacts, MoUs or drives still linked in the database.
    return { ok: false, message: `Can't remove: it is still linked to other records (${e instanceof Error ? e.message.slice(0, 120) : "in use"}).` };
  }
}
