import type { Address } from "./types";

/** Extra profile fields kept in students.extra (jsonb). */
export interface StudentExtra {
  phone_whatsapp?: boolean;
  /** false = WhatsApp is on a different number, kept in `whatsapp`. Missing = same as the mobile number. */
  whatsapp_same?: boolean;
  whatsapp?: string;
  /** Country codes (e.g. "+1") for phone, alt_phone and whatsapp. Missing = +91. */
  phone_cc?: string;
  alt_cc?: string;
  whatsapp_cc?: string;
  /** Home district and state (Personal Information · Basic information). */
  native_district?: string;
  native_state?: string;
  /** Branch per education level (key = EDU_ROWS key), e.g. { "B.Tech / B.E": "ECE" }. */
  edu_branch?: Record<string, string>;
  /** What each education score is out of (key = EDU_ROWS key): "100" (percentage), "10", "4" or "5" (CGPA / GPA). */
  edu_scale?: Record<string, string>;
  /** Recorded-video learning: when the student started / finished each topic (key = course module id). */
  learning_dates?: Record<string, { start?: string; end?: string }>;
  /** PG / hostel / rented room the student stays in, and its owner's numbers (for emergencies). */
  pg?: { stay?: "Yes" | "No"; name?: string; owner?: string; phone?: string; phone_cc?: string; alt?: string; alt_cc?: string; whatsapp?: string; whatsapp_cc?: string };
  alt_whatsapp?: boolean;
  admin_contact?: string;
  current_same?: boolean;
  current_address?: Address;
  complementary_months?: number;
  /** Months added by renewals / approved extension requests (validity = joining + validity + complimentary + renewed). */
  renewed_months?: number;
  /** Registration step 1: official MasterVLSI social pages the student opened (key -> when) and when they confirmed following all. */
  /** opened: when each page was first opened; done: when the student confirmed following that page. */
  social?: { opened?: Record<string, string>; done?: Record<string, string>; confirmed_at?: string };
  /** The complimentary months were taken away (misconduct / office decision): validity is back to the compulsory end. */
  complimentary_cancelled?: { on: string; by: string; reason: string; months: number };
  /** Why the profile is on hold, when the ERP or the office put it there. */
  hold?: { kind: "fees" | "device" | "misconduct" | "admin"; reason: string; on: string; by: string };
  /** Misconduct recorded by the office (each one puts the profile on hold and cancels the complimentary months). */
  misconduct?: { on: string; by: string; reason: string }[];
  /** Placement fee rule for this student (blank = the ERP default in Settings). */
  placement_rule?: { unlock_pct?: number; hold_days?: number; hold_pct?: number };
  /** The day placement opened (fee paid reached the unlock %): the hold clock starts here. */
  placement_unlocked_on?: string;
  /** A super admin gave a placed student another placement chance (valid for the placements recorded at that time). */
  placement_reopen?: { on: string; by: string; placed_count: number };
  /** Devices allowed to open this student's portal, and new devices waiting for super admin approval. */
  devices?: { id: string; label: string; first_seen: string; approved_by?: string }[];
  device_requests?: { id: string; label: string; at: string }[];
  /** Validity chosen from the admin list (months); falls back to the course validity. */
  validity_months?: number;
  validity_type?: "fixed" | "extendable";
  company_designation?: string;
  /** Professional details before joining MasterVLSI (alongside students.professional). */
  before?: { designation?: string; from?: string; to?: string; location?: string };
  /** Every company worked at before joining, newest first. Replaces the single `before` entry. */
  employment?: EmploymentRow[];
  /** Placement after MasterVLSI. */
  placement?: { status?: string; company?: string; designation?: string; package?: string; doj?: string; hr_name?: string; hr_email?: string; location?: string };
  career_objective?: string;
  /** Gap in studies / career: from, to (YYYY-MM) and why. */
  career_gap?: { from?: string; to?: string; reason?: string };
  /** Every career gap. Replaces the single `career_gap` entry. */
  career_gaps?: CareerGapRow[];
  /** College students: Roll No. (shown in the education grid) and key contacts. */
  college_info?: {
    roll_no?: string; semester?: string; department?: string; hod?: string; tpo?: string; faculty?: string;
    /** From the admission form's College Details (normal and college students). */
    program?: string; student_type?: string; passout_year?: string; college?: string; tech_knowledge?: string;
  };
  /** Corporate students: employee, HR and reporting manager; billing is office-only. */
  corporate?: { employee_id?: string; tech_knowledge?: string; department?: string; hr_name?: string; hr_contact?: string; manager_name?: string; manager_contact?: string; billing?: string };
  /** Corporate students: the company's HR contacts (Professional tab). */
  corporate_hr?: { company?: string; role?: string; name?: string; phone?: string; email?: string; linkedin?: string }[];
  /** Family members' email IDs (ERP 360 family grid). */
  family_email?: { father?: string; mother?: string; spouse?: string };
  /** Academic references for background verification (BGV). */
  academic_refs?: AcademicRefRow[];
  /** Training taken elsewhere before MasterVLSI. */
  prev_training?: PrevTrainingRow[];
  /** Office remarks recorded at admission. */
  admission_remarks?: string;
  /** Filled after training validity expires. */
  alumni?: import("./types-student360").AlumniProfile;
}

