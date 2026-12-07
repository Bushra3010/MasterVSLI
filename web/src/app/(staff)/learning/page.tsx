import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, FormSection, RecordEditor, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { LearningView, learningSummary } from "@/components/learning-view";
import { Card, ModuleTabs, PageHeader, Progress } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { getRepo } from "@/lib/server";
import type { Assessment, AssignmentRow, CourseModule, ModuleProgress, Submission } from "@/lib/types";
import { Badge } from "@/components/ui";
import { deleteRowAction, gradeSubmissionAction, saveProgressAction, saveRowAction } from "../crm-actions";

export const metadata = { title: "Learning & assessments" };

export default async function LearningPage({ searchParams }: PageProps<"/learning">) {
  const sp = await searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "student";
  const repo = await getRepo();
  const [students, batches, courses, mods, prog, tests] = await Promise.all([
    repo.students(),
    repo.batches(),
    repo.courses(),
    repo.list<CourseModule>("course_modules", { order: { column: "seq" } }),
    repo.list<ModuleProgress>("module_progress"),
    repo.list<Assessment>("assessments", { order: { column: "taken_on", ascending: false } }),
  ]);
  const batch = typeof sp.batch === "string" ? sp.batch : "";
  const pool = students.filter((s) => !batch || s.batch_id === batch);
  const sel = students.find((s) => s.id === sp.student) ?? pool[0];
  const myMods = mods.filter((m) => m.course_id === sel?.course_id);
  const myProg = prog.filter((p) => p.student_id === sel?.id);

  return (
    <>
      <PageHeader
        title="Learning & Assessments 360°"
        subtitle="Track learning progress, video completion, module tests and scores for every student."
        tabs={
          <ModuleTabs
            label="Learning sections"
            items={[["student", "Activity Learning"], ["batch", "Progress Tracker (batch)"], ["assignments", "Assignments"], ["modules", "Modules setup"]].map(([k, l]) => ({
              href: `/learning?tab=${k}${batch ? `&batch=${batch}` : ""}`,
              label: l,
              active: tab === k,
            }))}
          />
        }
      />

      {tab !== "modules" && tab !== "assignments" && (
        <form className="mb-4 flex flex-wrap gap-2">
          <input type="hidden" name="tab" value={tab} />
          <select name="batch" defaultValue={batch} aria-label="Batch" className="input w-auto"><option value="">All batches</option>{batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          {tab === "student" && <select name="student" defaultValue={sel?.id} aria-label="Student" className="input w-auto">{pool.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.enrollment_no})</option>)}</select>}
          <button className="btn-ghost">Show</button>
        </form>
      )}

      {tab === "student" && sel && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-4 rounded-[5px] border border-line bg-white p-4 text-[13px]">
            <span className="grid size-12 place-items-center rounded-full bg-orange-100 text-base font-medium text-orange-700">{sel.full_name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}</span>
            <div><div className="text-base font-medium text-navy">{sel.full_name}</div><div className="text-muted">ID {sel.enrollment_no} · {sel.batch_name ?? "—"}</div></div>
            <div className="ml-auto text-muted">Course <b className="text-navy">{sel.course_name}</b> · Joined {fmtDate(sel.admission_date)} · Valid till {fmtDate(sel.validity_end)}</div>
          </div>
          <LearningView
            mods={myMods}
            prog={myProg}
            tests={tests.filter((t) => t.student_id === sel.id)}
            editor={(moduleId, p) => (
              <form action={saveProgressAction.bind(null, sel.id, moduleId)} className="flex items-center gap-1">
                <input name="videos_done" type="number" min={0} defaultValue={p?.videos_done ?? 0} aria-label="Videos done" title="Videos done" className="input w-14 py-1" />
                <input name="test_score" type="number" min={0} step="0.5" defaultValue={p?.test_score ?? ""} placeholder="score" aria-label="Test score" className="input w-14 py-1" />
                <input name="test_max" type="number" min={1} defaultValue={p?.test_max ?? 50} aria-label="Max marks" className="input w-12 py-1" />
                <button className="btn-navy py-1 text-[11px]">Save</button>
              </form>
            )}
          />
        </>
      )}

      {tab === "batch" && (
        <Card title="Progress tracker">
          <DataGrid
            fileName="learning-progress"
            minWidth="min-w-[52rem]"
            empty="No students in this batch."
            columns={[
              { key: "student", label: "Student" }, { key: "batch", label: "Batch" }, { key: "progress", label: "Course progress", className: "w-44" },
              { key: "videos", label: "Videos", align: "right" }, { key: "modules", label: "Modules done", align: "right" }, { key: "score", label: "Overall score", align: "right" },
            ]}
            rows={pool.map((s) => {
              const sum = learningSummary(mods.filter((m) => m.course_id === s.course_id), prog.filter((p) => p.student_id === s.id));
              return {
                key: s.id,
                values: [s.full_name, s.batch_name, sum.coursePct, `${sum.done} / ${sum.total}`, `${sum.completed} / ${sum.rows.length}`, sum.overall],
                cells: [
                  <Link key="n" href={`/learning?tab=student&student=${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>,
                  s.batch_name,
                  <div key="p" className="flex items-center gap-2"><Progress value={sum.coursePct} /><span className="text-xs">{sum.coursePct}%</span></div>,
                  `${sum.done} / ${sum.total}`,
                  `${sum.completed} / ${sum.rows.length}`,
                  `${sum.overall}%`,
                ],
              };
            })}
          />
        </Card>
      )}

      {tab === "assignments" && (
        <AssignmentsTab courses={courses} batches={batches} mods={mods} students={students} assignments={await repo.list<AssignmentRow>("assignments", { order: { column: "due_date", ascending: false } })} subs={await repo.list<Submission>("assignment_submissions", { order: { column: "submitted_at", ascending: false } })} />
      )}

      {tab === "modules" && (
        <div className="grid gap-5 xl:grid-cols-2">
          {courses.map((c) => (
            <Card key={c.id} title={`${c.code} · ${c.name}`} actions={<Link href={`/courses/${c.id}?tab=modules`} className="text-xs text-brand">Course record →</Link>}>
              {mods.filter((m) => m.course_id === c.id).map((m) => (
                <RecordEditor key={m.id} title={`${m.seq}. ${m.name}`} meta={`${m.total_videos} videos`}>
                  <form action={saveRowAction.bind(null, "course_modules")}>
                    <input type="hidden" name="id" value={m.id} />
                    <input type="hidden" name="course_id" value={c.id} />
                    <FormGroup title="Module details" first>
                      <FormGrid cols={3}>
                        <TextField label="Order #" name="seq" type="number" value={m.seq} />
                        <TextField label="Module name" name="name" value={m.name} required />
                        <TextField label="Total videos" name="total_videos" type="number" value={m.total_videos} />
                      </FormGrid>
                    </FormGroup>
                    <FormActions>
                      <button className="btn-primary">Save</button>
                      <button formAction={deleteRowAction.bind(null, "course_modules", m.id)} className="btn-ghost order-first mr-auto">Delete</button>
                    </FormActions>
                  </form>
                </RecordEditor>
              ))}
              <form action={saveRowAction.bind(null, "course_modules")} className={mods.some((m) => m.course_id === c.id) ? "mt-4 border-t border-line pt-4" : undefined}>
                <input type="hidden" name="course_id" value={c.id} />
                <FormGroup title="Add a module" first>
                  <FormGrid cols={3}>
                    <TextField label="Order #" name="seq" type="number" value={mods.filter((m) => m.course_id === c.id).length + 1} />
                    <TextField label="Module name" name="name" required placeholder="e.g. AXI Protocol" />
                    <TextField label="Total videos" name="total_videos" type="number" value={10} />
                  </FormGrid>
                </FormGroup>
                <FormActions><button className="btn-primary">+ Add</button></FormActions>
              </form>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function AssignmentsTab({ courses, batches, mods, students, assignments, subs }: {
  courses: { id: string; code: string }[]; batches: { id: string; name: string }[]; mods: CourseModule[];
  students: { id: string; full_name: string; course_id?: string | null }[]; assignments: AssignmentRow[]; subs: Submission[];
}) {
  const sname = new Map(students.map((s) => [s.id, s.full_name]));
  return (
    <div className="space-y-5">
      <form action={saveRowAction.bind(null, "assignments")}>
        <FormSection title="Create assignment">
          <FormGroup title="Assign to" first>
            <FormGrid cols={4}>
              <SelectField label="Course" name="course_id" required options={courses.map((c) => [c.id, c.code] as const)} />
              <SelectField label="Batch" name="batch_id" blank="All batches" options={batches.map((b) => [b.id, b.name] as const)} />
              <SelectField label="Module" name="module_id" blank="No module" options={mods.map((m) => [m.id, `${courses.find((c) => c.id === m.course_id)?.code} · ${m.name}`] as const)} />
              <TextField label="Due date" name="due_date" type="date" />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Assignment">
            <FormGrid cols={4}>
              <TextField label="Title" name="title" required wide />
              <TextField label="Max marks" name="max_marks" type="number" value={10} />
              <TextAreaField label="Instructions" name="instructions" rows={2} />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">+ Create</button></FormActions>
        </FormSection>
      </form>
      <Card title={`Assignments overview (${assignments.length})`}>
        <DataGrid
          fileName="assignments"
          minWidth="min-w-[52rem]"
          empty="No assignments yet."
          columns={[
            { key: "title", label: "Assignment" }, { key: "course", label: "Course" }, { key: "batch", label: "Batch" }, { key: "due", label: "Due" },
            { key: "submitted", label: "Submitted", align: "right" }, { key: "graded", label: "Graded", align: "right" }, { key: "resubmit", label: "Resubmit", align: "right" },
          ]}
          rows={assignments.map((a) => {
            const list = subs.filter((x) => x.assignment_id === a.id);
            const expected = students.filter((x) => !a.course_id || x.course_id === a.course_id).length;
            const course = courses.find((c) => c.id === a.course_id);
            const batch = batches.find((b) => b.id === a.batch_id)?.name ?? "All batches";
            return {
              key: a.id,
              values: [a.title, course?.code, batch, a.due_date, `${list.length}/${expected}`, list.filter((x) => x.status === "graded").length, list.filter((x) => x.status === "resubmit").length],
              cells: [
                <span key="t" className="font-medium">{a.title}</span>,
                course ? <Link key="c" href={`/courses/${course.id}`} className="hover:text-brand">{course.code}</Link> : "—",
                batch,
                fmtDate(a.due_date),
                `${list.length} / ${expected}`,
                list.filter((x) => x.status === "graded").length,
                list.filter((x) => x.status === "resubmit").length,
              ],
            };
          })}
        />
      </Card>
      {assignments.map((a) => {
        const list = subs.filter((s) => s.assignment_id === a.id);
        const expected = students.filter((s) => !a.course_id || s.course_id === a.course_id).length;
        return (
          <Card key={a.id} title={`${a.title} · due ${fmtDate(a.due_date)} · ${list.length}/${expected} submitted`} bodyClass="p-0 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Student</th><th>Submitted</th><th>Work</th><th>Status</th><th>Grade</th></tr></thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id}>
                    <td className="font-medium">{sname.get(s.student_id)}</td>
                    <td className="whitespace-nowrap">{fmtDate(s.submitted_at)}</td>
                    <td>{s.link ? <a href={s.link} target="_blank" rel="noreferrer" className="text-xs text-brand hover:underline">Open</a> : "—"}</td>
                    <td><Badge tone={s.status === "graded" ? "green" : s.status === "resubmit" ? "red" : "blue"}>{s.status}{s.marks != null ? ` · ${s.marks}/${a.max_marks}` : ""}</Badge></td>
                    <td>
                      <form action={gradeSubmissionAction.bind(null, s.id)} className="flex items-center gap-1">
                        <input name="marks" type="number" step="0.5" min={0} max={a.max_marks} defaultValue={s.marks ?? ""} aria-label="Marks" className="input w-16 py-1" />
                        <input name="feedback" defaultValue={s.feedback ?? ""} placeholder="Feedback" aria-label="Feedback" className="input w-44 py-1" />
                        <select name="status" defaultValue={s.status === "resubmit" ? "resubmit" : "graded"} aria-label="Result" className="input w-auto py-1"><option value="graded">Graded</option><option value="resubmit">Resubmit</option></select>
                        <button className="btn-navy py-1 text-xs">Save</button>
                      </form>
                    </td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={5} className="text-center text-muted">No submissions yet.</td></tr>}
              </tbody>
            </table>
          </Card>
        );
      })}
    </div>
  );
}
