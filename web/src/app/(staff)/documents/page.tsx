import { FileText, GraduationCap, UserRound } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { Card, PageHeader, Stat } from "@/components/ui";
import { addMonths, fmtDate, todayISO } from "@/lib/format";
import { TEMPLATES, templateMeta } from "@/lib/letters";
import { getRepo } from "@/lib/server";
import { issueLetterAction } from "../actions";
import { AddStaffForm } from "@/components/add-staff-form";
import { FormActions, FormGrid, FormGroup, SelectField, TextField } from "@/components/form-sections";
import { Flash } from "@/components/student360";
import { StudentProgram } from "./student-program";

export const metadata = { title: "Letters & certificates" };

export default async function DocumentsPage({ searchParams }: PageProps<"/documents">) {
  const sp = await searchParams;
  const repo = await getRepo();
  const [letters, students, staff, courses] = await Promise.all([repo.letters(), repo.students(), repo.staff(), repo.courses()]);
  const months = new Map(courses.map((c) => [c.id, Number(c.duration_months) || 0]));
  const tpl = templateMeta(typeof sp.template === "string" ? sp.template : "") ?? TEMPLATES[0];
  // A staff member just added from this page is picked automatically.
  const subject = typeof sp.subject === "string" ? sp.subject : typeof sp.staff_added === "string" ? `staff:${sp.staff_added}` : "";
  const holder = (l: (typeof letters)[number]) =>
    l.student_id ? students.find((s) => s.id === l.student_id)?.full_name : staff.find((s) => s.id === l.staff_id)?.full_name;

  return (
    <>
      <PageHeader title="Letters & Certificates" subtitle="Generated with institute branding, a unique serial number and a QR code that anyone can scan to verify." />
      <Flash sp={sp} />
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          {(["student", "staff"] as const).map((aud) => (
            <Card key={aud} title={aud === "student" ? "For students" : "For staff"} icon={aud === "student" ? <GraduationCap size={15} /> : <UserRound size={15} />}>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {TEMPLATES.filter((t) => t.audience === aud).map((t) => (
                  <Link
                    key={t.id}
                    href={`/documents?template=${t.id}${subject ? `&subject=${subject}` : ""}`}
                    className={`flex flex-col items-center gap-2 rounded-lg border p-3 text-center text-sm ${t.id === tpl.id ? "border-brand bg-brand-soft text-brand" : "border-line hover:border-navy"}`}
                  >
                    <FileText size={22} />
                    {t.title}
                  </Link>
                ))}
              </div>
            </Card>
          ))}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Issued" value={letters.length} />
            <Stat label="To students" value={letters.filter((l) => l.student_id).length} tone="blue" />
            <Stat label="To staff" value={letters.filter((l) => !l.student_id).length} tone="green" />
            <Stat label="This month" value={letters.filter((l) => (l.issued_at ?? "").slice(0, 7) === todayISO().slice(0, 7)).length} tone="amber" />
            <Stat label="Certificates" value={letters.filter((l) => /certificate/.test(l.template)).length} />
            <Stat label="Payslips" value={letters.filter((l) => l.template === "payslip").length} />
          </div>
          <Card title="Issued documents" bodyClass="p-3">
            <DataGrid
              fileName="issued-documents"
              empty="No documents issued yet."
              columns={[{ key: "s", label: "Serial no." }, { key: "d", label: "Document" }, { key: "t", label: "Issued to" }, { key: "dt", label: "Date" }, { key: "o", label: "" }]}
              rows={letters.map((l) => ({
                key: l.id,
                values: [l.serial_no, templateMeta(l.template)?.title, holder(l), l.issued_at?.slice(0, 10), ""],
                cells: [
                  <span key="s" className="font-mono text-xs">{l.serial_no}</span>,
                  templateMeta(l.template)?.title,
                  holder(l),
                  fmtDate(l.issued_at),
                  <Link key="o" href={`/documents/${l.serial_no}`} className="text-navy underline hover:text-brand">Open</Link>,
                ],
              }))}
            />
          </Card>
        </div>

        <Card title={`Generate: ${tpl.title}`} icon={<FileText size={15} />}>
          <form action={issueLetterAction}>
            <input type="hidden" name="template" value={tpl.id} />
            {tpl.autoProgram || tpl.id === "internship_completion" ? (
              <FormGrid cols={1}>
                <StudentProgram value={subject} showProgram={Boolean(tpl.autoProgram)} students={students.map((s) => {
                  const m = s.course_id ? months.get(s.course_id) : 0;
                  return { id: s.id, label: `${s.full_name} (${s.enrollment_no})`, program: s.course_name ?? "", start: s.admission_date || undefined, end: s.admission_date && m ? addMonths(s.admission_date, m) : undefined };
                })} />
                {tpl.fields.filter((f) => f.key !== "start" && f.key !== "end").map((f) => (
                  <TextField key={f.key} label={f.label} name={`d_${f.key}`} type={f.type ?? "text"} placeholder={f.placeholder} required={f.required} {...(f.type === "date" ? { min: "1990-01-01", max: "2100-12-31" } : {})} />
                ))}
              </FormGrid>
            ) : (
              <>
                <FormGroup title="Issued to" first>
                  <FormGrid cols={1}>
                    <SelectField label={tpl.audience === "student" ? "Student" : "Staff member"} name="subject" value={subject} required blank="Select…">
                      {tpl.audience === "student"
                        ? students.map((s) => <option key={s.id} value={`student:${s.id}`}>{s.full_name} ({s.enrollment_no})</option>)
                        : staff.map((s) => <option key={s.id} value={`staff:${s.id}`}>{s.full_name} — {s.designation}</option>)}
                    </SelectField>
                  </FormGrid>
                </FormGroup>
                {tpl.fields.length > 0 && (
                  <FormGroup title="Letter details">
                    <div className="grid grid-cols-2 gap-3">
                      {tpl.fields.map((f) => (
                        <div key={f.key} className={f.half ? "" : "col-span-2"}>
                          {f.type === "select" ? (
                            <SelectField label={f.label} name={`d_${f.key}`} options={f.options ?? []} blank="Select…" required={f.required} />
                          ) : (
                            <TextField label={f.label} name={`d_${f.key}`} type={f.type ?? "text"} placeholder={f.placeholder} required={f.required} {...(f.type === "date" ? { min: "1990-01-01", max: "2100-12-31" } : {})} />
                          )}
                        </div>
                      ))}
                    </div>
                  </FormGroup>
                )}
              </>
            )}
            {tpl.audience === "staff" && !staff.length && (
              <p className="mt-3 text-xs text-brand">No staff yet — add the staff member below, then generate the letter.</p>
            )}
            <FormActions><button className="btn-primary w-full">{tpl.autoProgram ? `Generate ${tpl.title}` : "Generate with QR & serial no."}</button></FormActions>
          </form>
          {tpl.audience === "staff" && (
            <details open={!staff.length} className="mt-4 border-t border-line pt-3">
              <summary className="cursor-pointer text-sm font-medium text-brand">+ Add a new staff member</summary>
              <div className="mt-3"><AddStaffForm back={`/documents?template=${tpl.id}`} compact /></div>
              <p className="mt-2 text-[11px] text-muted">All staff details can be edited later in <Link href="/hr" className="underline">Staff &amp; HR</Link>.</p>
            </details>
          )}
        </Card>
      </div>
    </>
  );
}
