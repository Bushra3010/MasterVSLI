"use server";

import { getStore, requireStaff } from "@/lib/session";
import { getRepo } from "@/lib/server";
import { todayISO } from "@/lib/format";
import { studentWithEmail } from "@/lib/unique-email";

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
    total_fee: 0,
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
  };
}
