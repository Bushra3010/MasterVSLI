export * from "./types-crm";
export * from "./types-profile";
export * from "./types-calendar";
export * from "./types-incentives";
export * from "./types-rewards";
export * from "./types-student360";
export * from "./types-leads";
export * from "./types-colleges";
export * from "./types-hr";
import type { Company, FeeAccount, StudentCategory } from "./types-crm";
export type Role = "super_admin" | "admin" | "staff" | "student" | "college";
export type StudentStatus = "active" | "on_hold" | "expired" | "completed" | "dropped";
export type TrainingMode = "online" | "offline" | "hybrid";
export type Channel = "zoom" | "teamviewer" | "biometric" | "placement" | "portal";
export type AttendanceSource = "zoom" | "teamviewer" | "biometric" | "manual";
export type InstallmentStatus = "pending" | "partial" | "paid" | "overdue";
export type DriveStatus = "upcoming" | "open" | "closed";
export type DriveResponseValue = "pending" | "yes" | "no";
export type LetterTemplate =
  | "training_certificate"
  | "internship_offer"
  | "internship_completion"
  | "admission_confirmation"
  | "placement_confirmation"
  | "student_id_card"
  | "visiting_card"
  | "staff_offer"
  | "payslip"
  | "service_agreement"
  | "experience_letter";

export const CHANNELS: Channel[] = ["zoom", "teamviewer", "biometric", "placement", "portal"];

export interface Address {
  line?: string;
  city?: string;
  district?: string;
  state?: string;
  pincode?: string;
  country?: string;
}
export interface Family {
  father_name?: string;
  father_occupation?: string;
  father_phone?: string;
  mother_name?: string;
  mother_occupation?: string;
  mother_phone?: string;
}
export interface Person {
  name?: string;
  relation?: string;
  occupation?: string;
  phone?: string;
}
export interface Professional {
  working_status?: string;
  company?: string;
  total_exp?: string;
  relevant_exp?: string;
  current_ctc?: string;
  expected_ctc?: string;
  notice_period?: string;
  preferred_location?: string;
  relocate?: boolean;
  interview_mode?: string;
}

export interface Student {
  counsellor_id?: string | null;
  id: string;
  user_id?: string | null;
  enrollment_no: string;
  status: StudentStatus;
  full_name: string;
  dob?: string | null;
  gender?: string | null;
  marital_status?: string | null;
  blood_group?: string | null;
  nationality?: string | null;
  languages?: string[] | null;
  native_place?: string | null;
  phone?: string | null;
  alt_phone?: string | null;
  email?: string | null;
  alt_email?: string | null;
  linkedin?: string | null;
  resume_url?: string | null;
  address: Address;
  family: Family;
  spouse: Person;
  emergency: Person;
  professional: Professional;
  course_id?: string | null;
  batch_id?: string | null;
  training_mode: TrainingMode;
  admission_date: string;
  validity_end?: string | null;
  total_fee: number;
  payment_plan?: string | null;
  referred_by?: string | null;
  lead_source?: string | null;
  placement_consent: boolean;
  placement_eligible: boolean;
  category?: StudentCategory;
  branch_id?: string | null;
  college_id?: string | null;
  client_id?: string | null;
  placement_group?: "none" | "requested" | "added";
  extra?: import("./types-profile").StudentExtra;
  profile_verified_by?: string | null;
  profile_verified_at?: string | null;
  updated_at?: string;
  created_at?: string;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  duration_months: number;
  validity_months: number;
  fee: number;
  syllabus?: string | null;
}
export interface Batch {
  id: string;
  course_id: string;
  name: string;
  mode: TrainingMode;
  start_date?: string | null;
}
export interface Vendor {
  id: string;
  parent_id?: string | null;
  name: string;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
}
export interface Education {
  id: string;
  student_id: string;
  level: string;
  institution?: string | null;
  board?: string | null;
  stream?: string | null;
  year_of_passing?: number | null;
  score?: string | null;
  location?: string | null;
  start_year?: number | null;
  end_year?: number | null;
  state?: string | null;
}
export interface AccessRow {
  student_id: string;
  channel: Channel;
  enabled: boolean;
  external_ref?: string | null;
}
export interface AccessEvent {
  id: number;
  student_id: string;
  action: string;
  reason?: string | null;
  created_at: string;
}
export interface AttendanceRecord {
  id: number;
  student_id: string;
  source: AttendanceSource;
  session_date: string;
  check_in?: string | null;
  check_out?: string | null;
  duration_minutes: number;
  external_ref?: string | null;
}
export interface Allocation {
  id: string;
  student_id: string;
  vendor_id: string;
  amount: number;
  account?: FeeAccount;
}
export interface Installment {
  id: string;
  allocation_id: string;
  student_id: string;
  sub_vendor_id?: string | null;
  seq: number;
  due_date: string;
  amount: number;
  paid_amount: number;
  status: InstallmentStatus;
}
export interface Payment {
  id: string;
  installment_id: string;
  student_id: string;
  amount: number;
  mode: string;
  reference?: string | null;
  paid_at: string;
}
export interface Drive {
  id: string;
  company: string;
  job_role: string;
  location?: string | null;
  drive_date?: string | null;
  interview_mode?: string | null;
  ctc?: string | null;
  eligibility?: string | null;
  status: DriveStatus;
  sheet_id?: string | null;
  created_at?: string;
  /** HR Management 360° drive configuration (see HrDriveConfig). */
  hr_id?: string | null;
  coordinator?: string | null;
  vacancies?: number;
  qualification?: string | null;
  branches?: string | null;
  passout?: string | null;
  experience?: string | null;
  interest_close_at?: string | null;
  excel_due_at?: string | null;
  sending_mode?: "after_approval" | "automatic";
  jd_url?: string | null;
  excel_format?: string | null;
  consent_required?: boolean;
  reminder_lead_days?: number;
  confirmation?: "pending" | "tentative" | "confirmed" | "postponed" | "cancelled";
}
export interface DriveResponse {
  drive_id: string;
  student_id: string;
  response: DriveResponseValue;
  stage?: string | null;
  synced_to_sheet: boolean;
  synced_at?: string | null;
  resume_id?: string | null;
  updated_at?: string;
}
export interface Staff {
  id: string;
  user_id?: string | null;
  company?: Company;
  branch_id?: string | null;
  source_student_id?: string | null;
  employee_code: string;
  full_name: string;
  designation?: string | null;
  department?: string | null;
  joining_date?: string | null;
  monthly_salary?: number | null;
  email?: string | null;
  phone?: string | null;
  /** Deactivated staff keep their history but get no new work. */
  active?: boolean;
  counsellor?: boolean;
  lead_capacity?: number;
}
export interface Letter {
  id: string;
  serial_no: string;
  template: LetterTemplate;
  student_id?: string | null;
  staff_id?: string | null;
  data: Record<string, string>;
  issued_at: string;
  revoked: boolean;
}
export interface NotificationRow {
  id: number;
  student_id: string;
  kind: string;
  channel: string;
  sent_at?: string | null;
  created_at: string;
}

