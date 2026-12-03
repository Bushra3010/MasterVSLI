import { ProfileForm } from "@/components/profile-form";
import { RecordHeader } from "@/components/form-sections";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { createProfileRepo } from "@/lib/profile";
import { getStudentReadRepo } from "@/lib/server";
import { getServiceStore, requireStudent } from "@/lib/session";
import { getStudent360 } from "@/lib/student360";
import { UploadForm } from "@/components/documents-card";
import { ShowOnFormTab } from "@/components/form-tabs";
import { fmtDate } from "@/lib/format";
import { docFileName } from "@/lib/types";
import { portalUploadAction, saveOwnProfileAction } from "../actions";

export const metadata = { title: "My profile" };

export default async function MyProfile() {
  const s = await requireStudent();
  const [p, options, d] = await Promise.all([
    (await getStudentReadRepo()).profile(s.studentId),
    createProfileRepo(getServiceStore()).options(),
    // Shared with the portal layout's request-scoped cache; only the completion % is used here.
    getStudent360(s.studentId).catch(() => null),
  ]);
  if (!p) return <p>Profile not found.</p>;
  return (
    <>
      <PageHeader title="My Profile" subtitle="Keep your details up to date. Course, fees and access are managed by the institute office." />
      <RecordHeader
        name={p.student.full_name}
        code={p.student.enrollment_no}
        completion={d?.completion.pct}
        status={<StatusBadge status={p.student.status} />}
      />
      <ProfileForm mode="student" action={saveOwnProfileAction} student={p.student} education={p.education} refs={{}} options={options} cancelHref="/portal" />
      {/* Address proof, as on the office's student record: Personal Information tab only. The office verifies it. */}
      <ShowOnFormTab tab="personal-tab" first>
      <Card title="Address proof" className="mt-4" bodyClass="p-4">
        <table className="grid-edit w-full text-[13px]">
          <thead><tr><th>File</th><th>Uploaded</th><th>Verified</th></tr></thead>
          <tbody>
            {p.documents.filter((x) => x.kind === "address_proof").map((x) => (
              <tr key={x.id}>
                <td className="px-2 py-1.5"><a href={`/api/documents/${x.id}`} target="_blank" rel="noreferrer" className="font-medium text-navy hover:text-brand">{docFileName(x.storage_path)}</a></td>
                <td className="px-2 py-1.5">{fmtDate(x.uploaded_at)}</td>
                <td className="px-2 py-1.5">{x.verified ? "Verified" : "Pending"}</td>
              </tr>
            ))}
            {!p.documents.some((x) => x.kind === "address_proof") && <tr><td colSpan={3} className="px-2 py-2 text-muted">No attachment selected.</td></tr>}
          </tbody>
        </table>
        <UploadForm action={portalUploadAction} kinds={["address_proof"]} />
      </Card>
      </ShowOnFormTab>
    </>
  );
}
