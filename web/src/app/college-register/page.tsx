import Image from "next/image";
import { FormActions, FormGrid, FormSection, SelectField, TextField } from "@/components/form-sections";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "College registration" };

/** Public page colleges use to connect with MasterVLSI. Entries wait for staff verification. */
export default async function CollegeRegisterPage({ searchParams }: PageProps<"/college-register">) {
  const sp = await searchParams;
  return (
    <main className="min-h-screen bg-canvas p-4 sm:py-10">
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <div><Image src="/logo-official.png" alt="MasterVLSI — Leader In Semiconductor Industry" width={220} height={52} unoptimized priority className="h-12 w-auto" /></div>
        <PageHeader title="College Registration" subtitle="Partner with MasterVLSI — tell us about your college and the right person to contact. Our college relations team verifies every entry." />
        {sp.sent ? (
          <div className="rounded-[9px] border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">Thank you! Our college relations team will contact you shortly.</div>
        ) : (
          <form action="/api/public/college" method="post" className="space-y-4">
            {typeof sp.error === "string" && <div role="alert" className="rounded-[9px] border border-red-200 bg-red-50 p-2 text-sm text-red-800">{sp.error}</div>}
            <FormSection title="College Details">
              <FormGrid cols={2}>
                <TextField label="College name" name="college_name" required minLength={3} wide />
                <TextField label="City" name="city" />
                <TextField label="State" name="state" />
              </FormGrid>
            </FormSection>
            <FormSection title="Contact Person">
              <FormGrid cols={3}>
                <TextField label="Your name" name="contact_name" required minLength={2} />
                <SelectField label="Designation" name="designation" options={["TPO", "HOD", "Principal", "Faculty", "Other"]} />
                <TextField label="Department" name="department" placeholder="ECE" />
                <TextField label="Mobile" name="phone" type="tel" />
                <TextField label="Email" name="email" type="email" />
              </FormGrid>
              <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
              <FormActions><button className="btn-primary">Submit</button></FormActions>
            </FormSection>
          </form>
        )}
      </div>
    </main>
  );
}
