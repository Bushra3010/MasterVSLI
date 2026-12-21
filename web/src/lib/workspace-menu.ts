// Labels are the accessible names of the corresponding ERP 360 controls.
export const workspaceMenu = [
  "Dashboard",
  "Student",
  "Lead",
  "Trainer",
  "Staff & Payroll",
  "College",
  "HR & Placement",
  "Payment verification",
  "Lab & IT",
  "Marketing",
  "Corporate & Projects",
  "Tenant",
  "Documents & Tasks",
  "Profile requests",
  "Finance reports",
  "Vendor master",
  "Audit",
  "Developer reference",
  "Learning & Assessments",
  "HR Feedback",
  "PG Directory",
  "College Directory",
  "Trainer Management",
  "Training & Video Management",
  "Certificate Requests",
  "Placement Drives",
  "Earnings Administration",
  "Confidential Reports",
];

export function workspaceModule(hash: string) {
  return (
    workspaceMenu.find((label) => "#" + encodeURIComponent(label) === hash) ??
    "Dashboard"
  );
}
