/** One missing profile detail, as listed under "Pending Details". */
export type PendingItem = { section: string; label: string; href: string };

/** Office-managed details (Admission, Training, Attendance setup, Finance) still missing, shown to staff in Pending Details. */
export function officePending(studentId: string, s: {
  course_id?: string | null; batch_id?: string | null; admission_date?: string | null; total_fee?: number | null;
  training_mode?: string | null; validity_end?: string | null;
}, refs: Partial<Record<"zoom" | "teamviewer" | "biometric", string | null>>, installments: number): PendingItem[] {
  const at = (tab: string, anchor = "") => `/students/${studentId}?tab=${tab}${anchor}`;
  const has = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";
  const mode = s.training_mode ?? "";
  const items: [boolean, string, string, string][] = [
    [has(s.course_id), "Admission", "Course", at("admission", "#master")],
    [has(s.batch_id), "Admission", "Batch", at("admission", "#master")],
    [has(s.admission_date), "Admission", "Admission date", at("admission", "#master")],
    [Number(s.total_fee) > 0, "Admission", "Course fee", at("admission", "#master")],
    [has(mode), "Training", "Training mode", at("admission", "#master")],
    [has(s.validity_end), "Training", "Valid till", at("admission", "#master")],
    [!["online", "hybrid"].includes(mode) || has(refs.zoom), "Attendance setup", "Zoom name / email", at("training", "#access-ids")],
    [!["offline", "hybrid"].includes(mode) || has(refs.biometric), "Attendance setup", "Biometric ID", at("training", "#access-ids")],
    [installments > 0, "Finance", "Fee plan (installments)", at("admission")],
  ];
  return items.filter(([ok]) => !ok).map(([, section, label, href]) => ({ section, label, href }));
}

/** Staff links: the same items, pointing at the student's record tabs instead of the portal. */
export function staffPendingHref(studentId: string, item: PendingItem) {
  const anchor = item.href.includes("#") ? item.href.slice(item.href.indexOf("#")) : "";
  const tab = item.section === "Education" || item.section === "College" ? "education"
    : item.section === "Professional" ? "professional"
    : item.section === "Corporate" ? "admission"
    : item.section === "Resume" ? "resumes"
    : item.section === "Social media" ? "overview"
    : "personal";
  return `/students/${studentId}?tab=${tab}${anchor === "#contact" ? "#personal" : anchor}`;
}
