/** One missing profile detail, as listed under "Pending Details". */
export type PendingItem = { section: string; label: string; href: string };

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
