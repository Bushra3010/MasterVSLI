"use server";

import { isFreeMail } from "@/lib/email-rules";
import { todayISO } from "@/lib/format";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { companyRoster, createHrRepo, excelRecipients, findDuplicates } from "@/lib/hr";
import { createHrDriveRepo } from "@/lib/hr-drives";
import { getRepo } from "@/lib/server";
import { getStore, isAdmin, requireStaff } from "@/lib/session";
import { CONFIRMATIONS, HR_STAGES, istToUtc, RELATIONSHIP_STATUSES, type RelationshipStatus, type Drive, type DriveResponse, type HrContact, type HrFeedback, type HrHistory, type HrRequirement, type HrStage, type HrSubmission } from "@/lib/types";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => Math.max(0, Math.trunc(Number(str(f, k)) || 0));
/** `qs` is a query for /hr-contacts, or a full path (an HR record page, "/hr-contacts/<id>?tab=…"). */
const go: (qs: string, msg: string, ok?: boolean) => never = (qs, msg, ok = true) => {
  const flash = `${ok ? "saved" : "error"}=${encodeURIComponent(msg)}`;
  if (qs.startsWith("/")) redirect(`${qs}${qs.includes("?") ? "&" : "?"}${flash}`);
  redirect(`/hr-contacts?${qs}${qs ? "&" : ""}${flash}`);
};
const back = (f: FormData, fallback: string) => {
  const b = str(f, "back");
  // Back to one HR's record page.
  if (/^\/hr-contacts\/[\w-]+(\?|$)/.test(b)) return b.replace(/([?&])(saved|error)=[^&]*/g, "$1").replace(/[?&]+$/, "").replace(/&&+/g, "&").replace(/\?&/, "?");
  return b.startsWith("/hr-contacts")
    ? b.replace(/^\/hr-contacts\??/, "").replace(/(^|&)(saved|error)=[^&]*/g, "").replace(/^&/, "")
    : fallback;
};
const repo = async () => createHrRepo(await getStore());
const refresh = () => revalidatePath("/", "layout");

async function actor() {
  const s = await requireStaff();
  const me = await (await getRepo()).staffForUser(s.userId, s.email);
  return { session: s, name: me?.full_name ?? s.name };
}

/** Add an HR. Duplicates block the save unless the user confirms from the warning. */
export async function addHrAction(form: FormData) {
  const { name } = await actor();
  const full_name = str(form, "full_name");
  const phone = str(form, "phone");
  const email = str(form, "email");
  // The flat "Add HR" section sends back=/hr-contacts?tab=add; the older tabbed form sends nothing.
  const retry = back(form, "") === "tab=add" ? "tab=add" : "tab=database&add=1";
  const nextD = str(form, "next_follow_up");
  if (full_name.length < 2) go(retry, "Enter the HR's full name.", false);
  if (phone.replace(/\D/g, "").length < 10 && !email) go(retry, "Give a 10-digit mobile number or an official email.", false);
  if (email && isFreeMail(email)) go(retry, "Official email can't be a personal address (Gmail, Yahoo, Outlook…). Put that under Personal email and give the work email, or leave Official email as NA.", false);

  if (str(form, "joined_on") > todayISO()) go(retry, "The joining date can't be in the future.", false);
  const res = await (await repo()).create(
    {
      full_name, phone: phone || null, email: email || null,
      personal_email: str(form, "personal_email") || null,
      designation: str(form, "designation") || null,
      department: str(form, "department") || null,
      linkedin: str(form, "linkedin") || null,
      city: str(form, "city") || null,
      current_company: str(form, "current_company") || null,
      company_type: str(form, "company_type") || null,
      joined_on: str(form, "joined_on") || null,
      previous_company: str(form, "previous_company") || null,
      source: str(form, "source") || null,
      introduced_by: str(form, "introduced_by") || null,
      assigned_to: str(form, "assigned_to") || null,
      alt_assigned_to: str(form, "alt_assigned_to") || null,
      preferred_contact: str(form, "preferred_contact") || null,
      relationship_status: str(form, "relationship_status") || "new",
      hiring_status: str(form, "hiring_status") || "unknown",
      reference_note: str(form, "reference_note") || null,
      ...(/^\d{4}-\d{2}-\d{2}$/.test(nextD) ? { next_follow_up: istToUtc(nextD, "11:00") } : {}),
    },
    name,
    { allowDuplicate: str(form, "confirm_duplicate") === "1" },
  );

  if (!res.ok) {
    const d = res.duplicates[0];
    go(retry, `Already on file: ${d.hr.full_name} (${d.hr.hr_code ?? "no code"}) — matched on ${res.duplicates[0].on.join(", ")}. Tick "add anyway" to override.`, false);
  }
  refresh();
  go(`tab=database&id=${res.hr.id}`, `${res.hr.full_name} added as ${res.hr.hr_code}.`);
}

