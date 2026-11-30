import { HrRecord } from "./record";

export const metadata = { title: "HR contact" };

export default async function HrContactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  return <HrRecord id={id} sp={sp} initial={typeof sp.tab === "string" ? sp.tab : undefined} />;
}
