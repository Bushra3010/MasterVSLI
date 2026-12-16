"use server";

import { templateMeta } from "@/lib/letters";
import { fmtDate, todayISO } from "@/lib/format";

import { after } from "next/server";
import { syncAfterChange } from "@/lib/integrations/zoom-registrants";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getServiceStore, requireStaff } from "@/lib/session";
import { getRepo } from "@/lib/server";
import { syncDriveToSheet } from "@/lib/integrations/google-sheets";
import type { Channel, DriveStatus, LetterTemplate, StudentStatus } from "@/lib/types";

const money = z.coerce.number().min(0);

const ADMISSION_FIELD: Record<string, string> = {
  full_name: "Full name (at least 2 letters)", email: "Email", course_id: "Course", training_mode: "Training mode",
  admission_date: "Joining date", total_fee: "Total fee", category: "Student category",
};

/** New admission. Any problem comes back as a plain message naming the field, never a blank failure. */
export async function createStudentAction(form: FormData): Promise<{ error: string } | void> {
  try {
    return await createStudent(form);
  } catch (e) {
    unstable_rethrow(e); // the redirect to the new student's page
    if (e instanceof z.ZodError) {
      const parts = e.issues.map((i) => {
        const label = ADMISSION_FIELD[String(i.path[0])] ?? String(i.path[0]);
        return i.message.startsWith("The ") ? i.message : `${label}: please check it`;
      });
      return { error: `The admission was not created. ${[...new Set(parts)].join(" · ")}` };
    }
    console.error("createStudentAction failed:", e);
    return { error: `The admission was not created: ${e instanceof Error ? e.message.slice(0, 200) : "unknown problem"}. Please check the details and press Create admission again.` };
  }
}

