import { portalChoices } from "@/app/workspace/store";
import { ProfileForm } from "@/components/profile-form";
import { RecordHeader } from "@/components/form-sections";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { createProfileRepo } from "@/lib/profile";
import { getStudentReadRepo } from "@/lib/server";
import { getServiceStore, requireStudent } from "@/lib/session";
import { getStudent360 } from "@/lib/student360";
import { UploadForm } from "@/components/documents-card";
import { ProfilePhoto } from "@/components/profile-photo";
import { ShowOnFormTab } from "@/components/form-tabs";
import { fmtDate } from "@/lib/format";
import { DOC_KINDS, currentDocs, docFileName, latestPhoto } from "@/lib/types";
import type { CollegeSubmission } from "@/lib/types-colleges";
import type { CourseModule, ModuleProgress } from "@/lib/types";
import Link from "@/components/link";
import { Flash } from "@/components/student360";
import { CollegeContactCard } from "./college-contact";
import { SocialStep } from "./social-step";
import { PendingDetails } from "@/components/pending-details";
import { socialDone } from "@/lib/social";
import { portalStageUploadAction, portalUploadAction, saveOwnProfileAction } from "../actions";

export const metadata = { title: "My profile" };

export default async function MyProfile({ searchParams }: PageProps<"/portal/profile">) {
  const sp = await searchParams;
  const s = await requireStudent();
  const read = await getStudentReadRepo();
  const [p, options, d, submissions, mods, prog, directory] = await Promise.all([
    (await getStudentReadRepo()).profile(s.studentId),
    createProfileRepo(getServiceStore()).options(),
    // Shared with the portal layout's request-scoped cache; only the completion % is used here.
    getStudent360(s.studentId).catch(() => null),
    // TPO / HOD contacts this student shared (Education tab).
    getServiceStore().select<CollegeSubmission>("college_submissions", { order: { column: "created_at", ascending: false } })
      .catch(() => [] as CollegeSubmission[]),
    read.profile(s.studentId).then((x) => x?.student.course_id ? read.list<CourseModule>("course_modules", { eq: { course_id: x.student.course_id } }) : []).catch(() => [] as CourseModule[]),
    read.list<ModuleProgress>("module_progress", { eq: { student_id: s.studentId } }).catch(() => [] as ModuleProgress[]),
    portalChoices(s.demo),
  ]);
  if (!p) return <p>Profile not found.</p>;
  const ids = currentDocs(p.documents).filter((x) => ["photo", "id_proof", "address_proof"].includes(x.kind));
  // Step 1: the official social pages must be followed before the profile can be filled in.
  if (!socialDone(p.student.extra)) return (
    <>
      <PageHeader title="My Profile" subtitle="Complete step 1 to continue your registration." />
      <SocialStep opened={p.student.extra?.social?.opened ?? {}} done={p.student.extra?.social?.done ?? {}} />
    </>
  );
  const pending = sp.pending === "1";
  const shared = submissions.filter((r) => r.source !== "public_form" && r.submitted_by?.endsWith(`(${p.student.enrollment_no})`));
  return (
    <>
      <PageHeader title="My Profile" subtitle="Keep your details up to date. Course, fees and access are managed by the institute office." />
      <Flash sp={sp} />
      <RecordHeader
        name={p.student.full_name}
        code={p.student.enrollment_no}
        photoEdit={
          <div className="size-16 overflow-hidden rounded-[6px] border border-[#dce4ed] bg-slate-50">
            {(() => { const ph = latestPhoto(p.documents); return <ProfilePhoto src={ph ? `/api/documents/${ph.id}` : null} name={p.student.full_name} className="size-full" />; })()}
          </div>
        }
        completion={d?.completion.pct}
        status={<StatusBadge status={p.student.status} />}
      >
        {d && <PendingDetails name={p.student.full_name} pct={d.completion.pct} items={d.completion.missing} completeHref="/portal/profile?pending=1" />}
      </RecordHeader>
      <ProfileForm directory={directory} mode="student" pendingMode={pending} fullHref="/portal/profile" slots={{ training: <CurrentTraining p={p} mods={mods} prog={prog} /> }} action={saveOwnProfileAction} student={p.student} education={p.education} refs={{}} options={options} cancelHref="/portal" />
      {/* Photo, ID proof and address proof: Personal Information tab only. The office verifies them. */}
      <ShowOnFormTab tab="address-tab">
      <Card title="Photo, ID proof & address proof" className="mt-4" bodyClass="p-4">
        <table className="grid-edit w-full text-[13px]">
          <thead><tr><th>Document</th><th>File</th><th>Uploaded</th><th>Verified</th></tr></thead>
          <tbody>
            {ids.map((x) => (
              <tr key={x.id}>
                <td className="px-2 py-1.5">{DOC_KINDS[x.kind] ?? x.kind}</td>
                <td className="px-2 py-1.5"><a href={`/api/documents/${x.id}`} target="_blank" rel="noreferrer" className="font-medium text-navy hover:text-brand">{docFileName(x.storage_path)}</a></td>
                <td className="px-2 py-1.5">{fmtDate(x.uploaded_at)}</td>
                <td className="px-2 py-1.5">{x.verified ? "Verified" : "Pending"}</td>
              </tr>
            ))}
            {!ids.length && <tr><td colSpan={4} className="px-2 py-2 text-muted">Nothing uploaded yet.</td></tr>}
          </tbody>
        </table>
        <UploadForm action={portalUploadAction} stage={portalStageUploadAction} kinds={["photo", "id_proof", "address_proof"]} />
        <p className="mt-2 text-[11px] text-muted">Photo: a clear passport-style JPG or PNG — it is printed on your ID card. The office verifies every upload.</p>
      </Card>
      </ShowOnFormTab>
      <ShowOnFormTab tab="education-tab">
        <CollegeContactCard shared={shared} />
      </ShowOnFormTab>
    </>
  );
}

