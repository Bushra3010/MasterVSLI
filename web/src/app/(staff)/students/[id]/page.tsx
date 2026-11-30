import { StudentRecord } from "./record";

export const metadata = { title: "Student profile" };

export default async function StudentPage({ params, searchParams }: PageProps<"/students/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  return <StudentRecord id={id} sp={sp} initial={typeof sp.tab === "string" ? sp.tab : undefined} />;
}