// ---- composite read models -------------------------------------------------
export interface StudentListItem extends Student {
  course_name?: string;
  batch_name?: string;
  attendance_pct: number;
  paid: number;
  balance: number;
  days_left: number | null;
}

export interface StudentDocument {
  id: string;
  student_id: string;
  kind: string; // resume | photo | id_proof | certificate | other
  storage_path: string; // <student_id>/<kind>/<timestamp>-<file name>
  verified: boolean;
  uploaded_at?: string;
}

/** Kinds a student keeps only one of: a new upload replaces the old one. */
export const SINGLE_DOC_KINDS = ["photo", "id_proof", "address_proof"];

export const DOC_KINDS: Record<string, string> = {
  resume: "Resume",
  photo: "Photo",
  id_proof: "ID proof",
  address_proof: "Address proof",
  certificate: "Certificate",
  payment_proof: "Payment screenshot",
  other: "Other",
};

/** Original file name, recovered from the storage path. */
export const docFileName = (path: string) => path.split("/").pop()?.replace(/^\d+-/, "") ?? path;

export interface StudentProfile {
  student: Student;
  course?: Course;
  batch?: Batch;
  education: Education[];
  access: AccessRow[];
  events: AccessEvent[];
  allocations: (Allocation & { vendor: Vendor })[];
  installments: (Installment & { sub_vendor?: Vendor })[];
  payments: Payment[];
  responses: (DriveResponse & { drive: Drive })[];
  letters: Letter[];
  documents: StudentDocument[];
  attendance: { pct: number; bySource: Record<AttendanceSource, number>; recent: AttendanceRecord[] };
  fee: { total: number; paid: number; balance: number; next_due: string | null };
}

export interface DashboardStats {
  total: number;
  active: number;
  on_hold: number;
  expired: number;
  expiring_month: number;
  pending_fees: number;
  collected: number;
  open_drives: number;
  interested: number;
  today_present: number;
  attendance_by_source: Record<AttendanceSource, number>;
  irregular: number;
}

export interface NewStudentInput {
  phone_cc?: string;
  full_name: string;
  email?: string;
  phone?: string;
  gender?: string;
  dob?: string;
  course_id: string;
  batch_id?: string;
  training_mode: TrainingMode;
  admission_date: string;
  total_fee: number;
  lead_source?: string;
  referred_by?: string;
  city?: string;
  state?: string;
  allocations: { vendor_id: string; amount: number; sub_vendor_id?: string; installments: number; account?: FeeAccount }[];
  category?: StudentCategory;
  branch_id?: string;
  college_id?: string;
  client_id?: string;
}