export type AcademicRefRow = { level?: string; faculty?: string; designation?: string; college?: string; department?: string; phone?: string; email?: string };
export type PrevTrainingRow = { trained?: string; institute?: string; course?: string; faculty?: string; location?: string; from?: string; to?: string; fee?: string; mode?: string; reason?: string };

export type MasterCategory = "board" | "university" | "stream" | "contact_position" | "validity_months" | "designation";
export interface MasterOption { id: string; category: MasterCategory; value: string; sort: number }

export type ApplicationStatus = "applied" | "in_process" | "shortlisted" | "rejected" | "selected" | "placed";
export const APPLICATION_STATUSES: [ApplicationStatus, string][] = [
  ["applied", "Applied"], ["in_process", "In process"], ["shortlisted", "Shortlisted"], ["rejected", "Rejected"], ["selected", "Selected"], ["placed", "Placed"],
];
export interface StudentApplication {
  id: string;
  student_id: string;
  drive_id?: string | null;
  company: string;
  role?: string | null;
  applied_on: string;
  rounds: number;
  status: ApplicationStatus;
  package?: string | null;
  doj?: string | null;
  hr_name?: string | null;
  hr_email?: string | null;
  job_location?: string | null;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
}
export interface StudentNote { id: string; student_id: string; note: string; by_name?: string | null; created_at: string }

/** All 28 states and 8 union territories. */
export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand",
  "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan",
  "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
] as const;

