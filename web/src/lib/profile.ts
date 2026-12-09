import "server-only";
import { isFreeMail } from "./email-rules";
import type { Store } from "./store/types";
import type { Education, MasterCategory, MasterOption, Student, StudentApplication, StudentExtra, StudentNote, TpoContact } from "./types";
import { cleanCc } from "./phone";
import type { AcademicRefRow, PrevTrainingRow } from "./types-profile";
import { todayISO } from "./format";
import { EDU_ROWS, SECONDARY_LEVELS, eduRowMissing, familyRowMissing, formatExperience, monthsBetween, totalExperienceMonths, type CareerGapRow, type EmploymentRow } from "./types-profile";

export type ProfileMode = "staff" | "student";

/** Reads the enhanced profile form. Students may only change their own personal, contact, address, family, education and pre-joining details. */
/** "WhatsApp same as mobile?" — No with a number keeps that number; No without one counts as the same number. */
export const EDU_MIN_YEAR = 1900;

export function whatsappFields(form: FormData): Pick<StudentExtra, "whatsapp_same" | "whatsapp" | "whatsapp_cc" | "phone_whatsapp" | "phone_cc" | "alt_cc"> | Record<string, never> {
  const codes = {
    ...(form.has("extra.phone_cc") ? { phone_cc: cleanCc(String(form.get("extra.phone_cc"))) } : {}),
    ...(form.has("extra.alt_cc") ? { alt_cc: cleanCc(String(form.get("extra.alt_cc"))) } : {}),
  };
  if (!form.has("extra.whatsapp_same")) return codes;
  const number = String(form.get("extra.whatsapp") ?? "").trim().slice(0, 20);
  const same = form.get("extra.whatsapp_same") !== "no" || !number;
  return same
    ? { ...codes, whatsapp_same: true, whatsapp: undefined, whatsapp_cc: undefined, phone_whatsapp: true }
    : { ...codes, whatsapp_same: false, whatsapp: number, whatsapp_cc: cleanCc(String(form.get("extra.whatsapp_cc") ?? "")), phone_whatsapp: false };
}

