import { DriveRecord } from "./record";

export const metadata = { title: "Placement drive" };

export default async function DriveRecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  return <DriveRecord id={id} initial={typeof sp.tab === "string" ? sp.tab : undefined} />;
}