async function createStudent(form: FormData): Promise<{ error: string } | void> {
  const me = await requireStaff();
  const allocations = [0, 1, 2]
    .map((i) => ({
      vendor_id: String(form.get(`alloc_vendor_${i}`) || ""),
      sub_vendor_id: String(form.get(`alloc_sub_${i}`) || "") || undefined,
      amount: Number(form.get(`alloc_amount_${i}`) || 0),
      installments: Number(form.get(`alloc_n_${i}`) || 1),
      // Only a super admin may route money to a Kacha (other) account.
      account: (form.get(`alloc_account_${i}`) === "kacha" && me.role === "super_admin" ? "kacha" : "paka") as "paka" | "kacha",
    }))
    .filter((a) => a.vendor_id && a.amount > 0 && form.get("category") !== "corporate"); // corporate: billed company-wise

  const input = z
    .object({
      full_name: z.string().min(2),
      email: z.string().email().optional().or(z.literal("")),
      phone: z.string().optional(),
      gender: z.string().optional(),
      dob: z.string().optional(),
      course_id: z.string().min(1),
      batch_id: z.string().optional(),
      training_mode: z.enum(["online", "offline", "hybrid"]),
      admission_date: z.string().min(10).refine((d) => d <= new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10), "The joining date can't be in the future."),
      total_fee: money,
      lead_source: z.string().optional(),
      referred_by: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      category: z.enum(["normal", "college", "corporate"]),
      branch_id: z.string().optional(),
      college_id: z.string().optional(),
      client_id: z.string().optional(),
    })
    .parse(Object.fromEntries(form));
  if (input.category === "corporate") input.total_fee = 0;
  const repo = await getRepo();
  const field = (k: string) => String(form.get(k) ?? "").trim();
  // One email, one student: the portal login is made from it.
  if (input.email) {
    const { emailTakenMessage, studentWithEmail } = await import("@/lib/unique-email");
    const other = await studentWithEmail(await (await import("@/lib/session")).getStore(), input.email);
    if (other) return { error: emailTakenMessage(input.email, other) };
  }
  // College / company are optional: a college student needs only the register (roll) number and semester; a corporate
  // student the employee ID and HR contacts. A named college / company is linked, or added to its master by name.
  const upsertOrg = async (table: "colleges" | "clients", prefix: "college" | "company", extra: Record<string, unknown>) => {
    const name = field(`${prefix}_name`);
    const picked = field(`${prefix}_id`);
    if (picked) return picked;
    if (!name) return undefined;
    const existing = (await repo.list<{ id: string; name: string }>(table)).find((o) => o.name.trim().toLowerCase() === name.toLowerCase())?.id;
    if (existing) return existing;
    return (await repo.save(table, { name, city: field(`${prefix}_city`) || undefined, state: field(`${prefix}_state`) || undefined, ...extra }))?.id;
  };
  const studentExtra: Record<string, unknown> = {};
  if (input.category === "college") {
    input.college_id = await upsertOrg("colleges", "college", { status: "partner" });
  }
  if (input.category !== "corporate") {
    // College details (normal and college students): programme, passout year, college, projects; roll no and semester for college students.
    const info = {
      program: field("program") || undefined,
      student_type: input.category === "normal" ? field("student_type") || undefined : undefined,
      passout_year: field("passout_year") || undefined,
      college: field("college_name").slice(0, 150) || undefined,
      tech_knowledge: field("tech_knowledge").slice(0, 2000) || undefined,
      roll_no: input.category === "college" ? field("roll_no") || undefined : undefined,
      semester: input.category === "college" ? field("semester") || undefined : undefined,
    };
    if (Object.values(info).some(Boolean)) studentExtra.college_info = Object.fromEntries(Object.entries(info).filter(([, v]) => v));
  }
  if (input.category === "corporate") {
    const rows = field("hr_rows").split(",").filter(Boolean);
    const hr = rows.map((k) => ({ name: field(`hr.${k}.name`), designation: field(`hr.${k}.designation`), email: field(`hr.${k}.email`), phone: field(`hr.${k}.phone`), linkedin: field(`hr.${k}.linkedin`) })).filter((h) => h.name);
    input.client_id = await upsertOrg("clients", "company", { kind: "corporate_training", contact_person: hr[0]?.name, email: hr[0]?.email || undefined, phone: hr[0]?.phone || undefined });
    const company = field("company_name");
    if (hr.length) {
      // HR contacts also go to the HR master (once per company and email / mobile).
      const known = await repo.list<{ email?: string | null; phone?: string | null; current_company?: string | null }>("hr_contacts");
      for (const h of hr) {
        const dup = known.some((k) => (k.current_company ?? "").toLowerCase() === company.toLowerCase() && ((h.email && k.email === h.email) || (h.phone && k.phone === h.phone)));
        if (!dup) await repo.save("hr_contacts", { full_name: h.name, designation: h.designation, email: h.email, phone: h.phone, linkedin: h.linkedin || undefined, current_company: company || undefined, company_type: "Corporate training client", city: field("company_city") || undefined });
      }
    }
    studentExtra.corporate = { employee_id: field("employee_id") || undefined, tech_knowledge: field("tech_knowledge").slice(0, 2000) || undefined, hr_name: hr[0]?.name, hr_contact: hr[0]?.phone || hr[0]?.email };
    studentExtra.corporate_hr = hr.map((h) => ({ role: h.designation || undefined, name: h.name, phone: h.phone || undefined, email: h.email || undefined, linkedin: h.linkedin || undefined }));
  }

  const s = await repo.createStudent({ ...input, allocations });
  // HR commission: a converted lead credits its assigned HR (stage by stage); a direct admission credits the chosen HR.
  const counsellor = field("counsellor_id");
  const enquiryId = String(form.get("enquiry_id") || "");
  const leadId = String(form.get("lead_id") || "");
  const { createIncentiveRepo } = await import("@/lib/incentives");
  const { getStore } = await import("@/lib/session");
  const store = await getStore();
  const inc = createIncentiveRepo(store);
  // One update for the student's own columns, and the independent follow-ups run together (each is a round trip).
  const patch: Partial<import("@/lib/types").Student> = {};
  if (counsellor) patch.counsellor_id = counsellor;
  if (field("linkedin")) patch.linkedin = field("linkedin").slice(0, 300);
  const languages = field("languages").split(",").map((l) => l.trim()).filter(Boolean).slice(0, 20);
  if (languages.length) patch.languages = languages;
  if (input.category === "corporate" && field("company_designation")) studentExtra.company_designation = field("company_designation");
  const { whatsappFields } = await import("@/lib/profile");
  Object.assign(studentExtra, whatsappFields(form));
  if (Object.keys(studentExtra).length) patch.extra = studentExtra;
  // The student exists from here on: a failed follow-up must not report "not created" (a retry would then be refused
  // as a duplicate email), so follow-ups are logged and the office lands on the new student's page.
  await Promise.all([
    Object.keys(patch).length ? repo.updateStudent(s.id, patch) : null,
    enquiryId ? repo.setEnquiry(enquiryId, { status: "admitted", student_id: s.id }) : null,
    (async () => {
      // A converted lead credits its assigned HR, then moves to "enrolled"; a direct admission credits the chosen HR.
      const leadForCredit = leadId ? await repo.one<import("@/lib/types").Lead>("leads", leadId) : null;
      if (leadForCredit) await inc.creditLeadStage(leadForCredit, "enrolled", { category: input.category, studentLabel: `${s.full_name} – admission` }).catch(() => null);
      else if (counsellor && field("commission_type")) await inc.creditAdmission({ id: s.id, full_name: s.full_name, category: input.category }, counsellor, field("commission_type")).catch(() => null);
      if (leadId) {
        await repo.moveLead(leadId, "enrolled");
        await store.update("leads", { id: leadId }, { student_id: s.id });
      }
    })(),
  ]).catch((e) => console.error("Admission follow-up failed for", s.enrollment_no, e));
  // A student who already registered on Zoom is approved now that they are in the admission list.
  after(() => syncAfterChange(getServiceStore()));
  revalidatePath("/students");
  redirect(`/students/${s.id}`);
}

