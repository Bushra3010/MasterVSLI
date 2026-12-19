"use server";

import { getSession, getStore, isAdmin } from "@/lib/session";
import { getRepo } from "@/lib/server";
import type { Course } from "@/lib/types";

type Change = { op?: string; name?: string; months?: number };

/** Admins add or remove a course from the Course dropdown itself. */
export async function changeCourse(change: Change) {
  const session = await getSession();
  if (!isAdmin(session)) return { error: "Only an Admin can change courses." };
  const db = await getStore(),
    repo = await getRepo();
  const courses = await repo.courses();
  const names = (list: Course[]) => list.map((c) => c.name).sort();
  const name = String(change.name ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80)
    return { error: "Enter a course name.", courses: names(courses) };
  const existing = courses.find(
    (c) => c.name.toLowerCase() === name.toLowerCase(),
  );
  if (change.op === "add") {
    if (existing)
      return { error: "This course already exists.", courses: names(courses) };
    const months = Number(change.months);
    if (!Number.isInteger(months) || months < 1 || months > 60)
      return {
        error: "Enter the course duration in months (1 to 60).",
        courses: names(courses),
      };
    const taken = new Set(courses.map((c) => c.code.toUpperCase()));
    const base =
      (name.match(/[A-Za-z0-9]+/g) ?? [])
        .map((word) => word[0])
        .join("")
        .toUpperCase()
        .slice(0, 8) || "CRS";
    let code = base;
    for (let n = 2; taken.has(code); n++) code = base + n;
    await repo.saveCourse({
      code,
      name,
      duration_months: months,
      validity_months: months,
      fee: 0,
    });
  } else if (change.op === "remove") {
    if (!existing)
      return { error: "Course not found.", courses: names(courses) };
    const [students, batches] = await Promise.all([
      db.select("students", { eq: { course_id: existing.id }, limit: 1 }),
      db.select("batches", { eq: { course_id: existing.id }, limit: 1 }),
    ]);
    if (students.length || batches.length)
      return {
        error:
          "This course has students or batches, so it cannot be removed.",
        courses: names(courses),
      };
    await db.remove("courses", { id: existing.id });
  } else return { error: "Unknown change.", courses: names(courses) };
  return { courses: names(await repo.courses()) };
}
