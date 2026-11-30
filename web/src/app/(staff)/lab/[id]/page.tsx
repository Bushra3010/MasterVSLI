import { LabSystemRecord } from "./record";

export const metadata = { title: "Lab system record" };

export default async function LabSystemRecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  return <LabSystemRecord id={id} initial={typeof sp.tab === "string" ? sp.tab : undefined} />;
}
