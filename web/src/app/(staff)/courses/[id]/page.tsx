import { CourseRecord } from "./record";

export const metadata = { title: "Course record" };

export default async function CourseRecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  return <CourseRecord id={id} initial={typeof sp.tab === "string" ? sp.tab : undefined} />;
}