export async function moveHrStageAction(id: string, stage: HrStage, form: FormData) {
  const { name } = await actor();
  if (!HR_STAGES.some((s) => s.key === stage)) go("tab=pipeline", "Choose a valid stage.", false);
  await (await repo()).moveStage(id, stage, name);
  refresh();
  go(back(form, `tab=database&id=${id}`), "Stage updated.");
}

/** Log a conversation and set the next follow-up in one step. */
/** ERP 360 "Staff" on an interaction: an active staff member, else the signed-in person. */
async function staffName(form: FormData, fallback: string) {
  const who = str(form, "staff");
  if (!who) return fallback;
  const staff = (await (await getRepo()).staff()) as { full_name: string; active?: boolean }[];
  return staff.some((s) => s.full_name === who && s.active !== false) ? who : fallback;
}

export async function logContactAction(id: string, form: FormData) {
  const { name } = await actor();
  const qs = back(form, `tab=database&id=${id}`);
  const d = str(form, "next_date");
  const stage = str(form, "stage") as HrStage | "";
  if (stage && !HR_STAGES.some((s) => s.key === stage)) go(qs, "Choose a valid stage.", false);
  try {
    await (await repo()).contact(id, {
      mode: str(form, "mode"), activity: str(form, "activity"), outcome: str(form, "outcome"),
      remarks: str(form, "remarks"), stage,
      nextAt: /^\d{4}-\d{2}-\d{2}$/.test(d) ? istToUtc(d, str(form, "next_time") || "11:00") : null,
      nextNote: str(form, "next_note"),
      callDate: /^\d{4}-\d{2}-\d{2}$/.test(str(form, "call_date")) ? str(form, "call_date") : null,
      relationship: RELATIONSHIP_STATUSES.some(([k]) => k === str(form, "relationship")) ? (str(form, "relationship") as RelationshipStatus) : "",
    }, await staffName(form, name));
  } catch (e) {
    go(qs, e instanceof Error ? e.message : "Could not save", false);
  }
  refresh();
  go(qs, "Conversation logged.");
}

/** Saves the HR's reference / hiring insight note on its own (shown on the HR's Overview). */
export async function saveHrReferenceAction(id: string, form: FormData) {
  const { name } = await actor();
  const qs = back(form, `tab=database&id=${id}`);
  const note = str(form, "reference_note").slice(0, 2000);
  await (await getStore()).update<HrContact>("hr_contacts", { id }, { reference_note: note || null });
  await (await repo()).log(id, "note", note ? `Reference note updated: ${note.slice(0, 120)}` : "Reference note cleared", name);
  refresh();
  go(qs, "Reference note saved.");
}

