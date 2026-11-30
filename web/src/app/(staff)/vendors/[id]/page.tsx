import { VendorRecord } from "./record";

export const metadata = { title: "Vendor record" };

export default async function VendorRecordPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  return <VendorRecord id={id} initial={typeof sp.tab === "string" ? sp.tab : undefined} />;
}
