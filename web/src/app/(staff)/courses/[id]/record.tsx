import Link from "@/components/link";
import { notFound } from "next/navigation";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, RecordEditor, RecordHeader, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { learningSummary } from "@/components/learning-view";
import { RecordForm, RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Badge, PageHeader, Progress, StatusBadge } from "@/components/ui";
import { addMonths, daysBetween, fmtDate, inr, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { isAdmin, requireStaff } from "@/lib/session";
import type { AuditRow, CourseModule, ModuleProgress } from "@/lib/types";
import { saveBatchAction, saveCourseAction } from "../../actions";
import { deleteRowAction, saveRowAction } from "../../crm-actions";
import { saveSyllabusAction } from "../../module-actions";
import { AddForm, AuditRegister, Block, FieldTable, Panel, Register, SummaryCard } from "../record-parts";

const modeOpts = [["online", "Online"], ["offline", "Offline"], ["hybrid", "Hybrid"]] as const;

/** The course record, laid out like ERP 360's record pages. */
export async function CourseRecord({ id, initial }: { id: string; initial?: string }) {
  const session = await requireStaff();
  const repo = await getRepo();
  const [courses, allBatches, allStudents, mods, prog] = await Promise.all([
    repo.courses(),
    repo.batches(),
    repo.students({ status: "all" }),
    repo.list<CourseModule>("course_modules", { eq: { course_id: id }, order: { column: "seq" } }).catch(() => [] as CourseModule[]),
    repo.list<ModuleProgress>("module_progress").catch(() => [] as ModuleProgress[]),
  ]);
  const c = courses.find((x) => x.id === id);
  if (!c) notFound();
  // Validity = compulsory course duration + complimentary months (given for good conduct, can be cancelled).
  const comp = Math.max(0, (c.validity_months ?? c.duration_months) - c.duration_months);
  const validityText = comp ? `${c.duration_months} months compulsory + ${comp} complimentary` : `${c.duration_months} months (no complimentary period)`;
  const today = todayISO();
  const batches = allBatches.filter((b) => b.course_id === id);
  const students = allStudents.filter((s) => s.course_id === id);
  const active = students.filter((s) => s.status === "active");
  const syllabus = (c.syllabus ?? "").split(/\n|;/).map((x) => x.trim()).filter(Boolean);
  const totalVideos = mods.reduce((a, m) => a + m.total_videos, 0);
  const paid = students.reduce((a, s) => a + Number(s.paid), 0);
  const balance = students.reduce((a, s) => a + Number(s.balance), 0);
  const expiring = students.filter((s) => s.days_left !== null && s.days_left >= 0 && s.days_left <= 30 && s.status !== "completed");
  const expired = students.filter((s) => s.days_left !== null && s.days_left < 0);

  const batchIds = new Set(batches.map((b) => b.id));
  const history = isAdmin(session)
    ? (await Promise.all([
        repo.list<AuditRow>("audit_log", { eq: { table_name: "courses", record_id: id }, order: { column: "at", ascending: false }, limit: 100 }).catch(() => [] as AuditRow[]),
        repo.list<AuditRow>("audit_log", { eq: { table_name: "batches" }, order: { column: "at", ascending: false }, limit: 300 }).catch(() => [] as AuditRow[]),
      ])).flatMap((x, i) => (i === 0 ? x : x.filter((r) => r.record_id && batchIds.has(r.record_id)))).sort((a, b) => b.at.localeCompare(a.at))
    : [];
  const batchName = new Map(batches.map((b) => [b.id, b.name]));

  const progress = batches.map((b) => {
    const mine = students.filter((s) => s.batch_id === b.id);
    const end = b.start_date ? addMonths(b.start_date, c.duration_months) : null;
    const span = b.start_date && end ? daysBetween(b.start_date, end) : 0;
    const done = b.start_date && span ? Math.min(100, Math.max(0, Math.round((100 * daysBetween(b.start_date, today)) / span))) : 0;
    const act = mine.filter((s) => s.status === "active");
    const att = act.length ? Math.round(act.reduce((a, s) => a + s.attendance_pct, 0) / act.length) : 0;
    return { b, end, done, count: mine.length, active: act.length, att };
  });

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "details", label: "Course Details" },
    { id: "batches", label: `Batches (${batches.length})` },
    { id: "syllabus", label: "Syllabus" },
    { id: "modules", label: "Modules & Videos" },
    { id: "students", label: `Students (${students.length})` },
    { id: "fees", label: "Fees & Validity" },
    ...(history.length ? [{ id: "history", label: "History" }] : []),
  ];

  const batchFields = (b?: (typeof batches)[number], title = "Batch details") => (
    <FormGroup title={title} first>
      <FormGrid cols={2}>
        <SelectField label="Course" name="course_id" value={b?.course_id ?? c.id} required options={courses.map((x) => [x.id, x.code] as const)} />
        <TextField label="Batch name" name="name" value={b?.name} required placeholder={b ? undefined : `e.g. ${c.code}-Online-Mar26`} />
        <SelectField label="Mode" name="mode" value={b?.mode ?? "hybrid"} options={modeOpts} />
        <TextField label="Start date" name="start_date" type="date" value={b?.start_date} />
      </FormGrid>
    </FormGroup>
  );
  const validityBadge = (d: number | null) => (d === null ? "—" : d < 0 ? <Badge tone="red">Expired</Badge> : <Badge tone={d <= 7 ? "red" : d <= 30 ? "amber" : "slate"}>{d} days</Badge>);

  return (
    <RecordTabs tabs={tabs} initial={initial}>
      <PageHeader
        title="Course & Batch Management 360°"
        subtitle={`${c.code} · ${c.name}`}
        actions={<Link href="/courses" className="btn-ghost">All Courses</Link>}
        tabs={<RecordTabStrip label="Course sections" />}
      />
      <RecordHeader name={c.name} code={c.code} status={<Badge tone="blue">{c.duration_months} months</Badge>}>
        <span className="text-[12px] text-[#475569]">Fee <b>{inr(c.fee)}</b> · valid {validityText}</span>
        <span className="text-[12px] text-[#475569]"><b>{active.length}</b> active / {students.length} students</span>
        <TabLink to="details" className="btn-ghost py-1 text-xs">Edit</TabLink>
        <TabLink to="batches" className="btn-ghost py-1 text-xs">+ Batch</TabLink>
      </RecordHeader>

      {/* ---------------------------------------------------------------- Overview */}
      <TabPanel id="overview" className="space-y-3">
        <h2 className="text-[16px] font-bold text-[#23354b]">Complete course overview</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          <SummaryCard title="Students">
            <li><b>{active.length}</b> active · <b>{students.filter((s) => s.status === "completed").length}</b> completed · <b>{students.length}</b> total</li>
            <li>Expiring in 30 days: <b className={expiring.length ? "text-amber-700" : ""}>{expiring.length}</b> · expired <b className={expired.length ? "text-red-600" : ""}>{expired.length}</b></li>
            <li>Average attendance: <b>{active.length ? Math.round(active.reduce((a, s) => a + s.attendance_pct, 0) / active.length) : 0}%</b></li>
          </SummaryCard>
          <SummaryCard title="Batches">
            <li><b>{batches.length}</b> batches · <b>{progress.filter((p) => p.done > 0 && p.done < 100).length}</b> running</li>
            {progress.slice(0, 3).map((p) => <li key={p.b.id}>{p.b.name} <span className="text-muted">· {p.done}% · {p.active} active</span></li>)}
          </SummaryCard>
          <SummaryCard title="Content & fees">
            <li><b>{syllabus.length}</b> syllabus modules · <b>{mods.length}</b> video modules · <b>{totalVideos}</b> videos</li>
            <li>Collected: <b className="text-emerald-700">{inr(paid)}</b></li>
            <li>Pending: <b className={balance > 0 ? "text-red-600" : ""}>{inr(balance)}</b></li>
          </SummaryCard>
        </div>
        <Block title="Course details" to="details">
          <FieldTable rows={[
            ["Code", c.code], ["Course name", c.name],
            ["Duration", `${c.duration_months} months`], ["Validity", validityText],
            ["Fee", inr(c.fee)], ["Batches", batches.length],
          ]} />
        </Block>
        <Block title="Batches" to="batches">
          <Register head={["Batch", "Mode", "Start → end", "Progress", "Students"]} rows={progress.map((p) => [p.b.name, <span key="m" className="capitalize">{p.b.mode}</span>, `${fmtDate(p.b.start_date)} → ${fmtDate(p.end)}`, `${p.done}%`, `${p.active} active / ${p.count}`])} empty="No batches yet." />
        </Block>
        <Block title="Syllabus" to="syllabus">
          {syllabus.length ? <ol className="list-decimal space-y-0.5 pl-5 text-[13px]">{syllabus.map((m, i) => <li key={i}>{m}</li>)}</ol> : <p className="text-[13px] text-muted">No syllabus yet.</p>}
        </Block>
        <Block title="Modules & videos" to="modules">
          <Register head={["#", "Module", "Videos"]} rows={mods.map((m) => [m.seq, m.name, m.total_videos])} empty="No video modules yet." min="24rem" />
        </Block>
        <Block title="Fees & validity" to="fees">
          <FieldTable rows={[["Course fee", inr(c.fee)], ["Validity", validityText], ["Collected", inr(paid)], ["Pending", inr(balance)], ["Expiring in 30 days", expiring.length], ["Expired", expired.length]]} />
        </Block>
      </TabPanel>

      {/* ---------------------------------------------------------------- Course Details (same save as the course editor on /courses) */}
      <TabPanel id="details" className="space-y-3">
        <Panel title="Course Details">
          <RecordForm action={saveCourseAction}>
            <input type="hidden" name="id" value={c.id} />
            <FormGroup title="Basic information" first>
              <FormGrid cols={2}>
                <TextField label="Code" name="code" value={c.code} required />
                <TextField label="Course name" name="name" value={c.name} required />
              </FormGrid>
            </FormGroup>
            <FormGroup title="Duration & fee">
              <FormGrid cols={3}>
                <TextField label="Compulsory duration (months)" name="duration_months" type="number" value={c.duration_months} hint="The course itself" />
                <TextField label="Complimentary (months)" name="complimentary_months" type="number" min={0} max={12} value={comp} hint="Extra months given only for good conduct; can be cancelled" />
                <TextField label="Fee (₹)" name="fee" type="number" value={c.fee} />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">Save</button></FormActions>
          </RecordForm>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Batches */}
      <TabPanel id="batches" className="space-y-3">
        <Panel title={`Batches (${batches.length})`}>
          <Register
            head={["Batch", "Mode", "Start → end", "Progress", "Students", "Avg attendance"]}
            min="48rem"
            empty="No batches for this course yet."
            rows={progress.map(({ b, end, done, count, active: a, att }) => [
              <span key="n" className="font-medium">{b.name}</span>,
              <span key="m" className="capitalize">{b.mode}</span>,
              `${fmtDate(b.start_date)} → ${fmtDate(end)}`,
              <span key="p" className="flex min-w-32 items-center gap-2"><Progress value={done} tone={done >= 100 ? "green" : "amber"} /><span className="text-xs tabular-nums">{done}%</span></span>,
              `${a} active / ${count}`,
              a ? `${att}%` : null,
            ])}
          />
          <div className="mt-3">
            {batches.map((b) => (
              <RecordEditor key={b.id} title={b.name} meta={[b.mode, b.start_date && fmtDate(b.start_date)].filter(Boolean).join(" · ")}>
                <form action={saveBatchAction}>
                  <input type="hidden" name="id" value={b.id} />
                  {batchFields(b)}
                  <FormActions><button className="btn-primary">Save</button></FormActions>
                </form>
              </RecordEditor>
            ))}
          </div>
          <AddForm>
            <form action={saveBatchAction}>
              {batchFields(undefined, "Add a batch")}
              <FormActions><button className="btn-primary">+ Add</button></FormActions>
            </form>
          </AddForm>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Syllabus */}
      <TabPanel id="syllabus" className="space-y-3">
        <Panel title="Syllabus">
          <p className="mb-3 text-xs text-muted">One module per line (or separated by “;”). Shown on the course pages and used as the course outline.</p>
          <form action={saveSyllabusAction}>
            <input type="hidden" name="id" value={c.id} />
            <FormGroup title={`${c.code} · ${c.name}`} aside={<span className="text-xs text-muted">{c.duration_months} months · {inr(c.fee)} · {syllabus.length} modules</span>} first>
              <FormGrid cols={1}>
                <TextAreaField label="Modules (one per line)" name="syllabus" value={syllabus.join("\n")} rows={Math.max(6, syllabus.length + 1)} placeholder={"e.g. Module 1\nModule 2"} className="font-mono text-xs" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">Save</button></FormActions>
          </form>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Modules & Videos */}
      <TabPanel id="modules" className="space-y-3">
        <Panel title={`Modules & videos (${mods.length} modules · ${totalVideos} videos)`} actions={<Link href="/learning?tab=modules" className="text-xs text-brand">Learning → Modules setup</Link>}>
          {mods.map((m) => (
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
          {!mods.length && <p className="text-[13px] text-muted">No video modules yet.</p>}
          <AddForm>
            <form action={saveRowAction.bind(null, "course_modules")}>
              <input type="hidden" name="course_id" value={c.id} />
              <FormGroup title="Add a module" first>
                <FormGrid cols={3}>
                  <TextField label="Order #" name="seq" type="number" value={mods.length + 1} />
                  <TextField label="Module name" name="name" required placeholder="e.g. AXI Protocol" />
                  <TextField label="Total videos" name="total_videos" type="number" value={10} />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">+ Add</button></FormActions>
            </form>
          </AddForm>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Students */}
      <TabPanel id="students" className="space-y-3">
        <DataGrid
          fileName={`${c.code}-students`}
          minWidth="min-w-[64rem]"
          empty="No students enrolled in this course yet."
          footer={<>Paid {inr(paid)} · Pending {inr(balance)}</>}
          columns={[
            { key: "student", label: "Student" }, { key: "enrol", label: "Enrollment no." }, { key: "batch", label: "Batch" },
            { key: "mode", label: "Mode" }, { key: "progress", label: "Course progress", align: "right" }, { key: "att", label: "Attendance %", align: "right" },
            { key: "paid", label: "Paid", align: "right" }, { key: "pending", label: "Pending", align: "right" }, { key: "validity", label: "Validity" }, { key: "status", label: "Status" },
          ]}
          rows={students.map((s) => {
            const sum = learningSummary([...mods], prog.filter((p) => p.student_id === s.id));
            return {
              key: s.id,
              values: [s.full_name, s.enrollment_no, s.batch_name, s.training_mode, sum.coursePct, s.attendance_pct, s.paid, s.balance, s.days_left === null ? "" : s.days_left < 0 ? "Expired" : `${s.days_left} days`, s.status],
              cells: [
                <Link key="n" href={`/students/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>,
                <span key="e" className="font-mono text-[11px]">{s.enrollment_no}</span>,
                s.batch_name,
                <span key="m" className="capitalize">{s.training_mode}</span>,
                `${sum.coursePct}%`,
                `${s.attendance_pct}%`,
                inr(s.paid),
                s.balance > 0 ? <span key="p" className="text-brand">{inr(s.balance)}</span> : <span key="p" className="text-emerald-600">Fully paid</span>,
                validityBadge(s.days_left),
                <StatusBadge key="s" status={s.status} />,
              ],
            };
          })}
        />
      </TabPanel>

      {/* ---------------------------------------------------------------- Fees & Validity */}
      <TabPanel id="fees" className="space-y-3">
        <Block title="Fees & validity" to="details">
          <FieldTable rows={[
            ["Course fee", inr(c.fee)], ["Duration", `${c.duration_months} months`],
            ["Validity", `${validityText} from admission`], ["Students", students.length],
            ["Fees collected", inr(paid)], ["Fees pending", inr(balance)],
            ["Expiring in 30 days", expiring.length], ["Expired", expired.length],
          ]} />
        </Block>
        <Panel title={`Validity watch (${expiring.length + expired.length})`} actions={<Link href="/validity" className="text-xs text-brand">Validity & expiry →</Link>}>
          <Register
            head={["Student", "Batch", "Valid until", "Days left", "Pending fee", "Status"]}
            min="44rem"
            empty="No students expiring in the next 30 days."
            rows={[...expired, ...expiring].sort((a, b) => (a.days_left ?? 0) - (b.days_left ?? 0)).map((s) => [
              <Link key="n" href={`/students/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>,
              s.batch_name,
              fmtDate(s.validity_end),
              validityBadge(s.days_left),
              s.balance > 0 ? inr(s.balance) : null,
              <StatusBadge key="s" status={s.status} />,
            ])}
          />
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- History */}
      {history.length > 0 && (
        <TabPanel id="history" className="space-y-3">
          <Panel title={`History (${history.length})`}>
            <AuditRegister rows={history} label={(r) => (r.table_name === "courses" ? "Course" : `Batch · ${batchName.get(r.record_id ?? "") ?? ""}`)} />
          </Panel>
        </TabPanel>
      )}
    </RecordTabs>
  );
}