export function parseProfileForm(form: FormData, mode: ProfileMode, current: Student) {
  // A student can't pick their employment status: corporate students are experienced, the rest are freshers.
  if (mode === "student" && form.has("pro.working_status")) form.set("pro.working_status", current.category === "corporate" ? "Experienced" : "Fresher");
  const g = (k: string) => {
    const v = form.get(k);
    return v === null ? undefined : String(v).trim();
  };
  const opt = (k: string) => g(k) || null;
  const on = (k: string) => form.get(k) === "on";
  const group = (prefix: string, keys: string[]) => Object.fromEntries(keys.map((k) => [k, g(`${prefix}.${k}`) || undefined]).filter(([, v]) => v !== undefined));

  const full_name = g("full_name");
  if (!full_name || full_name.length < 2) throw new Error("Full name is required");
  // Essential fields (red * on the form): a posted field left blank stops the save, from the portal and the office alike.
  const ESSENTIAL: [string, string][] = [
    ["phone", "Mobile"], ["email", "Email"], ["dob", "Date of birth"], ["gender", "Gender"], ["marital_status", "Marital status"],
    ["blood_group", "Blood group"], ["extra.native_state", "State"], ["nationality", "Nationality"],
    ["address.line", "Permanent address"], ["address.city", "Permanent city"], ["address.country", "Permanent country"], ["address.state", "Permanent state"], ["address.pincode", "Permanent PIN"],
    ["alt_phone", "Alternate mobile"], ["native_place", "Native place"], ["extra.native_district", "District"], ["languages", "Languages known"], ["linkedin", "LinkedIn profile"],
    ["emergency.name", "Emergency name"], ["emergency.phone", "Emergency mobile"], ["career_objective", "Career objective"],
    ["ci.department", "College department"], ["ci.hod", "HOD name"], ["ci.tpo", "TPO name"], ["ci.faculty", "Faculty coordinator"],
    ["co.employee_id", "Employee ID"], ["co.tech_knowledge", "Technical knowledge"], ["co.department", "Department"], ["co.hr_name", "HR name"],
    ["co.hr_contact", "HR contact"], ["co.manager_name", "Reporting manager"], ["co.manager_contact", "Manager contact"],
    ["current.line", "Current address"], ["current.city", "Current city"], ["current.country", "Current country"], ["current.state", "Current state"], ["current.pincode", "Current PIN"],
    ...(mode === "staff"
      ? ([["course_id", "Course"], ["admission_date", "Joining date"], ["validity_months", "Validity months"], ["payment_plan", "Number of installments"]] as [string, string][])
      : []),
  ];
  // BGV references: two per degree, every field required.
  if (form.has("bgv.present"))
    for (let i = 0; i < 6; i++) {
      const lvl = g(`bgv.${i}.level`);
      if (!lvl) continue;
      const ref = `Academic reference ${lvl} – ${i % 2 + 1}`;
      const need: [string, string][] = [["faculty", "faculty name"], ["designation", "designation"], ["college", "college name"], ["department", "department"], ["phone", "mobile number"], ["email", "official email ID"]];
      const missing = need.filter(([k]) => !g(`bgv.${i}.${k}`)).map(([, l]) => l);
      if (missing.length) throw new Error(`${ref}: fill in ${missing.join(", ")}.`);
      if (!validPhone(g(`bgv.${i}.phone`) ?? "")) throw new Error(`${ref}: enter a valid mobile number (an Indian number has 10 digits starting with 6, 7, 8 or 9).`);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(g(`bgv.${i}.email`) ?? "")) throw new Error(`${ref}: enter a valid official email ID.`);
      if (isFreeMail(g(`bgv.${i}.email`) ?? "")) throw new Error(`${ref}: the official email ID can't be a personal address (Gmail, Yahoo, Outlook…). Give the college email.`);
    }
  // The student's references must be different people: no two may share a mobile number or an email. Two professors
  // can share a name (two "Shashwat Das" at one university), so a repeated name is allowed and flagged for the office instead.
  if (form.has("bgv.present")) {
    const refs = Array.from({ length: 6 }, (_, i) => ({ i, lvl: g(`bgv.${i}.level`) })).filter((r) => r.lvl);
    const label = (r: { i: number; lvl?: string }) => `${r.lvl} reference ${r.i % 2 + 1}`;
    const same = (a: string | undefined, b: string | undefined, key: (x: string) => string) => !!a && !!b && !!key(a) && key(a) === key(b);
    for (let a = 0; a < refs.length; a++)
      for (let b = a + 1; b < refs.length; b++) {
        const [x, y] = [refs[a], refs[b]];
        const pair = `${label(x)} and ${label(y)}`;
        const field = (k: string) => [g(`bgv.${x.i}.${k}`), g(`bgv.${y.i}.${k}`)] as const;
        if (same(...field("phone"), (p) => p.replace(/\D/g, "").slice(-10))) throw new Error(`Academic references: ${pair} have the same mobile number (${g(`bgv.${x.i}.phone`)}). Each professor must have their own mobile number.`);
        if (same(...field("email"), (e) => e.trim().toLowerCase())) throw new Error(`Academic references: ${pair} have the same email (${g(`bgv.${x.i}.email`)}). Each professor must have their own official email ID.`);
      }
  }
  const blanks = ESSENTIAL.filter(([k]) => form.has(k) && !g(k)).map(([, l]) => l);
  if (blanks.length) throw new Error(`Please fill in every required (*) field. Missing — ${blanks.join(", ")}.`);
  if (form.has("pg.stay")) {
    if (!g("pg.stay")) throw new Error("PG / hostel: say whether you stay in a PG, hostel or rented room.");
    if (g("pg.stay") === "Yes") {
      const missing = ([["pg.name", "PG / hostel name"], ["pg.owner", "owner / landlord name"], ["pg.phone", "owner's mobile"], ["pg.whatsapp", "owner's WhatsApp number"]] as const).filter(([k]) => !g(k)).map(([, l]) => l);
      if (missing.length) throw new Error(`PG / hostel: fill in ${missing.join(", ")}.`);
      for (const [k, l] of [["pg.phone", "owner's mobile"], ["pg.alt", "owner's alternate mobile"], ["pg.whatsapp", "owner's WhatsApp number"]] as const)
        if (g(k) && !isNA(g(k) ?? "") && !validPhone(g(k) ?? "", g(`${k}_cc`))) throw new Error(`PG / hostel: enter a valid ${l} (an Indian number has 10 digits starting with 6, 7, 8 or 9).`);
    }
  }
  checkContactsDiffer(g, current.category);

  const address = group("address", ["line", "city", "district", "state", "pincode", "country"]);
  const currentSame = on("extra.current_same");
  const prev = current.extra ?? {};

  // Repeatable grids: a row counts only once something is filled in, and a ticked
  // Remove drops it. Experience is derived from these dates, never typed.
  const rowsOf = <T,>(prefix: string, max: number, build: (i: number) => T, filled: (v: T) => boolean): T[] =>
    Array.from({ length: max }, (_, i) => i)
      .filter((i) => !on(`${prefix}.${i}.remove`))
      .map(build)
      .filter(filled);

  const parsedEmployment: EmploymentRow[] = rowsOf<EmploymentRow>("emp", 8, (i) => ({
    company: g(`emp.${i}.company`) || undefined,
    designation: g(`emp.${i}.designation`) || undefined,
    department: g(`emp.${i}.department`) || undefined,
    domain: g(`emp.${i}.domain`) || undefined,
    employee_id: g(`emp.${i}.employee_id`) || undefined,
    // Worked out from the dates (end blank = still working), never typed.
    relevant_months: g(`emp.${i}.from`) ? String(monthsBetween(g(`emp.${i}.from`), g(`emp.${i}.to`))) : undefined,
    reason: g(`emp.${i}.reason`) || undefined,
    from: g(`emp.${i}.from`) || undefined,
    to: g(`emp.${i}.to`) || undefined,
    ctc: g(`emp.${i}.ctc`) || undefined,
    location: g(`emp.${i}.location`) || undefined,
  }), (r) => Boolean(r.company || r.designation || r.from));
  // A fresher has no job history: rows left over from an earlier "Experienced" are dropped on save.
  const employment: EmploymentRow[] = g("pro.working_status") === "Fresher" ? [] : parsedEmployment;

  const career_gaps: CareerGapRow[] = rowsOf<CareerGapRow>("gap", 5, (i) => ({
    from: g(`gap.${i}.from`) || undefined,
    to: g(`gap.${i}.to`) || undefined,
    reason: g(`gap.${i}.reason`) || undefined,
  }), (r) => Boolean(r.from || r.reason));

  const academic_refs: AcademicRefRow[] = rowsOf<AcademicRefRow>("bgv", 6, (i) => ({
    level: g(`bgv.${i}.level`) || undefined,
    faculty: g(`bgv.${i}.faculty`) || undefined,
    designation: g(`bgv.${i}.designation`) || undefined,
    college: g(`bgv.${i}.college`) || undefined,
    department: g(`bgv.${i}.department`) || undefined,
    phone: g(`bgv.${i}.phone`) || undefined,
    email: g(`bgv.${i}.email`) || undefined,
  }), (r) => Boolean(r.faculty || r.phone || r.email));

  // Experienced: at least one job, and each job needs its key details.
  if (form.has("emp.present") && g("pro.working_status") && g("pro.working_status") !== "Fresher") {
    const need: [keyof EmploymentRow, string][] = [["company", "Company"], ["designation", "Designation"], ["department", "Department"], ["domain", "Domain"], ["employee_id", "Employee ID"], ["location", "Location"], ["from", "Start date"], ["ctc", "Annual CTC (₹ LPA)"], ["reason", "Reason for leaving"]];
    if (!employment.length) throw new Error("Employment status is Experienced: add your employment history (company, designation, start date…), or change the status to Fresher.");
    employment.forEach((row, n) => {
      const missing = need.filter(([k]) => !row[k]).map(([, l]) => l);
      if (missing.length) throw new Error(`Employment history, job ${n + 1}${row.company ? ` (${row.company})` : ""}: fill in ${missing.join(", ")}.`);
      if (row.to && row.from && row.to < row.from) throw new Error(`Employment history, job ${n + 1}: the end date can't be before the start date.`);
    });
    // Jobs can't overlap: one job must end (same month allowed) before the next starts. A blank end = still working.
    const spans = employment.filter((r) => r.from).map((r) => ({ name: r.company ?? "a job", from: r.from!, to: r.to || "9999-12" })).sort((a, b) => a.from.localeCompare(b.from));
    for (let k = 1; k < spans.length; k++)
      if (spans[k].from < spans[k - 1].to)
        throw new Error(`Employment history: ${spans[k].name} (from ${spans[k].from}) overlaps ${spans[k - 1].name} (${spans[k - 1].from} to ${spans[k - 1].to === "9999-12" ? "present" : spans[k - 1].to}). Check the dates.`);
  }
  // Corporate HR contacts (corporate students who are not freshers): every field of every row, at least one row.
  if (form.has("chr.present") && g("pro.working_status") && g("pro.working_status") !== "Fresher") {
    const rows = Array.from({ length: 8 }, (_, i) => i).filter((i) => !on(`chr.${i}.remove`) && ["name", "phone", "email", "linkedin"].some((k) => g(`chr.${i}.${k}`)));
    // Required for corporate students; other experienced students may add them (optional).
    const need = current.category === "corporate";
    if (!rows.length && need) throw new Error("Company referrals: add at least one contact (HR, recruiter or manager).");
    // Corporate: one referral from each company in the employment history.
    const given = new Set(rows.map((i) => (g(`chr.${i}.company`) ?? "").trim().toLowerCase()));
    const without = [...new Set(employment.map((r) => (r.company ?? "").trim()).filter(Boolean))].filter((c) => !given.has(c.toLowerCase()));
    if (need && without.length) throw new Error(`Corporate referrals: add a contact for ${without.join(", ")} (one referral from each company you worked at).`);
    for (const i of rows) {
      const missing = ([["company", "Company"], ["role", "Role"], ["name", "Name"], ["phone", "Mobile"], ["email", "Email"], ["linkedin", "LinkedIn profile"]] as const).filter(([k]) => !g(`chr.${i}.${k}`)).map(([, l]) => l);
      if (missing.length) throw new Error(`Corporate referral ${i + 1}: fill in ${missing.join(", ")} (type NA if not applicable).`);
    }
    for (const i of rows) {
      const raw = g(`chr.${i}.linkedin`) ?? "";
      const li = isNA(raw) ? "" : linkedinKey(raw);
      if (li && !/linkedin\.com\/(in|pub)\/[^/]+/.test(li))
        throw new Error(`Corporate referral ${i + 1}${g(`chr.${i}.name`) ? ` (${g(`chr.${i}.name`)})` : ""}: enter their LinkedIn profile link, like linkedin.com/in/their-name, or NA.`);
    }
  }
  // Career gaps: any row added needs its start, end and reason.
  for (let i = 0; i < 5; i++) {
    if (on(`gap.${i}.remove`) || !["from", "to", "reason"].some((k) => g(`gap.${i}.${k}`))) continue;
    const missing = ([["from", "Start date"], ["to", "End date"], ["reason", "Reason"]] as const).filter(([k]) => !g(`gap.${i}.${k}`)).map(([, l]) => l);
    if (missing.length) throw new Error(`Career gap ${i + 1}: fill in ${missing.join(", ")}.`);
  }
  // Previous training: each row added needs every field except the dates (type NA when not applicable).
  for (let i = 0; i < 6; i++) {
    if (on(`ptr.${i}.remove`) || !["institute", "course", "faculty", "location", "fee", "reason", "from", "to"].some((k) => g(`ptr.${i}.${k}`))) continue;
    const missing = ([["trained", "Previously trained"], ["institute", "Institute"], ["course", "Course"], ["faculty", "Faculty"], ["location", "Location"], ["fee", "Fee paid"], ["mode", "Mode"], ["reason", "Reason"]] as const)
      .filter(([k]) => !g(`ptr.${i}.${k}`)).map(([, l]) => l);
    if (missing.length) throw new Error(`Previous training, row ${i + 1}: fill in ${missing.join(", ")} (type NA if not applicable).`);
  }
  const prev_training: PrevTrainingRow[] = rowsOf<PrevTrainingRow>("ptr", 6, (i) => ({
    trained: g(`ptr.${i}.trained`) || undefined,
    institute: g(`ptr.${i}.institute`) || undefined,
    course: g(`ptr.${i}.course`) || undefined,
    faculty: g(`ptr.${i}.faculty`) || undefined,
    location: g(`ptr.${i}.location`) || undefined,
    from: g(`ptr.${i}.from`) || undefined,
    to: g(`ptr.${i}.to`) || undefined,
    fee: g(`ptr.${i}.fee`) || undefined,
    mode: g(`ptr.${i}.mode`) || undefined,
    reason: g(`ptr.${i}.reason`) || undefined,
  }), (r) => Boolean(r.institute || r.course));

  const extra: StudentExtra = {
    ...prev,
    phone_whatsapp: on("extra.phone_whatsapp"),
    alt_whatsapp: on("extra.alt_whatsapp"),
    ...whatsappFields(form),
    current_same: currentSame,
    ...(form.has("pg.stay")
      ? { pg: g("pg.stay") === "Yes"
          ? { stay: "Yes" as const, name: g("pg.name") || undefined, owner: g("pg.owner") || undefined,
              phone: g("pg.phone") || undefined, phone_cc: g("pg.phone_cc") || undefined, alt: g("pg.alt") || undefined, alt_cc: g("pg.alt_cc") || undefined,
              whatsapp: g("pg.whatsapp") || undefined, whatsapp_cc: g("pg.whatsapp_cc") || undefined }
          : { stay: "No" as const } }
      : {}),
    current_address: currentSame ? address : group("current", ["line", "city", "district", "state", "pincode", "country"]),
    ...(form.has("before.designation")
      ? { before: { designation: g("before.designation") || undefined, from: g("before.from") || undefined, to: g("before.to") || undefined, location: g("before.location") || undefined } }
      : {}),
    ...(form.has("emp.present") ? { employment } : {}),
    ...(form.has("career_objective") ? { career_objective: g("career_objective")?.slice(0, 500) || undefined } : {}),
    ...(form.has("emp.present") || form.has("gaps.present") ? { career_gaps } : {}),
    ...(form.has("gap.from") ? { career_gap: group("gap", ["from", "to", "reason"]) } : {}),
    ...(form.has("extra.native_district") ? { native_district: g("extra.native_district") || undefined, native_state: g("extra.native_state") || undefined } : {}),
    ...(form.has("edu.present")
      ? {
          edu_branch: Object.fromEntries(EDU_ROWS.map((r, i) => [r.key, g(`edu.${i}.branch`) || ""]).filter(([, v]) => v)),
          edu_scale: Object.fromEntries(EDU_ROWS.map((r, i) => [r.key, g(`edu.${i}.scale`) || ""]).filter(([, v]) => v)),
        }
      : {}),
    ...(form.has("famemail.present") ? { family_email: group("famemail", ["father", "mother", "spouse"]) } : {}),
    ...(form.has("bgv.present") ? { academic_refs } : {}),
    ...(form.has("ptr.present") ? { prev_training } : {}),
    // Recorded-video learning: student start / end per topic (lp.<moduleId>.start / .end).
    ...(form.has("lp.present")
      ? {
          learning_dates: Object.fromEntries(
            [...new Set([...form.keys()].map((k) => k.match(/^lp\.([\w-]+)\.(?:start|end)$/)?.[1]).filter(Boolean) as string[])]
              .map((id) => [id, { start: g(`lp.${id}.start`) || undefined, end: g(`lp.${id}.end`) || undefined }])
              .filter(([, d]) => (d as { start?: string; end?: string }).start || (d as { start?: string; end?: string }).end),
          ),
        }
      : {}),
    ...(form.has("chr.present")
      ? { corporate_hr: rowsOf("chr", 8, (i) => ({ company: g(`chr.${i}.company`) || undefined, role: g(`chr.${i}.role`) || undefined, name: g(`chr.${i}.name`) || undefined, phone: g(`chr.${i}.phone`) || undefined, email: g(`chr.${i}.email`) || undefined, linkedin: g(`chr.${i}.linkedin`) || undefined }), (r) => Boolean(r.name || r.phone || r.email || r.linkedin)) }
      : {}),
    ...(form.has("extra.admission_remarks") ? { admission_remarks: g("extra.admission_remarks")?.slice(0, 500) || undefined } : {}),
    ...(form.has("ci.roll_no") ? { college_info: { ...(prev.college_info ?? {}), ...Object.fromEntries(["roll_no", "semester", "department", "hod", "tpo", "faculty"].map((k) => [k, g(`ci.${k}`) || undefined])) } } : {}),
    ...(form.has("co.employee_id") ? { corporate: { ...group("co", ["employee_id", "tech_knowledge", "department", "hr_name", "hr_contact", "manager_name", "manager_contact"]), ...(mode === "staff" ? group("co", ["billing"]) : prev.corporate?.billing ? { billing: prev.corporate.billing } : {}) } } : {}),
  };
  if (mode === "staff") {
    extra.admin_contact = g("extra.admin_contact") || undefined;
    extra.complementary_months = g("extra.complementary_months") ? Number(g("extra.complementary_months")) : 0;
    if (Number(g("validity_months")) > 0) extra.validity_months = Number(g("validity_months"));
    extra.validity_type = g("extra.validity_type") === "extendable" ? "extendable" : "fixed";
    extra.company_designation = g("extra.company_designation") || undefined;
    extra.placement = group("after", ["status", "company", "designation", "package", "doj", "hr_name", "hr_email", "location"]);
  }

  const patch: Partial<Student> = {
    full_name,
    dob: opt("dob"),
    gender: opt("gender"),
    marital_status: opt("marital_status"),
    blood_group: opt("blood_group"),
    nationality: opt("nationality"),
    languages: (g("languages") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    native_place: opt("native_place"),
    phone: opt("phone"),
    alt_phone: opt("alt_phone"),
    email: opt("email"),
    alt_email: opt("alt_email"),
    linkedin: opt("linkedin"),
    address,
    family: group("family", ["father_name", "father_occupation", "father_phone", "mother_name", "mother_occupation", "mother_phone"]),
    emergency: group("emergency", ["name", "relation", "phone"]),
    spouse: form.has("spouse.name") ? group("spouse", ["name", "occupation", "phone"]) : (current.spouse ?? {}),
    professional: {
      ...(current.professional ?? {}),
      ...group("pro", ["working_status", "company", "total_exp", "relevant_exp", "current_ctc", "expected_ctc", "notice_period", "preferred_location", "interview_mode"]),
      // The grid is the source of truth for duration, so it wins over any posted value.
      ...(form.has("emp.present") ? { total_exp: formatExperience(totalExperienceMonths(employment)) } : {}),
      ...(g("pro.working_status") === "Fresher" ? { total_exp: "—", relevant_exp: undefined, current_ctc: undefined, notice_period: undefined } : {}),
      relocate: on("pro.relocate"),
    },
    extra,
  };
  if (mode === "staff") {
    // The category is decided at admission and can't be changed afterwards; only a record without one takes the posted value.
    const cat = current.category || g("category");
    Object.assign(patch, {
      ...(cat ? { category: (["normal", "college", "corporate"].includes(cat) ? cat : "normal") as Student["category"] } : {}),
      ...(form.has("branch_id") ? { branch_id: opt("branch_id") } : {}),
      ...(form.has("college_id") ? { college_id: cat === "college" ? opt("college_id") : null } : {}),
      ...(form.has("client_id") ? { client_id: cat === "corporate" ? opt("client_id") : null } : {}),
      course_id: opt("course_id"),
      batch_id: opt("batch_id"),
      training_mode: (g("training_mode") as Student["training_mode"]) || "hybrid",
      admission_date: (() => { const d = g("admission_date"); if (d && d > todayISO()) throw new Error("Joining date can't be in the future."); return d || current.admission_date; })(),
      // The form works this out (joining date + validity + complimentary + renewed months).
      validity_end: opt("validity_end"),
      payment_plan: opt("payment_plan"),
      referred_by: opt("referred_by"),
      lead_source: opt("lead_source"),
      ...(form.has("counsellor_id") ? { counsellor_id: opt("counsellor_id") } : {}),
      placement_consent: on("placement_consent"),
      placement_eligible: on("placement_eligible"),
    } satisfies Partial<Student>);
  }

  const num = (k: string) => (g(k) ? Number(g(k)) : null);
  const picked = g("edu.1.level");
  const education: Omit<Education, "id" | "student_id">[] = EDU_ROWS.map((r, i) => ({
    // The 12th-level row keeps the level chosen in the grid (12th, PUC or Diploma).
    level: i === 1 && picked && (SECONDARY_LEVELS as readonly string[]).includes(picked) ? picked : r.key,
    board: opt(`edu.${i}.board`),
    stream: opt(`edu.${i}.stream`),
    institution: opt(`edu.${i}.institution`),
    start_year: num(`edu.${i}.start`),
    end_year: num(`edu.${i}.end`),
    year_of_passing: num(`edu.${i}.year`),
    score: opt(`edu.${i}.score`),
    state: opt(`edu.${i}.state`),
    location: form.has(`edu.${i}.location`) ? opt(`edu.${i}.location`) : opt(`edu.${i}.state`),
  }));

  // Years must be real: 1900 to this year, and the passing year after the start year.
  const maxYear = new Date().getFullYear();
  EDU_ROWS.forEach((r, i) => {
    const label = i === 1 ? picked || "12th / PUC" : r.label;
    const { start_year: from, year_of_passing: to } = education[i];
    for (const [y, what] of [[from, "start year"], [to, "passing year"]] as const) {
      if (y !== null && y !== undefined && (!Number.isInteger(y) || y < EDU_MIN_YEAR || y > maxYear)) throw new Error(`${label} ${what} must be between ${EDU_MIN_YEAR} and ${maxYear}.`);
    }
    if (from && to && to <= from) throw new Error(`${label}: passing year (${to}) must be after the start year (${from}).`);
  });

  // Levels in order: 10th → 12th / PUC / Diploma → UG → PG → PhD. Each level starts no earlier than the previous
  // level's passing year and is passed after it, so 10th starts first and the highest degree is passed last.
  const levelName = (i: number) => (i === 1 ? picked || "12th / PUC" : EDU_ROWS[i].label);
  let last = -1;
  EDU_ROWS.forEach((_, i) => {
    const row = education[i];
    if (!row.start_year && !row.year_of_passing) return;
    if (last >= 0) {
      const before = education[last];
      if (row.start_year && before.year_of_passing && row.start_year < before.year_of_passing)
        throw new Error(`${levelName(i)} start year (${row.start_year}) can't be before the ${levelName(last)} passing year (${before.year_of_passing}). Check that the years are not swapped.`);
      if (row.year_of_passing && before.year_of_passing && row.year_of_passing <= before.year_of_passing)
        throw new Error(`${levelName(i)} passing year (${row.year_of_passing}) must be after the ${levelName(last)} passing year (${before.year_of_passing}).`);
    }
    last = i;
  });

  // Every field of each education row is required: 10th, 12th and UG always, PG and PhD once added.
  if (form.has("edu.present")) {
    const gaps = EDU_ROWS.flatMap((r, i) => {
      if (i > 2 && !form.has(`edu.${i}.institution`)) return [];
      const missing = eduRowMissing(education[i], i, g(`edu.${i}.branch`));
      return missing.length ? [`${i === 1 ? picked || "12th / PUC" : r.label}: ${missing.join(", ")}`] : [];
    });
    if (gaps.length) throw new Error(`Please fill in every education field. Missing — ${gaps.join("; ")}.`);
    // Each score says what it is out of (8.2 / 10 and 3.2 / 4 are very different), and can't be above it.
    EDU_ROWS.forEach((r, i) => {
      const score = education[i].score;
      if (!score || !form.has(`edu.${i}.scale`)) return;
      const name = i === 1 ? picked || "12th / PUC" : r.label;
      const scale = g(`edu.${i}.scale`);
      if (!scale) throw new Error(`${name}: choose what the score is out of (% , CGPA out of 10, GPA out of 4 or 5).`);
      const n = parseFloat(score);
      if (Number.isFinite(n) && (n < 0 || n > Number(scale))) throw new Error(`${name}: a score of ${score} can't be more than ${scale === "100" ? "100 %" : `${scale}`}. Check the score or what it is out of.`);
    });
  }

  // Father, mother and (when shown) husband rows need every field: name, occupation, mobile and email.
  if (form.has("family.father_name")) {
    const rows: [string, string][] = [["Father", "family.father_"], ["Mother", "family.mother_"], ...(form.has("spouse.name") ? [["Husband", "spouse."] as [string, string]] : [])];
    const gaps = rows.flatMap(([label, pre]) => {
      const key = pre === "spouse." ? "spouse" : pre.slice(7, -1);
      const missing = familyRowMissing({ name: g(`${pre}name`), occupation: g(`${pre}occupation`), phone: g(`${pre}phone`), email: g(`famemail.${key}`) });
      return missing.length ? [`${label}: ${missing.join(", ")}`] : [];
    });
    if (gaps.length) throw new Error(`Please fill in every family field. Missing — ${gaps.join("; ")}.`);
  }

  const refs = mode === "staff" ? { zoom: g("ref.zoom")?.toLowerCase() || null, teamviewer: opt("ref.teamviewer"), biometric: opt("ref.biometric") } : null;

  const contacts = [0, 1, 2, 3, 4].map((i) => ({
    id: g(`contact.${i}.id`) || undefined,
    designation: g(`contact.${i}.position`) || "",
    name: g(`contact.${i}.name`) || "",
    phone: g(`contact.${i}.phone`) || null,
    email: g(`contact.${i}.email`) || null,
    remove: on(`contact.${i}.remove`),
  }));

  return { patch, education, refs, contacts };
}

