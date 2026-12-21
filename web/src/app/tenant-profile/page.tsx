import type { Metadata } from "next";
import Image from "next/image";
import { FormActions, FormGrid, FormSection, TextField } from "@/components/form-sections";
import { PageHeader } from "@/components/ui";
import { MEMBERS, memberFields, tenantByKey, tenantFields } from "@/lib/tenant-link";

// The address holds the tenant's private key: never index it or pass it to another site.
export const metadata: Metadata = { title: "Tenant profile", robots: { index: false, follow: false }, referrer: "same-origin" };
export const dynamic = "force-dynamic";

export default async function TenantProfilePage({ searchParams }: PageProps<"/tenant-profile">) {
  const sp = await searchParams;
  const p = await tenantByKey(sp.k);
  const rows = Math.max(MEMBERS, p?.members?.length ?? 0);
  return (
    <main className="min-h-screen bg-canvas p-4 sm:py-10">
      <div className="mx-auto w-full max-w-4xl space-y-4">
        <div><Image src="/logo-official.png" alt="MasterVLSI" width={220} height={52} unoptimized priority className="h-12 w-auto" /></div>
        {!p ? (
          <PageHeader title="Link not active" subtitle="This tenant link is not valid any more. Please ask the office for a new one." />
        ) : (
          <>
            <PageHeader title={`Tenant profile · Flat ${p.flat}`} subtitle="Fill in your details and press Save. You can open this link again any time to update them." />
            {sp.saved && <div role="status" className="rounded-[9px] border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">Your details are saved. The office can see them now.</div>}
            {typeof sp.error === "string" && <div role="alert" className="rounded-[9px] border border-red-200 bg-red-50 p-3 text-sm text-red-800">{sp.error}</div>}
            <form action="/api/public/tenant" method="post" className="space-y-4">
              <input type="hidden" name="k" value={String(sp.k)} />
              <FormSection title="Your Details">
                <FormGrid cols={3}>
                  {tenantFields.map(([key, label, type, required]) => (
                    <TextField key={key} label={label} name={key} type={type} required={required} value={p[key] ?? ""} wide={key === "address"}
                      {...(type === "tel" ? { pattern: "\\+?[0-9 \\-]{10,18}", title: "Enter at least 10 digits" } : {})} />
                  ))}
                  <TextField label="Aadhaar number (12 digits)" name="aadhaarFull" inputMode="numeric" maxLength={14} pattern="[0-9]{4} ?[0-9]{4} ?[0-9]{4}" title="Enter all 12 digits"
                    placeholder={p.aadhaarFull ? `Saved · ends with ${String(p.aadhaarFull).slice(-4)}` : ""} />
                </FormGrid>
              </FormSection>
              <FormSection title="People Living With You">
                <div className="space-y-3">
                  {Array.from({ length: rows }, (_, i) => (
                    <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                      {memberFields.map(([key, label, type]) => (
                        <label key={key} className="text-xs text-slate-600">
                          {label}
                          <input className="input mt-1 w-full" name={`m${i}.${key}`} type={type} defaultValue={p.members?.[i]?.[key] ?? ""} maxLength={120} />
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs text-slate-500">Leave the rows you do not need blank. Clear a name to remove that person.</p>
              </FormSection>
              <FormActions><button className="btn-primary">Save</button></FormActions>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
