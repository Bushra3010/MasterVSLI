import { BookOpen, Layers, ListChecks } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, RecordEditor, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { Card, PageHeader, Progress, Stat } from "@/components/ui";
import { addMonths, daysBetween, fmtDate, inr, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { saveBatchAction, saveCourseAction } from "../actions";
import { saveSyllabusAction } from "../module-actions";

export const metadata = { title: "Courses & batches" };

export default async function CoursesPage() {
  const repo = await getRepo();
  const [courses, batches, students] = await Promise.all([repo.courses(), repo.batches(), repo.students()]);
  const today = todayISO();

  const courseOpts = courses.map((c) => [c.id, c.code] as const);
  const modeOpts = [["online", "Online"], ["offline", "Offline"], ["hybrid", "Hybrid"]] as const;
  const courseFields = (c?: (typeof courses)[number], title = "Basic information") => (
    <>
      <FormGroup title={title} first>
        <FormGrid cols={2}>
          <TextField label="Code" name="code" value={c?.code} required />
          <TextField label="Course name" name="name" value={c?.name} required />
        </FormGrid>
      </FormGroup>
      <FormGroup title="Duration & fee">
        <FormGrid cols={3}>
          <TextField label="Compulsory duration (months)" name="duration_months" type="number" value={c ? c.duration_months : 6} hint="The course itself" />
          <TextField label="Complimentary (months)" name="complimentary_months" type="number" min={0} max={12} value={c ? Math.max(0, (c.validity_months ?? c.duration_months) - c.duration_months) : 0} hint="Extra months given only for good conduct; can be cancelled" />
          <TextField label="Fee (₹)" name="fee" type="number" value={c?.fee} required={!c} />
        </FormGrid>
      </FormGroup>
    </>
  );
  const batchFields = (b?: (typeof batches)[number], title = "Batch details") => (
    <FormGroup title={title} first>
      <FormGrid cols={2}>
        <SelectField label="Course" name="course_id" value={b?.course_id ?? courses[0]?.id} required options={courseOpts} />
        <TextField label="Batch name" name="name" value={b?.name} required placeholder={b ? undefined : "e.g. DV-Online-Mar26"} />
        <SelectField label="Mode" name="mode" value={b?.mode ?? "hybrid"} options={modeOpts} />
        <TextField label="Start date" name="start_date" type="date" value={b?.start_date} />
      </FormGrid>
    </FormGroup>
  );

  const progress = batches.map((b) => {
    const c = courses.find((x) => x.id === b.course_id);
    const mine = students.filter((s) => s.batch_id === b.id);
    const end = b.start_date && c ? addMonths(b.start_date, c.duration_months) : null;
    const span = b.start_date && end ? daysBetween(b.start_date, end) : 0;
    const done = b.start_date && span ? Math.min(100, Math.max(0, Math.round((100 * daysBetween(b.start_date, today)) / span))) : 0;
    const active = mine.filter((s) => s.status === "active");
    const att = active.length ? Math.round(active.reduce((a, s) => a + s.attendance_pct, 0) / active.length) : 0;
    return { b, c, end, done, count: mine.length, active: active.length, att };
  });

  return (
    <>
      <PageHeader title="Course & Batch Management 360°" subtitle="Courses, syllabus, batches and how far each batch has progressed." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Courses" value={courses.length} />
        <Stat label="Batches" value={batches.length} tone="blue" />
        <Stat label="Running batches" value={progress.filter((p) => p.done > 0 && p.done < 100).length} tone="green" />
        <Stat label="Students in batches" value={students.filter((s) => s.batch_id).length} tone="amber" />
      </div>

      <Card title="Courses" icon={<BookOpen size={15} />} className="mt-5">
        <DataGrid
          fileName="courses"
          minWidth="min-w-[48rem]"
          empty="No courses yet."
          columns={[
            { key: "code", label: "Code" }, { key: "name", label: "Course" }, { key: "duration", label: "Duration (months)", align: "right" },
            { key: "validity", label: "Validity (compulsory + complimentary)", align: "right" }, { key: "fee", label: "Fee", align: "right" },
            { key: "batches", label: "Batches", align: "right" }, { key: "students", label: "Active students", align: "right" },
          ]}
          rows={courses.map((c) => ({
            key: c.id,
            values: [c.code, c.name, c.duration_months, c.validity_months ?? c.duration_months, c.fee, batches.filter((b) => b.course_id === c.id).length, students.filter((s) => s.course_id === c.id && s.status === "active").length],
            cells: [
              <Link key="c" href={`/courses/${c.id}`} className="font-medium text-navy hover:text-brand">{c.code}</Link>,
              <Link key="n" href={`/courses/${c.id}`} className="text-navy hover:text-brand">{c.name}</Link>,
              c.duration_months,
              (c.validity_months ?? c.duration_months) > c.duration_months ? `${c.duration_months} + ${(c.validity_months ?? c.duration_months) - c.duration_months}` : c.duration_months,
              inr(c.fee),
              batches.filter((b) => b.course_id === c.id).length,
              students.filter((s) => s.course_id === c.id && s.status === "active").length,
            ],
          }))}
        />
      </Card>

      <Card title="Batch progress" icon={<ListChecks size={15} />} className="mt-5">
        <DataGrid
          fileName="batch-progress"
          minWidth="min-w-[56rem]"
          empty="No batches yet."
          columns={[
            { key: "batch", label: "Batch" }, { key: "course", label: "Course" }, { key: "mode", label: "Mode" }, { key: "dates", label: "Start → end" },
            { key: "progress", label: "Progress", className: "w-48" }, { key: "students", label: "Students" }, { key: "att", label: "Avg attendance", align: "right" },
          ]}
          rows={progress.map(({ b, c, end, done, count, active, att }) => ({
            key: b.id,
            values: [b.name, c?.code, b.mode, `${b.start_date ?? ""} → ${end ?? ""}`, done, `${active} active / ${count}`, active ? att : ""],
            cells: [
              <span key="b" className="font-medium">{b.name}</span>,
              c ? <Link key="c" href={`/courses/${c.id}?tab=batches`} className="text-navy hover:text-brand">{c.code}</Link> : null,
              <span key="m" className="capitalize">{b.mode}</span>,
              <span key="d" className="text-xs">{fmtDate(b.start_date)} → {fmtDate(end)}</span>,
              <div key="p" className="flex items-center gap-2"><Progress value={done} tone={done >= 100 ? "green" : "amber"} /><span className="text-xs tabular-nums">{done}%</span></div>,
              <span key="s" className="tabular-nums">{active} active <span className="text-muted">/ {count}</span></span>,
              active ? `${att}%` : "—",
            ],
          }))}
        />
      </Card>

      <div className="mt-5 grid gap-5 2xl:grid-cols-2">
        <Card title="Edit courses" icon={<BookOpen size={15} />}>
          {courses.map((c) => (
            <RecordEditor key={c.id} title={<Link href={`/courses/${c.id}`} className="hover:text-brand">{`${c.code} · ${c.name}`}</Link>} meta={`${c.duration_months} months · ${inr(c.fee)}`}>
              <form action={saveCourseAction}>
                <input type="hidden" name="id" value={c.id} />
                {courseFields(c)}
                <FormActions><button className="btn-primary">Save</button></FormActions>
              </form>
            </RecordEditor>
          ))}
          <form action={saveCourseAction} className={courses.length ? "mt-4 border-t border-line pt-4" : undefined}>
            {courseFields(undefined, "Add a course")}
            <FormActions><button className="btn-primary">+ Add</button></FormActions>
          </form>
        </Card>

        <Card title="Batches" icon={<Layers size={15} />}>
          {batches.map((b) => (
            <RecordEditor key={b.id} title={b.name} meta={[courses.find((c) => c.id === b.course_id)?.code, b.mode, b.start_date && fmtDate(b.start_date)].filter(Boolean).join(" · ")}>
              <form action={saveBatchAction}>
                <input type="hidden" name="id" value={b.id} />
                {batchFields(b)}
                <FormActions><button className="btn-primary">Save</button></FormActions>
              </form>
            </RecordEditor>
          ))}
          <form action={saveBatchAction} className={batches.length ? "mt-4 border-t border-line pt-4" : undefined}>
            {batchFields(undefined, "Add a batch")}
            <FormActions><button className="btn-primary">+ Add</button></FormActions>
          </form>
        </Card>
      </div>

      <Card title="Syllabus" icon={<ListChecks size={15} />} className="mt-5">
        <p className="mb-3 text-xs text-muted">One module per line (or separated by “;”). Shown here and used as the course outline.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {courses.map((c) => {
            const modules = (c.syllabus ?? "").split(/\n|;/).map((x) => x.trim()).filter(Boolean);
            return (
              <form key={c.id} action={saveSyllabusAction} className="rounded-[5px] border border-line p-4">
                <input type="hidden" name="id" value={c.id} />
                <FormGroup title={`${c.code} · ${c.name}`} aside={<span className="text-xs text-muted">{c.duration_months} months · {inr(c.fee)} · {modules.length} modules</span>} first>
                  <FormGrid cols={1}>
                    <TextAreaField label="Modules (one per line)" name="syllabus" value={modules.join("\n")} rows={Math.max(4, modules.length + 1)} placeholder={"e.g. Module 1\nModule 2"} className="font-mono text-xs" />
                  </FormGrid>
                </FormGroup>
                <FormActions><button className="btn-primary">Save</button></FormActions>
              </form>
            );
          })}
        </div>
      </Card>
    </>
  );
}