/** Record a company change without overwriting the previous stint. */
export async function changeCompanyAction(id: string, form: FormData) {
  const { name } = await actor();
  const qs = back(form, `tab=database&id=${id}`);
  const from = str(form, "from_date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) go(qs, "Give the joining date at the new company.", false);
  if (from > todayISO() || str(form, "end_date") > todayISO()) go(qs, "Joining and last working dates can't be in the future.", false);
  if (str(form, "email") && isFreeMail(str(form, "email"))) go(qs, "Official email at the new company can't be a personal address (Gmail, Yahoo, Outlook…).", false);
  try {
    await (await repo()).changeCompany(id, {
      company: str(form, "company"), designation: str(form, "designation"), email: str(form, "email"),
      from, location: str(form, "location"), replacementHrId: /^(na|n\/a)$/i.test(str(form, "replacement_hr_id")) ? null : str(form, "replacement_hr_id") || null,
      lastDay: /^\d{4}-\d{2}-\d{2}$/.test(str(form, "end_date")) ? str(form, "end_date") : null,
    }, name);
  } catch (e) {
    go(qs, e instanceof Error ? e.message : "Could not save", false);
  }
  refresh();
  go(qs, "Company change recorded — previous stint kept.");
}

export async function allocateHrAction(form: FormData) {
  const s = await requireStaff();
  if (!isAdmin(s)) go("tab=dashboard", "Only admins can allocate HRs.", false);
  const to = str(form, "to");
  const staff = (await (await getRepo()).staff()).filter((x) => x.active !== false);
  if (!staff.some((x) => x.full_name === to)) go(back(form, "tab=database"), "Choose an active staff member.", false);
  const ids = form.getAll("ids").map(String).filter(Boolean);
  if (!ids.length) go(back(form, "tab=database"), "Select at least one HR.", false);
  const n = await (await repo()).allocate(ids, to, s.name);
  refresh();
  go(back(form, "tab=database"), `${n} HR${n === 1 ? "" : "s"} allocated to ${to}.`);
}

export async function addRequirementAction(form: FormData) {
  const { name } = await actor();
  const qs = back(form, "tab=requirements");
  const hr_id = str(form, "hr_id");
  const v = (k: string) => str(form, k);
  const fail = (msg: string) => go(qs, msg, false);
  if (!hr_id) fail("Choose the HR / recruiter.");
  const labels: [string, string][] = [
    ["company", "Company name"], ["role", "Role"], ["ctc", "Expected CTC"], ["status", "Status"], ["assigned_to", "Staff handling it"],
    ["interview_from", "Interview start date"], ["interview_to", "Interview end date"], ["interview_mode", "Mode of interview"],
    ["qualification", "Qualification"], ["branches", "Branches"], ["domain", "Technical domain"],
    ["passout_from", "Minimum passout year"], ["passout_to", "Maximum passout year"], ["category", "Category"], ["special", "Other special requirements"],
  ];
  const missing = labels.filter(([k]) => !v(k)).map(([, l]) => l);
  if (missing.length) fail(`Fill in: ${missing.join(", ")}.`);
  const ctc = Number(v("ctc"));
  if (!(ctc > 0)) fail("Expected CTC must be more than 0 (in LPA).");
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (!date.test(v("interview_from")) || !date.test(v("interview_to"))) fail("Give the interview start and end dates.");
  if (v("interview_to") < v("interview_from")) fail("Interview end date must be on or after the start date.");
  if (!/^\d{4}$/.test(v("passout_from")) || !/^\d{4}$/.test(v("passout_to"))) fail("Passout years must be 4-digit years, e.g. 2023.");
  if (Number(v("passout_to")) < Number(v("passout_from"))) fail("Maximum passout year must be on or after the minimum year.");
  const status = v("status") as HrRequirement["status"];
  if (!["pending", "expected", "tentative", "confirmed", "closed", "lost"].includes(status)) fail("Choose a status.");
  const db = await getStore();
  const [hr] = await db.select<HrContact>("hr_contacts", { eq: { id: hr_id } });
  if (!hr) fail("HR not found.");
  const base: Omit<HrRequirement, "id"> = {
    hr_id, company: v("company"), role: v("role"), vacancies: 0,
    expected_period: null, expected_date: v("interview_from"),
    qualification: v("qualification"), branches: v("branches"),
    package: `${ctc} LPA`, experience: v("category"),
    location: hr.city || null,
    assigned_to: v("assigned_to"), status, notes: v("special"),
    created_by: name, created_at: new Date().toISOString(),
  };
  const more = { interview_to: v("interview_to"), interview_mode: v("interview_mode"), domain: v("domain"), passout_from: Number(v("passout_from")), passout_to: Number(v("passout_to")) };
  try {
    await db.insert<HrRequirement>("hr_requirements", [{ ...base, ...more } as HrRequirement]);
  } catch {
    // The database hasn't had the new columns added yet: keep the details in the notes so nothing is lost.
    const extra = `Interview till ${more.interview_to} (${more.interview_mode}) · Domain: ${more.domain} · Passout ${more.passout_from}–${more.passout_to}`;
    await db.insert<HrRequirement>("hr_requirements", [{ ...base, notes: `${base.notes}\n${extra}` } as HrRequirement]);
  }
  await (await repo()).log(hr_id, "note", `Hiring requirement added: ${v("role")} at ${v("company")} (${ctc} LPA, ${v("interview_mode")})`, name);
  refresh();
  go(qs, "Hiring requirement added.");
}

export async function setRequirementStatusAction(id: string, status: HrRequirement["status"], form: FormData) {
  await actor();
  await (await getStore()).update<HrRequirement>("hr_requirements", { id }, { status });
  refresh();
  go(back(form, "tab=requirements"), "Requirement updated.");
}

/* -------------------------------------------------------------------------- */
/* Phase 2: drive configuration, reminder sequence, Excel submissions, feedback */

const driveRepo = async () => createHrDriveRepo(await getStore());

/** §10 Save the HR-side configuration of a drive, then refresh its reminder sequence. */
export async function saveDriveConfigAction(id: string, form: FormData) {
  await actor();
  const qs = back(form, `tab=drives&drive=${id}`);
  const db = await getStore();
  const [drive] = await db.select<Drive>("placement_drives", { eq: { id } });
  if (!drive) go(qs, "Drive not found.", false);
  const lead = Math.min(60, Math.max(1, Number(str(form, "reminder_lead_days")) || 7));
  const closeD = str(form, "interest_close_date");
  const excelD = str(form, "excel_due_date");
  await db.update<Drive>("placement_drives", { id }, {
    hr_id: str(form, "hr_id") || null,
    coordinator: str(form, "coordinator") || null,
    vacancies: num(form, "vacancies"),
    qualification: str(form, "qualification") || null,
    branches: str(form, "branches") || null,
    passout: str(form, "passout") || null,
    experience: str(form, "experience") || null,
    interest_close_at: /^\d{4}-\d{2}-\d{2}$/.test(closeD) ? istToUtc(closeD, str(form, "interest_close_time") || "10:00") : null,
    excel_due_at: /^\d{4}-\d{2}-\d{2}$/.test(excelD) ? istToUtc(excelD, str(form, "excel_due_time") || "12:00") : null,
    sending_mode: str(form, "sending_mode") === "automatic" ? "automatic" : "after_approval",
    jd_url: str(form, "jd_url") || null,
    excel_format: str(form, "excel_format") || null,
    consent_required: str(form, "consent_required") === "1",
    reminder_lead_days: lead,
    confirmation: (str(form, "confirmation") || "pending") as Drive["confirmation"],
  });
  const added = await (await driveRepo()).syncSequence(id);
  refresh();
  go(qs, added ? `Drive saved — ${added} reminder step${added === 1 ? "" : "s"} created.` : "Drive saved.");
}

export async function syncSequenceAction(id: string, form: FormData) {
  await actor();
  const added = await (await driveRepo()).syncSequence(id);
  refresh();
  go(back(form, `tab=drives&drive=${id}`), added ? `${added} reminder step${added === 1 ? "" : "s"} created.` : "Sequence already complete.");
}

export async function completeTaskAction(id: string, form: FormData) {
  const { name } = await actor();
  await (await driveRepo()).completeTask(id, name);
  refresh();
  go(back(form, "tab=activities"), "Activity marked done.");
}

/**
 * §13 Prepare the student sheet. The recipient must be a current HR at the company
 * with a verified email — a previous HR is never a valid destination.
 */
export async function prepareSubmissionAction(driveId: string, form: FormData) {
  const { name } = await actor();
  const qs = back(form, `tab=interest&drive=${driveId}`);
  const db = await getStore();
  const [drive] = await db.select<Drive>("placement_drives", { eq: { id: driveId } });
  if (!drive) go(qs, "Drive not found.", false);
  const [contacts, history] = await Promise.all([
    db.select<HrContact>("hr_contacts"),
    db.select<HrHistory>("hr_company_history"),
  ]);
  const allowed = excelRecipients(contacts, history, drive.company);
  const hr = allowed.find((h) => h.id === str(form, "hr_id")) ?? allowed[0];
  if (!hr) go(qs, `No current HR with a verified email at ${drive.company} — the sheet cannot be sent.`, false);
  const responses = await db.select<DriveResponse>("drive_responses", { eq: { drive_id: driveId } });
  const count = responses.filter((r) => r.response === "yes").length;
  if (!count) go(qs, "No student has registered interest in this drive yet.", false);
  await db.insert<HrSubmission>("hr_submissions", [{
    drive_id: driveId, hr_id: hr.id, recipient_email: hr.email!, student_count: count,
    file_name: `${drive.company.replace(/[^A-Za-z0-9]+/g, "_")}_Interested_Students.xlsx`,
    scheduled_at: drive.excel_due_at ?? null,
    status: drive.sending_mode === "automatic" ? "scheduled" : "awaiting_approval",
    prepared_by: name, created_at: new Date().toISOString(),
  }]);
  refresh();
  go(qs, `Sheet prepared for ${hr.full_name} (${count} student${count === 1 ? "" : "s"}).`);
}

export async function approveSubmissionAction(id: string, form: FormData) {
  const { name } = await actor();
  const db = await getStore();
  const [sub] = await db.select<HrSubmission>("hr_submissions", { eq: { id } });
  if (!sub) go("tab=interest", "Submission not found.", false);
  if (sub.status === "sent") go(back(form, "tab=interest"), "That sheet has already been sent.", false);
  await db.update<HrSubmission>("hr_submissions", { id }, { status: "scheduled", approved_by: name });
  refresh();
  go(back(form, "tab=interest"), "Sheet approved and scheduled.");
}

/** §17 Record feedback from an HR together with the action we will take. */
export async function addFeedbackAction(form: FormData) {
  const { name } = await actor();
  const hr_id = str(form, "hr_id");
  const feedback = str(form, "feedback");
  if (!hr_id || feedback.length < 3) go("tab=feedback", "Choose the HR and write the feedback.", false);
  const db = await getStore();
  const [hr] = await db.select<HrContact>("hr_contacts", { eq: { id: hr_id } });
  if (!hr) go("tab=feedback", "HR not found.", false);
  await db.insert<HrFeedback>("hr_feedback", [{
    hr_id, drive_id: str(form, "drive_id") || null, company: hr.current_company ?? null,
    feedback: feedback.slice(0, 2000), sentiment: (str(form, "sentiment") || "neutral") as HrFeedback["sentiment"],
    action: str(form, "action") || null, assigned_to: str(form, "assigned_to") || hr.assigned_to || null,
    due_on: str(form, "due_on") || null, status: "open", created_by: name, created_at: new Date().toISOString(),
  }]);
  refresh();
  go(back(form, "tab=feedback"), "Feedback recorded.");
}

export async function closeFeedbackAction(id: string, form: FormData) {
  const { name } = await actor();
  await (await getStore()).update<HrFeedback>("hr_feedback", { id }, { status: "closed", closed_by: name, closed_at: new Date().toISOString() });
  refresh();
  go(back(form, "tab=feedback"), "Feedback closed.");
}

/* -------------------------------------------------------------------------- */
/* ERP 360 reference sections: bulk HR registration and drive creation          */

/**
 * Bulk HR registration from a CSV file (exported from Excel / Google Sheets) or pasted CSV text.
 * The header row names the columns, in any order: Name, Company, Designation, Department, Official email,
 * Personal email, Mobile, LinkedIn, Location. Without a header the old order is read: Name,Company,Email,Mobile.
 * A row is skipped when the name is missing, it has neither a valid mobile nor an email, or its mobile / email /
 * LinkedIn is already on file (or earlier in the same file). A Gmail-type address given as the official email is
 * kept as the personal email. Each imported HR gets a permanent code.
 */
export async function bulkImportHrAction(form: FormData) {
  const { name } = await actor();
  const file = form.get("file");
  let text = str(form, "csv");
  if (file instanceof File && file.size > 0) {
    if (file.size > 2 * 1024 * 1024) go("tab=bulk", "The CSV file must be under 2 MB.", false);
    text = await file.text();
  }
  const rows = parseCsv(text.replace(/^\uFEFF/, "")).filter((r) => r.some((c) => c.trim()));
  if (!rows.length) go("tab=bulk", "Choose a CSV file or paste at least one row.", false);
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const hasHeader = head.some((h) => h === "name" || h === "full name" || h === "hr name");
  const col = (...names: string[]) => (hasHeader ? head.findIndex((h) => names.includes(h)) : -1);
  const idx = hasHeader
    ? {
        name: col("name", "full name", "hr name"), company: col("company", "current company", "organisation", "organization"),
        designation: col("designation", "title", "role"), department: col("department", "dept"),
        email: col("official email", "work email", "email", "email id", "official email id"), personal: col("personal email", "personal email id"),
        phone: col("mobile", "phone", "mobile number", "phone number", "contact", "contact number"),
        linkedin: col("linkedin", "linkedin profile", "linkedin url"), city: col("location", "city"),
      }
    : { name: 0, company: 1, designation: -1, department: -1, email: 2, personal: -1, phone: 3, linkedin: -1, city: -1 };
  if (idx.name < 0) go("tab=bulk", "The header row needs a Name column.", false);
  const data = hasHeader ? rows.slice(1) : rows;
  if (data.length > 500) go("tab=bulk", "Import at most 500 rows at a time.", false);
  const db = await getStore();
  const r = await repo();
  const [all, history] = await Promise.all([db.select<HrContact>("hr_contacts"), db.select<HrHistory>("hr_company_history")]);
  const seenLinks = new Set(all.map((h) => linkKey(h.linkedin)).filter(Boolean));
  let imported = 0, skipped = 0;
  const reasons: string[] = [];
  const at = (row: string[], i: number) => (i >= 0 ? (row[i] ?? "").trim() : "");
  for (const [n, row] of data.entries()) {
    const lineNo = n + (hasHeader ? 2 : 1);
    const full_name = at(row, idx.name);
    let email = at(row, idx.email);
    let personal = at(row, idx.personal);
    const phone = at(row, idx.phone);
    const linkedin = at(row, idx.linkedin);
    const skip = (why: string) => { skipped++; if (reasons.length < 5) reasons.push(`row ${lineNo}: ${why}`); };
    if (/^(na|n\/a)$/i.test(email)) email = "";
    if (/^(na|n\/a)$/i.test(personal)) personal = "";
    if (email && isFreeMail(email) && !personal) { personal = email; email = ""; }
    const okEmail = !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const okPhone = phone.replace(/\D/g, "").length >= 10;
    if (full_name.length < 2) { skip("no name"); continue; }
    if (!okEmail) { skip("invalid official email"); continue; }
    if (!email && !okPhone && !personal) { skip("no mobile or email"); continue; }
    const probe = { phone: okPhone ? phone : null, email: email || null };
    if (findDuplicates(all, probe, history).some((d) => d.on.includes("phone") || d.on.includes("email"))) { skip("mobile or email already on file"); continue; }
    if (linkedin && seenLinks.has(linkKey(linkedin))) { skip("LinkedIn already on file"); continue; }
    const res = await r.create({
      full_name, current_company: at(row, idx.company) || null, designation: at(row, idx.designation) || null,
      department: at(row, idx.department) || null, personal_email: personal || null, linkedin: linkedin || null,
      city: at(row, idx.city) || null, ...probe,
    }, name, { allowDuplicate: true });
    if (!res.ok) { skip("could not save"); continue; }
    all.push(res.hr);
    if (linkedin) seenLinks.add(linkKey(linkedin));
    imported++;
  }
  refresh();
  go("tab=bulk", `${imported} imported${skipped ? `; ${skipped} skipped (${reasons.join("; ")}${skipped > reasons.length ? "; …" : ""})` : ""}.`, imported > 0);
}

const linkKey = (v?: string | null) => (v ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[?#]/)[0].replace(/\/+$/, "");

/** CSV with quoted fields ("Sharma, Priya"), doubled quotes and line breaks inside quotes. */
function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); out.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}

/**
 * Create a placement drive from the HR module, with its HR-side configuration in one step, then
 * generate the reminder sequence. Uses the same placement_drives row the Placements page creates.
 */
export async function createHrDriveAction(form: FormData) {
  await actor();
  const company = str(form, "company");
  const job_role = str(form, "job_role");
  const retry = `tab=create-drive${company ? `&company=${encodeURIComponent(company)}` : ""}`;
  if (company.length < 2 || job_role.length < 2) go(retry, "Give the company and the role.", false);
  const date = str(form, "drive_date");
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) go(retry, "Give a valid interview date.", false);
  const mode = str(form, "interview_mode");
  if (mode && !["Online", "Offline", "Hybrid"].includes(mode)) go(retry, "Choose Online, Offline or Hybrid.", false);
  const confirmation = str(form, "confirmation") || "pending";
  if (!CONFIRMATIONS.some(([k]) => k === confirmation)) go(retry, "Choose a valid drive status.", false);
  const db = await getStore();
  const hr_id = str(form, "hr_id");
  if (hr_id) {
    const [contacts, history] = await Promise.all([db.select<HrContact>("hr_contacts"), db.select<HrHistory>("hr_company_history")]);
    if (!companyRoster(contacts, history, company).current.some((h) => h.id === hr_id))
      go(retry, `That HR is not a current HR at ${company}.`, false);
  }
  const closeD = str(form, "interest_close_date");
  const excelD = str(form, "excel_due_date");
  const d = await (await getRepo()).createDrive({
    company, job_role,
    location: str(form, "location") || undefined,
    drive_date: date || undefined,
    interview_mode: mode || undefined,
    ctc: str(form, "ctc") || undefined,
    eligibility: str(form, "eligibility") || undefined,
    status: "upcoming",
  });
  await db.update<Drive>("placement_drives", { id: d.id }, {
    hr_id: hr_id || null,
    coordinator: str(form, "coordinator") || null,
    vacancies: num(form, "vacancies"),
    interest_close_at: /^\d{4}-\d{2}-\d{2}$/.test(closeD) ? istToUtc(closeD, "10:00") : null,
    excel_due_at: /^\d{4}-\d{2}-\d{2}$/.test(excelD) ? istToUtc(excelD, "12:00") : null,
    sending_mode: str(form, "sending_mode") === "automatic" ? "automatic" : "after_approval",
    confirmation: confirmation as Drive["confirmation"],
    reminder_lead_days: 7,
  });
  const added = await (await driveRepo()).syncSequence(d.id);
  refresh();
  go(`tab=drives&drive=${d.id}`, `Drive saved${added ? ` — ${added} reminder step${added === 1 ? "" : "s"} created` : ""}.`);
}