export function createProfileRepo(db: Store) {
  return {
    async options(): Promise<Record<MasterCategory, string[]>> {
      const rows = await db.select<MasterOption>("master_options", { order: { column: "sort" } });
      const out = { board: [], university: [], stream: [], contact_position: [], validity_months: [], designation: [] } as Record<MasterCategory, string[]>;
      for (const r of rows) out[r.category]?.push(r.value);
      for (const k of Object.keys(out) as MasterCategory[]) if (k !== "validity_months") out[k].sort((a, b) => a.localeCompare(b));
      out.validity_months.sort((a, b) => Number(a) - Number(b));
      return out;
    },
    async addOption(category: MasterCategory, value: string) {
      const v = value.trim();
      if (!v) throw new Error("Enter a value");
      if (category === "validity_months" && !(Number(v) > 0)) throw new Error("Validity must be a number of months");
      const existing = await db.select<MasterOption>("master_options", { eq: { category, value: v } });
      if (!existing.length) await db.insert<MasterOption>("master_options", [{ category, value: v, sort: 100, created_at: new Date().toISOString() } as Partial<MasterOption>]);
      return v;
    },
    removeOption: (category: MasterCategory, value: string) => db.remove("master_options", { category, value }),

    applications: (studentId: string) => db.select<StudentApplication>("student_applications", { eq: { student_id: studentId }, order: { column: "applied_on", ascending: false } }),
    async saveApplication(a: Partial<StudentApplication> & { student_id: string }) {
      const now = new Date().toISOString();
      if (a.id) await db.update<StudentApplication>("student_applications", { id: a.id }, { ...a, updated_at: now });
      else await db.insert<StudentApplication>("student_applications", [{ status: "applied", rounds: 0, applied_on: now.slice(0, 10), ...a, created_at: now, updated_at: now }]);
    },
    removeApplication: (id: string) => db.remove("student_applications", { id }),

    notes: (studentId: string) => db.select<StudentNote>("student_notes", { eq: { student_id: studentId }, order: { column: "created_at", ascending: false } }),
    addNote: (studentId: string, note: string, by: string) => db.insert<StudentNote>("student_notes", [{ student_id: studentId, note, by_name: by, created_at: new Date().toISOString() }]),

    collegeContacts: (collegeId: string) => db.select<TpoContact>("tpo_contacts", { eq: { college_id: collegeId }, order: { column: "created_at" } }),
    async saveCollegeContacts(collegeId: string, contacts: { id?: string; designation: string; name: string; phone: string | null; email: string | null; remove: boolean }[]) {
      for (const c of contacts) {
        if (c.id && c.remove) await db.remove("tpo_contacts", { id: c.id });
        else if (c.id) await db.update<TpoContact>("tpo_contacts", { id: c.id }, { designation: c.designation || null, name: c.name, phone: c.phone, email: c.email });
        else if (c.name) await db.insert<TpoContact>("tpo_contacts", [{ college_id: collegeId, designation: c.designation || null, name: c.name, phone: c.phone, email: c.email, is_primary: false, active: true, created_at: new Date().toISOString() } as Partial<TpoContact>]);
      }
    },
  };
}

