import { StaffRecord } from "./record";

export const metadata = { title: "Staff record" };

export default async function StaffRecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  return <StaffRecord id={id} initial={typeof sp.tab === "string" ? sp.tab : undefined} />;
}
