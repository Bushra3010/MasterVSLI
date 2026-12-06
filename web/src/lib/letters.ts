import type { LetterTemplate } from "./types";

export interface TemplateMeta {
  id: LetterTemplate;
  title: string;
  audience: "student" | "staff";
  fields: { key: string; label: string; type?: string; placeholder?: string; required?: boolean; options?: string[]; half?: boolean }[];
  /** Program name comes from the chosen student's course (shown read-only, saved by the server). */
  autoProgram?: boolean;
}

export const TEMPLATES: TemplateMeta[] = [
  { id: "admission_confirmation", title: "Admission Confirmation Letter", audience: "student", fields: [] },
  { id: "student_id_card", title: "Student ID Card", audience: "student", fields: [] },
  { id: "visiting_card", title: "Visiting Card", audience: "student", fields: [{ key: "designation", label: "Designation", placeholder: "VLSI Trainee" }] },
  {
    id: "internship_offer",
    title: "Internship Offer Letter",
    audience: "student",
    fields: [
      { key: "role", label: "Internship role", placeholder: "Design Verification Intern" },
      { key: "department", label: "Department", placeholder: "Technology" },
      { key: "start", label: "Start date (also the letter date)", type: "date", required: true, half: true },
      { key: "end", label: "End date", type: "date", half: true },
    ],
  },
  {
    id: "internship_completion",
    title: "Internship Completion Letter",
    audience: "student",
    fields: [
      { key: "role", label: "Internship role", placeholder: "Design Verification Intern" },
      { key: "start", label: "Start date", type: "date", required: true, half: true },
      { key: "end", label: "End date (also the letter date)", type: "date", required: true, half: true },
    ],
  },
  {
    id: "training_certificate",
    title: "Training Completion Certificate",
    audience: "student",
    autoProgram: true,
    fields: [
      { key: "start", label: "Start date", type: "date", required: true },
      { key: "end", label: "End date", type: "date", required: true },
    ],
  },
  {
    id: "placement_confirmation",
    // Was "Placement Confirmation Letter": only the employer can confirm a placement, so the institute
    // issues a letter of appreciation instead (same template id, so older letters and serials still work).
    title: "Letter of Appreciation",
    audience: "student",
    fields: [
      { key: "company", label: "Company", placeholder: "Qualcomm", required: true },
      { key: "role", label: "Role", placeholder: "Design Verification Engineer", required: true },
      { key: "joining", label: "Joining date", type: "date" },
    ],
  },
  {
    id: "staff_offer",
    title: "Offer Letter",
    audience: "staff",
    fields: [
      { key: "position", label: "Position" },
      { key: "joining", label: "Joining date", type: "date" },
      { key: "ctc", label: "Annual CTC", placeholder: "₹9,60,000" },
    ],
  },
  {
    id: "payslip",
    title: "Payslip",
    audience: "staff",
    fields: [
      { key: "month", label: "Month", type: "month" },
      { key: "basic", label: "Basic", type: "number" },
      { key: "hra", label: "HRA", type: "number" },
      { key: "allowances", label: "Other allowances", type: "number" },
      { key: "pf", label: "PF deduction", type: "number" },
      { key: "tax", label: "Professional tax", type: "number" },
    ],
  },
  {
    id: "service_agreement",
    title: "Service Agreement",
    audience: "staff",
    fields: [
      { key: "term", label: "Term", type: "select", required: true, options: ["6 months", "12 months", "18 months", "24 months", "36 months"] },
      { key: "start", label: "Start date", type: "date", required: true, half: true },
      { key: "end", label: "End date", type: "date", required: true, half: true },
    ],
  },
  {
    id: "experience_letter",
    title: "Experience Letter",
    audience: "staff",
    fields: [
      { key: "start", label: "Start date", type: "date", required: true, half: true },
      { key: "end", label: "End date", type: "date", required: true, half: true },
    ],
  },
];

/** Government registrations printed on every certificate and letter (MSME number from the Udyam Registration Certificate). */
export const REGISTRATIONS = ["MSME Registered (UDYAM-KR-03-0479264)", "AICTE Registered", "VTU Registered", "PM Internship Registered"];
export const REGISTRATIONS_LINE = REGISTRATIONS.join("  ·  ");

export const templateMeta = (id: string) => TEMPLATES.find((t) => t.id === id);