export interface NewDriveInput {
  company: string;
  job_role: string;
  location?: string;
  drive_date?: string;
  interview_mode?: string;
  ctc?: string;
  eligibility?: string;
  status: DriveStatus;
}

export interface AttendanceInput {
  student_id: string;
  source: AttendanceSource;
  session_date: string;
  check_in?: string;
  check_out?: string;
  duration_minutes: number;
  external_ref?: string;
}

// ---- added modules: lab, HR, finance, communication ---------------------------
export type LabStatus = "available" | "assigned" | "maintenance";
export interface LabSystem {
  id: string;
  code: string;
  location?: string | null;
  specs?: string | null;
  teamviewer_id?: string | null;
  status: LabStatus;
  student_id?: string | null;
  assigned_at?: string | null;
  notes?: string | null;
}
export type StaffAttStatus = "present" | "absent" | "half_day" | "leave";
export interface StaffAttendance {
  id: string;
  staff_id: string;
  att_date: string;
  status: StaffAttStatus;
}
export interface LeaveRequest {
  id: string;
  staff_id: string;
  from_date: string;
  to_date: string;
  leave_type: string;
  reason?: string | null;
  status: "pending" | "approved" | "rejected";
  created_at?: string;
}
export interface PayrollRow {
  id: string;
  staff_id: string;
  month: string;
  working_days: number;
  paid_days: number;
  gross: number;
  deductions: number;
  net: number;
  status: "pending" | "paid";
  paid_at?: string | null;
}
export type FinanceKind = "income" | "expense" | "settlement";
export interface FinanceEntry {
  id: string;
  kind: FinanceKind;
  category: string;
  amount: number;
  entry_date: string;
  vendor_id?: string | null;
  reference?: string | null;
  note?: string | null;
  company?: Company;
  account_id?: string | null;
  created_at?: string;
}
export interface MessageRow {
  id: string;
  channel: "email" | "whatsapp" | "sms";
  audience: string;
  subject?: string | null;
  body: string;
  recipients: number;
  sent: number;
  status: string;
  created_at: string;
}

export interface ProfileRow {
  id: string;
  full_name: string;
  role: Role;
  created_at?: string;
}

export interface StaffTask {
  id: string;
  staff_id: string;
  title: string;
  due_date?: string | null;
  done: boolean;
  done_at?: string | null;
  created_at?: string;
}
export interface PaymentRequest {
  id: string;
  installment_id: string;
  student_id: string;
  amount: number;
  provider: "razorpay" | "upi";
  external_id?: string | null;
  url?: string | null;
  status: "created" | "paid" | "cancelled";
  paid_reference?: string | null;
  created_at: string;
  paid_at?: string | null;
}
export interface AdmissionEnquiry {
  id: string;
  full_name: string;
  email?: string | null;
  phone?: string | null;
  course_code?: string | null;
  city?: string | null;
  message?: string | null;
  source: string;
  status: "new" | "contacted" | "admitted" | "closed";
  student_id?: string | null;
  created_at: string;
}

/** The student's current profile photo: the most recently uploaded one. */
/** Drops older copies of photo / ID proof / address proof, keeping the newest of each (other kinds stay as they are). */
export function currentDocs<T extends { id: string; kind: string; uploaded_at?: string | null }>(docs: T[]): T[] {
  const newest = new Map<string, T>();
  for (const d of docs) if (SINGLE_DOC_KINDS.includes(d.kind)) {
    const n = newest.get(d.kind);
    if (!n || (d.uploaded_at ?? "") > (n.uploaded_at ?? "")) newest.set(d.kind, d);
  }
  return docs.filter((d) => !SINGLE_DOC_KINDS.includes(d.kind) || newest.get(d.kind)?.id === d.id);
}

/** What each upload should look like, shown under the document type. */
export const DOC_HINTS: Record<string, string> = {
  photo: "A clear, recent photo (taken within the last 1 year). Your face should fill about 80% of the picture, looking straight at the camera, with a plain background. No dark glasses / sunglasses, caps or filters. JPG or PNG.",
  id_proof: "Accepted: Aadhaar card, PAN card, Voter ID, Driving Licence or Passport. The name and photo must be clearly readable; upload both sides if needed (one PDF).",
  address_proof: "Accepted: Aadhaar card, Voter ID, Driving Licence, Passport, or a recent utility bill / bank statement (within 3 months) in your name. The full address must be readable.",
};

export const latestPhoto = <T extends { kind: string; uploaded_at?: string | null }>(docs: T[]) =>
  docs.filter((d) => d.kind === "photo").sort((a, b) => String(b.uploaded_at ?? "").localeCompare(String(a.uploaded_at ?? "")))[0];
