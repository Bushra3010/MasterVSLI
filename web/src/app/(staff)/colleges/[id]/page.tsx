import { CollegeRecord } from "./record";

export const metadata = { title: "College record" };

export default async function CollegeRecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  return <CollegeRecord id={id} sp={sp} initial={typeof sp.tab === "string" ? sp.tab : undefined} />;
}