/** A LinkedIn link reduced to "linkedin.com/in/name" for comparing; "" for blank or NA. */
const linkedinKey = (v: string) =>
  v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[?#]/)[0].replace(/\/+$/, "");
/**
 * A real phone number: an Indian one (+91 or no code) has 10 digits starting 6–9 (a leading 0 or 91 is fine);
 * another country's number has 8–15 digits with its code. "cc" is the code from a separate country-code box.
 */
export function validPhone(v: string, cc?: string) {
  const t = v.trim();
  const d = t.replace(/\D/g, "");
  const india = t.startsWith("+") ? /^\+91(\D|$)|^\+91[6-9]\d{9}$/.test(t.replace(/\s|-/g, " ").replace(/^\+91 ?(?=[6-9]\d{9}$)/, "+91 ")) || /^\+91[6-9]\d{9}$/.test(t.replace(/[\s-]/g, "")) : !cc || cc.replace(/\s/g, "") === "+91";
  if (india) return /^(?:91|0)?[6-9]\d{9}$/.test(d);
  return d.length >= 8 && d.length <= 15;
}

const isNA = (v: string) => ["", "na", "n/a", "-"].includes(v.trim().toLowerCase());

/**
 * Every person on the profile has their own mobile number, email and LinkedIn profile: the student's mobile, alternate
 * and WhatsApp numbers, parents, spouse, an emergency contact who is not family, academic references and corporate
 * referrals can't repeat one another ("NA" aside). The student's LinkedIn must be a profile link.
 */
export function checkContactsDiffer(g: (k: string) => string | undefined, _category?: string | null) {
  const v = (k: string) => g(k) ?? "";
  const phones: [string, string][] = [["Mobile", v("phone")], ["Alternate mobile", v("alt_phone")]];
  if (v("extra.whatsapp_same") === "no") phones.push(["WhatsApp number", v("extra.whatsapp")]);
  if (v("pg.stay") === "Yes") phones.push(["PG owner's mobile", v("pg.phone")], ["PG owner's alternate mobile", v("pg.alt")]);
  phones.push(["Father's mobile", v("family.father_phone")], ["Mother's mobile", v("family.mother_phone")], ["Spouse's mobile", v("spouse.phone")]);
  // The emergency contact is often a parent or spouse (same number is fine), but never the student's own number.
  const digits = (x: string) => x.replace(/\D/g, "").slice(-10);
  const em = digits(v("emergency.phone"));
  if (em && !isNA(v("emergency.phone"))) {
    const own = phones.slice(0, v("extra.whatsapp_same") === "no" ? 3 : 2).find(([, n]) => n && digits(n) === em);
    if (own) throw new Error(`Same mobile number used twice: ${own[0]} and Emergency contact mobile (${v("emergency.phone").trim()}). The emergency contact must be someone else's number.`);
  }
  if (v("pg.stay") === "Yes" && v("pg.whatsapp")) {
    const w = v("pg.whatsapp").replace(/\D/g, "").slice(-10);
    const own = phones.slice(0, v("extra.whatsapp_same") === "no" ? 3 : 2).find(([, n]) => n && n.replace(/\D/g, "").slice(-10) === w);
    if (own) throw new Error(`Same mobile number used twice: ${own[0]} and PG owner's WhatsApp number (${v("pg.whatsapp").trim()}). Each one must be different.`);
  }
  const emails: [string, string][] = [["Email", v("email")], ["Father's email", v("famemail.father")], ["Mother's email", v("famemail.mother")], ["Spouse's email", v("famemail.spouse")]];
  const links: [string, string][] = [["LinkedIn profile", v("linkedin")]];
  for (let i = 0; i < 6; i++) {
    const lvl = v(`bgv.${i}.level`);
    if (!lvl) continue;
    const who = `Academic reference ${lvl} – ${i % 2 + 1}`;
    phones.push([`${who} mobile`, v(`bgv.${i}.phone`)]);
    emails.push([`${who} email`, v(`bgv.${i}.email`)]);
  }
  if (v("pro.working_status") && v("pro.working_status") !== "Fresher")
    for (let i = 0; i < 8; i++) {
      if (v(`chr.${i}.remove`) === "on" || !["name", "phone", "email", "linkedin"].some((k) => v(`chr.${i}.${k}`))) continue;
      const who = `Corporate referral ${v(`chr.${i}.name`) || i + 1}${v(`chr.${i}.company`) ? ` (${v(`chr.${i}.company`)})` : ""}`;
      phones.push([`${who} mobile`, v(`chr.${i}.phone`)]);
      emails.push([`${who} email`, v(`chr.${i}.email`)]);
      links.push([`${who} LinkedIn`, v(`chr.${i}.linkedin`)]);
    }
  const li = v("linkedin");
  if (li && !isNA(li) && !/linkedin\.com\/(in|pub)\/[^/]+/.test(linkedinKey(li)))
    throw new Error("LinkedIn profile: enter your own profile link, like linkedin.com/in/your-name (not a search or home page link).");
  const dup = (what: string, list: [string, string][], key: (x: string) => string) => {
    const seen = new Map<string, string>();
    for (const [label, raw] of list) {
      if (isNA(raw)) continue;
      const k = key(raw);
      if (!k) continue;
      const first = seen.get(k);
      if (first) throw new Error(`Same ${what} used twice: ${first} and ${label} (${raw.trim()}). Each one must be different — write NA if there is no other ${what}.`);
      seen.set(k, label);
    }
  };
  dup("mobile number", phones, (x) => x.replace(/\D/g, "").slice(-10));
  dup("email", emails, (x) => x.trim().toLowerCase());
  dup("LinkedIn profile", links, linkedinKey);
}