/** Training tab: the student's current MasterVLSI training at a glance (read-only; the office manages it). */
function CurrentTraining({ p, mods, prog }: { p: NonNullable<Awaited<ReturnType<Awaited<ReturnType<typeof getStudentReadRepo>>["profile"]>>>; mods: CourseModule[]; prog: ModuleProgress[] }) {
  const st = p.student;
  const total = mods.reduce((a, m) => a + Number(m.total_videos || 0), 0);
  const done = mods.reduce((a, m) => a + Math.min(Number(m.total_videos || 0), Number(prog.find((r) => r.module_id === m.id)?.videos_done ?? 0)), 0);
  const pct = total ? Math.round((100 * done) / total) : 0;
  const x = st.extra ?? {};
  const rows: [string, React.ReactNode][] = [
    ["Course", p.course?.name ?? "—"], ["Batch", p.batch?.name ?? "—"], ["Training mode", st.training_mode ? st.training_mode[0].toUpperCase() + st.training_mode.slice(1) : "—"],
    ["Admission date", fmtDate(st.admission_date)],
    ["Course duration", p.course?.duration_months ? `${p.course.duration_months} months compulsory${x.complementary_months ? ` + ${x.complementary_months} months complimentary` : ""}` : "—"],
    ["Valid till", fmtDate(st.validity_end)], ["Status", <StatusBadge key="s" status={st.status} />],
    ["Recorded videos", total ? `${done} of ${total} completed (${pct}%)` : "No video topics yet"],
  ];
  return (
    <Card title="Current training at MasterVLSI">
      <dl className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2 lg:grid-cols-4">
        {rows.map(([k, v]) => <div key={k}><dt className="text-[11px] text-muted">{k}</dt><dd className="font-medium text-[#23354b]">{v}</dd></div>)}
      </dl>
      {total > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="table min-w-[32rem] text-[12px]">
            <thead><tr><th>Topic</th><th>Videos</th><th>Completed</th><th>Progress</th></tr></thead>
            <tbody>{mods.map((m) => { const d = Math.min(Number(m.total_videos || 0), Number(prog.find((r) => r.module_id === m.id)?.videos_done ?? 0)); const pc = m.total_videos ? Math.round((100 * d) / m.total_videos) : 0; return (
              <tr key={m.id}><td>{m.name}</td><td>{m.total_videos}</td><td>{d}</td><td><div className="flex items-center gap-1.5"><div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-[#c65d25]" style={{ width: `${pc}%` }} /></div>{pc}%</div></td></tr>
            ); })}</tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted">Course, batch and validity are managed by the institute office. <Link href="/portal/learning" className="underline">Open Learning &amp; Assessments →</Link></p>
    </Card>
  );
}