export async function setStatusAction(id: string, status: StudentStatus, reason?: string) {
  await requireStaff();
  const repo = await getRepo();
  // Activating clears the hold note (fees, new device, misconduct). A device still waiting for approval is not
  // approved by this: the student is held again on that device until a super admin approves it.
  if (status === "active") {
    const { getStore } = await import("@/lib/session");
    const [cur] = await (await getStore()).select<import("@/lib/types").Student>("students", { eq: { id } });
    if (cur?.extra?.hold) {
      const extra = { ...cur.extra };
      delete extra.hold;
      await repo.updateStudent(id, { extra });
    }
  }
  await repo.setStatus(id, status, reason);
  // Keep the Zoom class registration in step (on hold / expired → denied; active again → approved).
  after(() => syncAfterChange(getServiceStore()));
  revalidatePath("/", "layout");
}

export async function toggleChannelAction(id: string, channel: Channel, enabled: boolean) {
  await requireStaff();
  await (await getRepo()).setChannel(id, channel, enabled);
  // Keep the Zoom class registration in step (on hold / expired → denied; active again → approved).
  after(() => syncAfterChange(getServiceStore()));
  revalidatePath("/", "layout");
}

export async function renewAction(id: string, months: number) {
  await requireStaff();
  await (await getRepo()).renew(id, months);
  // Keep the Zoom class registration in step (on hold / expired → denied; active again → approved).
  after(() => syncAfterChange(getServiceStore()));
  revalidatePath("/", "layout");
}

/** Fees Management quick entry. Goes through the same dual approval as every payment (see lib/fees.ts). */
export async function recordPaymentAction(form: FormData) {
  const me = await requireStaff();
  const { enterPayment } = await import("@/lib/fees");
  const { getStore } = await import("@/lib/session");
  const { installment_id, amount, mode, reference } = z
    .object({ installment_id: z.string(), amount: z.coerce.number().positive(), mode: z.string(), reference: z.string().optional() })
    .parse(Object.fromEntries(form));
  const db = await getStore();
  const [inst] = await db.select<{ student_id: string }>("installments", { eq: { id: installment_id } });
  const res = await enterPayment(db, { role: me.role, name: me.name }, { student_id: inst?.student_id ?? "", installment_id, amount, mode, reference: reference?.trim() || null }, getServiceStore());
  revalidatePath("/", "layout");
  const msg = !res.ok ? res.message : res.final ? "Payment recorded and approved." : "Payment entered with your staff approval; it waits for a super admin's final approval.";
  redirect(`/fees?${res.ok ? "saved" : "error"}=${encodeURIComponent(msg)}`);
}

export async function createDriveAction(form: FormData) {
  await requireStaff();
  const input = z
    .object({
      company: z.string().min(2),
      job_role: z.string().min(2),
      location: z.string().optional(),
      drive_date: z.string().optional(),
      interview_mode: z.string().optional(),
      ctc: z.string().optional(),
      eligibility: z.string().optional(),
      status: z.enum(["upcoming", "open", "closed"]),
    })
    .parse(Object.fromEntries(form));
  const d = await (await getRepo()).createDrive({ ...input, drive_date: input.drive_date || undefined });
  revalidatePath("/placements");
  redirect(`/placements?drive=${d.id}`);
}

export async function setDriveStatusAction(id: string, status: DriveStatus) {
  await requireStaff();
  await (await getRepo()).setDriveStatus(id, status);
  revalidatePath("/placements");
}

export async function setStageAction(driveId: string, studentId: string, stage: string) {
  await requireStaff();
  await (await getRepo()).setStage(driveId, studentId, stage);
  revalidatePath("/placements");
}

