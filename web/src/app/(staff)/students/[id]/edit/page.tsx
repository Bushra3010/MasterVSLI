import { StudentRecord } from "../record";

export const metadata = { title: "Edit student" };

/** Editing opens the same student record, on Personal Information. */
export default async function EditStudentPage({ params, searchParams }: PageProps<"/students/[id]/edit">) {
  const { id } = await params;
  const sp = await searchParams;
  return <StudentRecord id={id} sp={sp} initial={typeof sp.tab === "string" ? sp.tab : "personal"} />;
}
