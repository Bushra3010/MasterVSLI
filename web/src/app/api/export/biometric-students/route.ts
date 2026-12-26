import { getRepo } from "@/lib/server";
import { getServiceStore, getSession } from "@/lib/session";
import type { AccessRow } from "@/lib/types";

/** The student list the institute loads into its attendance software. The headings are fixed by that software. */
export async function GET() {
  const s = await getSession();
  if (!s || !["super_admin", "admin"].includes(s.role)) return new Response("Forbidden", { status: 403 });
  const [students, access] = await Promise.all([
    (await getRepo()).students(),
    getServiceStore().select<AccessRow>("student_access", { eq: { channel: "biometric" } }),
  ]);
  const number = new Map(access.map((a) => [a.student_id, a.external_ref ?? ""]));
  const cell = (v: unknown) => { const t = String(v ?? ""); return /[",\n]/.test(t) || /^[=+@-]/.test(t) ? '"' + (/^[=+@-]/.test(t) ? "'" : "") + t.replace(/"/g, '""') + '"' : t; };
  const lines = [
    "Student ID,Name,Biometric ID,Card No,Mobile,Batch,Course,Allowed Time,Status",
    ...students.map((x) => [x.enrollment_no, x.full_name, number.get(x.id) || x.enrollment_no, "", x.phone, x.batch_name, x.course_name, "", x.status === "active" ? "Active" : "Inactive"].map(cell).join(",")),
  ];
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="student_list.csv"' },
  });
}