export async function syncDriveAction(driveId: string) {
  await requireStaff();
  const result = await syncDriveToSheet(await getRepo(), driveId);
  revalidatePath("/placements");
  return result;
}

export async function issueLetterAction(form: FormData) {
  const me = await requireStaff();
  const template = String(form.get("template")) as LetterTemplate;
  const subject = String(form.get("subject") || "");
  const data: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("d_") && String(v)) data[k.slice(2)] = String(v);
  for (const [k, v] of Object.entries(data))
    if (/^\d{4,}-\d{2}-\d{2}$/.test(v) || /^0\d{3}-/.test(v)) {
      const y = Number(v.slice(0, v.indexOf("-")));
      if (y < 1990 || y > 2100) throw new Error(`Check the year in "${k}" — ${v} doesn't look right`);
    }
  const back = (msg: string) =>
    redirect(`/documents?template=${encodeURIComponent(template)}${subject ? `&subject=${encodeURIComponent(subject)}` : ""}&error=${encodeURIComponent(msg)}`);
  if (!subject || subject === "staff:" || subject === "student:") back("Pick who the document is for");
  const target = subject.startsWith("staff:") ? { staff_id: subject.slice(6) } : { student_id: subject.replace(/^student:/, "") };
  const meta = templateMeta(template);
  for (const f of meta?.fields ?? []) {
    if (f.required && !data[f.key]) back(`Enter the ${f.label.toLowerCase()}.`);
    if (f.options && data[f.key] && !f.options.includes(data[f.key])) back(`Choose a ${f.label.toLowerCase()} from the list.`);
  }
  if (data.start && data.end && data.end < data.start) back("The end date can't be before the start date.");
  // Completion documents are dated on the end date: staff issue them once that day has come; a super admin may issue early.
  if ((template === "training_certificate" || template === "internship_completion") && data.end && data.end > todayISO() && me.role !== "super_admin")
    back(`This ${meta?.title.toLowerCase() ?? "document"} can be issued on or after the end date (${fmtDate(data.end)}). A super admin can issue it earlier.`);
  // ID and visiting cards carry the student's photo, so a card without one could be used by anyone.
  if ((template === "student_id_card" || template === "visiting_card") && "student_id" in target) {
    const prof = target.student_id ? await (await getRepo()).profile(target.student_id) : null;
    if (!prof?.documents.some((x) => x.kind === "photo")) back("Upload the student's photo first (Student → Documents). ID and visiting cards need a photo.");
  }
  // Training certificate: the program is always the student's own course.
  if (meta?.autoProgram && "student_id" in target) {
    const st = await (await getRepo()).students({ status: "all" }).then((l) => l.find((x) => x.id === target.student_id));
    if (!st?.course_name) back("This student has no course on their profile. Add the course first, then generate the certificate.");
    data.programme = st!.course_name!;
  }
  // A database refusal comes back as a message on the page (and in the logs), not a crashed page.
  let serial: string | undefined;
  try {
    serial = (await (await getRepo()).issueLetter(template, target, data))?.serial_no;
  } catch (e) {
    console.error(JSON.stringify({ at: "issue-letter", template, target, message: e instanceof Error ? e.message : String(e) }));
    back(`Couldn't generate the document: ${e instanceof Error ? e.message : "unknown error"}`.slice(0, 300));
  }
  if (!serial) back("Couldn't generate the document: the database didn't return it. Please try again.");
  revalidatePath("/documents");
  redirect(`/documents/${serial}`);
}

export async function runExpiryAction() {
  await requireStaff();
  const repo = await getRepo();
  const out = await repo.processExpiry();
  const { deliverPendingNotifications } = await import("@/lib/notify");
  const delivery = await deliverPendingNotifications(repo).catch(() => null);
  revalidatePath("/", "layout");
  return { processed: out, delivery };
}

// ---- settings: master data ----------------------------------------------------
const idOf = (form: FormData) => String(form.get("id") || "") || undefined;
const text = (form: FormData, k: string) => String(form.get(k) ?? "").trim() || null;

export async function saveCourseAction(form: FormData) {
  await requireStaff();
  const c = z
    .object({
      code: z.string().trim().min(1).max(12),
      name: z.string().trim().min(2),
      duration_months: z.coerce.number().int().min(1).max(60),
      complimentary_months: z.coerce.number().int().min(0).max(12).catch(0),
      fee: z.coerce.number().min(0),
    })
    .parse(Object.fromEntries(form));
  // Validity = compulsory duration + complimentary months (the extra months can be cancelled per student).
  const { complimentary_months, ...course } = c;
  await (await getRepo()).saveCourse({ ...course, validity_months: c.duration_months + complimentary_months, code: c.code.toUpperCase(), id: idOf(form) });
  revalidatePath("/", "layout");
}

