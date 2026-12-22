"use server";

import { getSession, getStore, requireStaff } from "@/lib/session";
import { getRepo } from "@/lib/server";
import { todayISO } from "@/lib/format";
import { studentWithEmail } from "@/lib/unique-email";
import type { Student } from "@/lib/types";

export async function admit(form: Record<string, string>) {
  await requireStaff();
  const db = await getStore(),
    repo = await getRepo();
  const name = form.Name?.trim(),
    email = form.Email?.trim(),
    phone = form.Mobile?.trim();
  if (!name || !form.Course?.trim())
    return { error: "Enter a name and course" };
  const course = (await repo.courses()).find((c) =>
    [c.name, c.code].some(
      (x) => x.toLowerCase() === form.Course.trim().toLowerCase(),
    ),
  );
  if (!course)
    return {
      error:
        "Select an existing ERP course. Add missing courses in Course & Batch Management.",
    };
  if (
    (await studentWithEmail(db, email)) ||
    (phone && (await db.select("students", { eq: { phone }, limit: 1 })).length)
  )
    return { error: "Duplicate student" };
  const phone_cc = form["Mobile country code"] || "+91";
  if (!/^\+[1-9]\d{0,2}$/.test(phone_cc))
    return { error: "Enter the mobile country code, e.g. +91 or +1" };
  // A lead may have been admitted on an earlier day than it is entered.
  const today = todayISO();
  const joining =
    /^\d{4}-\d{2}-\d{2}$/.test(form.Joining ?? "") &&
    !Number.isNaN(Date.parse(form.Joining)) &&
    form.Joining <= today
      ? form.Joining
      : today;
  const student = await repo.createStudent({
    full_name: name,
    email,
    phone,
    phone_cc,
    course_id: course.id,
    training_mode: "hybrid",
    admission_date: joining,
    // The course's standard fee. Super Admin can change it on the admission settings.
    total_fee: Number(course.fee) || 0,
    allocations: [],
  });
  const alt_phone = form["Alternate mobile"]?.trim(),
    alt_email = form["Alternate email"]?.trim();
  if (alt_phone || alt_email)
    await repo.updateStudent(student.id, { alt_phone, alt_email });
  return {
    id: student.id,
    enrolment: student.enrollment_no,
    course: course.name,
    joining: student.admission_date,
    months: course.duration_months,
    fee: Number(student.total_fee) || 0,
  };
}

/** Super Admin sets the course fee (without GST) of one student. */
export async function setFee(id: string, amount: number) {
  const session = await getSession();
  if (session?.role !== "super_admin")
    return { error: "Only Super Admin can change the course fee." };
  const fee = Number(amount);
  if (typeof id !== "string" || !Number.isFinite(fee) || fee < 0 || fee > 10000000)
    return { error: "Enter a valid course fee." };
  const [student] = await (await getStore()).select<Student>("students", {
    eq: { id },
    limit: 1,
  });
  if (!student) return { error: "Student not found." };
  await (await getRepo()).updateStudent(id, { total_fee: Math.round(fee) });
  return { id, fee: Math.round(fee) };
}

/** Bulk upload of students: each row goes through the same admission checks as the form. */
export async function bulkAdmit(rows: Record<string, string>[]) {
  await requireStaff();
  if (!Array.isArray(rows) || rows.length > 300)
    return { added: 0, errors: ["Upload at most 300 students at a time."] };
  const errors: string[] = [];
  let added = 0;
  for (const [i, raw] of rows.entries()) {
    const row = Object.fromEntries(
      Object.entries(raw ?? {}).map(([k, v]) => [k, String(v ?? "").trim().slice(0, 200)]),
    );
    try {
      const r = await admit(row);
      if ("error" in r) errors.push(`Row ${i + 2}: ${r.error}`);
      else added++;
    } catch (e) {
      errors.push(`Row ${i + 2}: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
    }
  }
  return { added, errors: errors.slice(0, 50) };
}
