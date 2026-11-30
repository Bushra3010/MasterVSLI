import { ProfileForm } from "@/components/profile-form";
import { RecordHeader } from "@/components/form-sections";
import { PageHeader, StatusBadge } from "@/components/ui";
import { createProfileRepo } from "@/lib/profile";
import { getStudentReadRepo } from "@/lib/server";
import { getServiceStore, requireStudent } from "@/lib/session";
import { getStudent360 } from "@/lib/student360";
import { saveOwnProfileAction } from "../actions";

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
    </>
  );
}
