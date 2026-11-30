import { LeadRecord } from "./record";

export const metadata = { title: "Lead" };

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  return <LeadRecord id={id} sp={sp} initial={typeof sp.tab === "string" ? sp.tab : undefined} />;
}