export async function saveBatchAction(form: FormData) {
  await requireStaff();
  const b = z
    .object({ course_id: z.string().min(1), name: z.string().trim().min(2), mode: z.enum(["online", "offline", "hybrid"]), start_date: z.string().optional() })
    .parse(Object.fromEntries(form));
  await (await getRepo()).saveBatch({ ...b, start_date: b.start_date || null, id: idOf(form) });
  revalidatePath("/", "layout");
}

export async function saveVendorAction(form: FormData) {
  await requireStaff();
  const name = text(form, "name");
  if (!name) throw new Error("Vendor name is required");
  await (await getRepo()).saveVendor({
    id: idOf(form),
    name,
    parent_id: text(form, "parent_id"),
    contact_person: text(form, "contact_person"),
    phone: text(form, "phone"),
    email: text(form, "email"),
  });
  revalidatePath("/", "layout");
}

export async function saveStaffAction(form: FormData) {
  await requireStaff();
  const full_name = text(form, "full_name");
  const employee_code = text(form, "employee_code");
  if (!full_name || !employee_code) throw new Error("Name and employee code are required");
  const salary = text(form, "monthly_salary");
  await (await getRepo()).saveStaff({
    id: idOf(form),
    full_name,
    employee_code: employee_code.toUpperCase(),
    designation: text(form, "designation"),
    department: text(form, "department"),
    joining_date: text(form, "joining_date"),
    monthly_salary: salary ? Number(salary) : null,
    email: text(form, "email"),
    phone: text(form, "phone"),
    ...(text(form, "company") ? { company: text(form, "company") === "enrich" ? "enrich" : "mastervlsi" } : {}),
    ...(form.has("branch_id") ? { branch_id: text(form, "branch_id") } : {}),
  } as Parameters<Awaited<ReturnType<typeof getRepo>>["saveStaff"]>[0]);
  revalidatePath("/", "layout");
}

/** Staff records a student's answer (e.g. given by phone); "yes" is exported to the drive's sheet. */
export async function recordResponseAction(driveId: string, form: FormData) {
  await requireStaff();
  const { student_id, response } = z
    .object({ student_id: z.string().min(1), response: z.enum(["yes", "no", "pending"]) })
    .parse(Object.fromEntries(form));
  const repo = await getRepo();
  await repo.respond(driveId, student_id, response);
  if (response === "yes") await syncDriveToSheet(repo, driveId).catch(() => null);
  revalidatePath("/placements");
}

// ---- student portal logins ----------------------------------------------------
function tempPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export type PortalLoginResult = { ok: true; email: string; password: string; reset: boolean } | { ok: false; message: string };

/** Creates (or resets) the student's portal login and returns a one-time temporary password for staff to share. */
export async function portalLoginAction(studentId: string, expectedUserId: string | null, expectedEmail: string): Promise<PortalLoginResult> {
  await requireStaff();
  const { isSupabaseConfigured, supabaseAdmin } = await import("@/lib/supabase/clients");
  if (!isSupabaseConfigured()) return { ok: false, message: "Portal logins need Supabase (demo mode uses the persona picker)." };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, message: "SUPABASE_SERVICE_ROLE_KEY is not set on the server." };

  const repo = await getRepo();
  const p = await repo.profile(studentId);
  if (!p) return { ok: false, message: "Student not found" };
  const email = p.student.email?.trim().toLowerCase();
  if (!email) return { ok: false, message: "Add the student's email in Edit profile first." };
  const { emailTakenMessage, studentWithEmail } = await import("@/lib/unique-email");
  const other = await studentWithEmail(await (await import("@/lib/session")).getStore(), email, studentId);
  if (other) return { ok: false, message: `${emailTakenMessage(email, other)} Change one of them before giving portal access.` };

  if ((p.student.user_id ?? null) !== expectedUserId || email !== expectedEmail.trim().toLowerCase()) {
    return { ok: false, message: "The login details changed. Refresh the student profile and try again." };
  }
  const db = supabaseAdmin();
  const admin = db.auth.admin;
  const password = tempPassword();
  if (p.student.user_id) {
    const [account, profile] = await Promise.all([
      admin.getUserById(p.student.user_id),
      db.from("profiles").select("role").eq("id", p.student.user_id).maybeSingle(),
    ]);
    if (account.error || profile.data?.role !== "student" || account.data.user.email?.toLowerCase() !== email) {
      return { ok: false, message: "Cannot verify this student's linked portal email and role. Check the account before resetting." };
    }
    const { error } = await admin.updateUserById(p.student.user_id, { password });
    if (error) return { ok: false, message: error.message };
    return { ok: true, email, password, reset: true };
  }
  const { data, error } = await admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: p.student.full_name } });
  if (error || !data.user) return { ok: false, message: error?.message ?? "Could not create the login" };
  await repo.updateStudent(studentId, { user_id: data.user.id });
  revalidatePath(`/students/${studentId}`);
  return { ok: true, email, password, reset: false };
}

