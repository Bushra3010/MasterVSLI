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
import { Flash } from "@/components/student360";
import { CollegeContactCard } from "./college-contact";
import { portalStageUploadAction, portalUploadAction, saveOwnProfileAction } from "../actions";

export const metadata = { title: "My profile" };

export default async function MyProfile({ searchParams }: PageProps<"/portal/profile">) {
  const sp = await searchParams;
  const s = await requireStudent();
  const [p, options, d, submissions] = await Promise.all([
    (await getStudentReadRepo()).profile(s.studentId),
    createProfileRepo(getServiceStore()).options(),
    // Shared with the portal layout's request-scoped cache; only the completion % is used here.
    getStudent360(s.studentId).catch(() => null),
    // TPO / HOD contacts this student shared (Education tab).
    getServiceStore().select<CollegeSubmission>("college_submissions", { order: { column: "created_at", ascending: false } })
      .catch(() => [] as CollegeSubmission[]),
  ]);
  if (!p) return <p>Profile not found.</p>;
  const ids = currentDocs(p.documents).filter((x) => ["photo", "id_proof", "address_proof"].includes(x.kind));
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
      />
      <ProfileForm mode="student" action={saveOwnProfileAction} student={p.student} education={p.education} refs={{}} options={options} cancelHref="/portal" />
      {/* Photo, ID proof and address proof: Personal Information tab only. The office verifies them. */}
      <ShowOnFormTab tab="personal-tab" first>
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
        <UploadForm action={portalUploadAction} stage={portalStageUploadAction} kinds={["id_proof", "address_proof"]} />
        <p className="mt-2 text-[11px] text-muted">Your photo is uploaded by the institute office.</p>
      </Card>
      </ShowOnFormTab>
      <ShowOnFormTab tab="education-tab">
        <CollegeContactCard shared={shared} />
      </ShowOnFormTab>
    </>
  );
}