/** Education rows: stored level key, label shown, and which master list feeds the board/university dropdown. */
/** Education levels in the ERP 360 order: 10th, 12th / PUC / Diploma, UG, then PG and PhD only when added. */
/** 10th / 12th boards: national boards, then every state board. Anything else is typed in under "Others". */
export const SCHOOL_BOARDS = [
  "CBSE", "ICSE", "ISC", "NIOS", "IB", "Cambridge (IGCSE / A Level)",
  ...["AP", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu & Kashmir", "Jharkhand",
    "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab",
    "Rajasthan", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"].map((s) => `State Board (${s})`),
] as const;

/** Score scales: percentage, Indian CGPA out of 10, US GPA out of 4, GPA out of 5. */
export const EDU_SCALES: [string, string][] = [["100", "% (out of 100)"], ["10", "CGPA out of 10"], ["4", "GPA out of 4"], ["5", "GPA out of 5"]];
/** "8.2 / 10", "85 %" — the score with what it is out of. */
export function scoreWithScale(score?: string | null, scale?: string | null) {
  if (!score) return "";
  const s = score.trim();
  if (!scale || /\/|%|out of/i.test(s)) return s;
  return scale === "100" ? `${s} %` : `${s} / ${scale}`;
}
/** A best guess for older rows saved without a scale: a % sign or a number above 10 means percentage. */
export function guessScale(score?: string | null) {
  if (!score) return "";
  const n = parseFloat(score);
  if (/%/.test(score) || n > 10) return "100";
  return Number.isFinite(n) ? "10" : "";
}

export const EDU_ROWS = [
  { key: "10th", label: "10th", list: "board" },
  { key: "12th / Diploma", label: "12th / PUC", list: "board" },
  { key: "B.Tech / B.E", label: "UG", list: "university" },
  { key: "M.Tech / PG", label: "PG", list: "university" },
  { key: "PhD", label: "PhD", list: "university" },
] as const;
/** The 12th-level row is saved as the level picked (12th, PUC or Diploma). */
export const SECONDARY_LEVELS = ["12th", "PUC", "Diploma"] as const;
/** Older rows may use other names for the same level. */
export const EDU_ALIASES: Record<string, string> = {
  "M.Tech": "M.Tech / PG", PG: "M.Tech / PG", "12th": "12th / Diploma", PUC: "12th / Diploma", Diploma: "12th / Diploma", "12th / PUC": "12th / Diploma",
  "B.E": "B.Tech / B.E", "B.Tech": "B.Tech / B.E", UG: "B.Tech / B.E",
};

/** Fields still empty in one family row (father, mother or husband): name, occupation, mobile and email. */
export function familyRowMissing(r: { name?: string | null; occupation?: string | null; phone?: string | null; email?: string | null }) {
  const blank = (v?: string | null) => !v || !String(v).trim();
  return ([["Name", r.name], ["Occupation", r.occupation], ["Mobile", r.phone], ["Email", r.email]] as const).filter(([, v]) => blank(v)).map(([l]) => l);
}

/** Index of an education level in EDU_ROWS (older level names included), or -1. */
export const eduRowIndex = (level: string) => EDU_ROWS.findIndex((r) => r.key === (EDU_ALIASES[level] ?? level));

/**
 * Fields still empty in one education row. Every row asks for institute, board / university, start and
 * passing years, % / CGPA, location and state; 12th onwards also the degree / stream, and UG onwards the branch.
 */
export function eduRowMissing(
  e: { institution?: string | null; board?: string | null; start_year?: number | null; year_of_passing?: number | null; score?: string | null; location?: string | null; state?: string | null; stream?: string | null } | undefined,
  index: number,
  branch?: string | null,
) {
  const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === "";
  const fields: [string, unknown][] = [
    ["Institute", e?.institution], ["Board / University", e?.board], ["Start year", e?.start_year], ["Passing year", e?.year_of_passing],
    ["Percentage / CGPA", e?.score], ["Location", e?.location], ["State", e?.state],
    ...(index >= 1 ? [["Degree / Stream", e?.stream] as [string, unknown]] : []),
    ...(index >= 2 ? [["Branch", branch] as [string, unknown]] : []),
  ];
  return fields.filter(([, v]) => blank(v)).map(([l]) => l);
}

/** Sections of the profile form, for the side menu. */
export const PROFILE_SECTIONS: [string, string][] = [
  ["personal", "Personal details"],
  ["contact", "Contact & access"],
  ["address", "Address"],
  ["master", "Master data"],
  ["family", "Family & emergency"],
  ["education", "Education"],
  ["college", "College details"],
  ["course", "Course & admission"],
  ["professional", "Professional info"],
];


/** One stint before joining MasterVLSI. Duration is derived from the dates, never typed. */
export interface EmploymentRow {
  company?: string; designation?: string; department?: string; domain?: string; employee_id?: string; from?: string; to?: string; ctc?: string; location?: string;
  relevant_months?: string; reason?: string;
}
export interface CareerGapRow { from?: string; to?: string; reason?: string }

/** Whole months between two YYYY-MM values; an empty `to` means "still there". */
export function monthsBetween(from?: string | null, to?: string | null): number {
  if (!from) return 0;
  const [fy, fm] = from.split("-").map(Number);
  if (!fy || !fm) return 0;
  const now = new Date();
  let ty: number, tm: number;
  if (to) {
    const parts = to.split("-").map(Number);
    if (!parts[0] || !parts[1]) return 0;
    [ty, tm] = parts;
  } else {
    ty = now.getFullYear();
    tm = now.getMonth() + 1;
  }
  return Math.max(0, (ty - fy) * 12 + (tm - fm));
}

/** Experience to show: a fresher has none, whatever an older record says. */
export const experienceOf = (pr?: { working_status?: string | null; total_exp?: string | null } | null) =>
  pr?.working_status === "Fresher" ? "—" : pr?.total_exp || "—";

export const formatExperience = (months: number) =>
  months <= 0 ? "—" : `${Math.floor(months / 12)} yr ${months % 12} mo`;

/**
 * Total experience across every stint. Overlapping stints are counted once, so two
 * jobs held in the same months do not inflate the total.
 */
export function totalExperienceMonths(rows: EmploymentRow[]): number {
  const spans = rows
    .filter((r) => r.from)
    .map((r) => {
      const [fy, fm] = r.from!.split("-").map(Number);
      const start = fy * 12 + fm;
      return { start, end: start + monthsBetween(r.from, r.to) };
    })
    .filter((x) => Number.isFinite(x.start) && x.end > x.start)
    .sort((a, b) => a.start - b.start);
  let total = 0, cursor = -Infinity;
  for (const s of spans) {
    const from = Math.max(s.start, cursor);
    if (s.end > from) total += s.end - from;
    cursor = Math.max(cursor, s.end);
  }
  return total;
}

/** Older records kept one employment entry and one gap; read them as single-row grids. */
export function employmentRows(x: StudentExtra, company?: string | null): EmploymentRow[] {
  if (x.employment?.length) return x.employment;
  const b = x.before;
  if (company || b?.designation || b?.from || b?.to || b?.location)
    return [{ company: company ?? undefined, designation: b?.designation, from: b?.from, to: b?.to, location: b?.location }];
  return [];
}
export function careerGapRows(x: StudentExtra): CareerGapRow[] {
  if (x.career_gaps?.length) return x.career_gaps;
  return x.career_gap?.from || x.career_gap?.reason ? [x.career_gap] : [];
}