// ---- student documents ----------------------------------------------------------
export async function uploadDocumentAction(studentId: string, _: unknown, form: FormData) {
  await requireStaff();
  const { uploadStudentDocument } = await import("@/lib/documents");
  const res = await uploadStudentDocument(await getRepo(), studentId, form);
  if (res.ok) revalidatePath(`/students/${studentId}`);
  return res;
}

/** Direct upload, step 1: where the browser should put a student's file (see UploadForm). */
export async function stageDocumentAction(studentId: string, kind: string, name: string, size: number, type: string) {
  await requireStaff();
  const { stageStudentDocument } = await import("@/lib/documents");
  return stageStudentDocument(studentId, kind, name, size, type);
}

export async function verifyDocumentAction(docId: string, verified: boolean) {
  await requireStaff();
  await (await getRepo()).setDocumentVerified(docId, verified);
  revalidatePath("/", "layout");
}

export async function deleteDocumentAction(docId: string) {
  await requireStaff();
  const repo = await getRepo();
  const doc = await repo.document(docId);
  if (!doc) return;
  const { deleteFile } = await import("@/lib/storage");
  await deleteFile(doc.storage_path);
  await repo.removeDocument(docId);
  revalidatePath("/", "layout");
}

/**
 * Add a staff member from anywhere a staff list is needed (Staff & HR, letters).
 * The employee code is generated when left blank; problems come back as a message instead of an error page.
 */
export async function addStaffAction(form: FormData) {
  await requireStaff();
  const backTo = String(form.get("back") ?? "");
  const base = /^\/(documents|hr)(\?|$)/.test(backTo) ? backTo.split("#")[0].replace(/[?&](saved|error|staff_added)=[^&]*/g, "") : "/hr";
  const go = (k: "saved" | "error", msg: string, extra = ""): never => redirect(`${base}${base.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(msg)}${extra}`);
  const full_name = text(form, "full_name");
  if (!full_name || full_name.length < 2) go("error", "Enter the staff member's full name.");
  const email = text(form, "email");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) go("error", "Enter a valid email address.");
  const phone = text(form, "phone");
  if (phone && phone.replace(/\D/g, "").length < 10) go("error", "Enter a 10-digit mobile number.");
  const salary = text(form, "monthly_salary");
  if (salary && !(Number(salary) >= 0)) go("error", "Monthly salary must be a number.");
  const repo = await getRepo();
  const all = await repo.staff();
  let code = (text(form, "employee_code") ?? "").toUpperCase();
  if (code && all.some((s) => s.employee_code?.toUpperCase() === code)) go("error", `Employee code ${code} is already used.`);
  if (!code) {
    const max = Math.max(0, ...all.map((s) => Number(s.employee_code?.match(/(\d+)$/)?.[1] ?? 0)));
    code = `MVE${String(max + 1).padStart(3, "0")}`;
  }
  try {
    await repo.saveStaff({
      full_name: full_name!, employee_code: code, designation: text(form, "designation"), department: text(form, "department"),
      joining_date: text(form, "joining_date"), monthly_salary: salary ? Number(salary) : null, email, phone,
      company: text(form, "company") === "enrich" ? "enrich" : "mastervlsi",
      ...(text(form, "branch_id") ? { branch_id: text(form, "branch_id") } : {}),
    } as Parameters<typeof repo.saveStaff>[0]);
  } catch (e) {
    go("error", `Could not save: ${e instanceof Error ? e.message : "unknown error"}`);
  }
  revalidatePath("/", "layout");
  const added = (await repo.staff()).find((s) => s.employee_code === code);
  go("saved", `${full_name} added (${code}).`, added ? `&staff_added=${added.id}` : "");
}
