import Image from "next/image";
import { FormActions, FormGrid, FormSection, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { PageHeader } from "@/components/ui";
import { getServiceRepo } from "@/lib/server";

export const metadata = { title: "Apply for admission" };

/** Public admission enquiry form. The website can link here or post to /api/public/admission. */
export default async function ApplyPage({ searchParams }: PageProps<"/apply">) {
  const sp = await searchParams;
  const courses = await getServiceRepo().courses().catch(() => []);
  return (
    <main className="min-h-screen bg-canvas p-4 sm:py-10">
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <div className="flex items-center gap-2">
          <Image src="/logo-official.png" alt="MasterVLSI — Leader In Semiconductor Industry" width={220} height={52} unoptimized priority className="h-12 w-auto" />
        </div>
        <PageHeader title="Apply for Admission" subtitle="Tell us about yourself and the course you are interested in. Our admissions team will call or email you." />
        {sp.sent ? (
          <div className="rounded-[9px] border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            Thank you! Your enquiry has reached our admissions team. We will call or email you shortly.
          </div>
        ) : (
          <form action="/api/public/admission" method="post" className="space-y-4">
            <FormSection title="Your Details">
              <FormGrid cols={2}>
                <TextField label="Full name" name="full_name" required minLength={2} wide />
                <TextField label="Mobile" name="phone" type="tel" />
                <TextField label="Email" name="email" type="email" />
                <TextField label="City" name="city" />
              </FormGrid>
            </FormSection>
            <FormSection title="Course of Interest">
              <FormGrid cols={2}>
                <SelectField label="Course" name="course_code" value="" blank="Not sure yet">
                  {courses.map((c) => <option key={c.id} value={c.code}>{c.name}</option>)}
                </SelectField>
                <TextAreaField label="Message" name="message" rows={3} />
              </FormGrid>
              <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
              <FormActions note="Give a mobile number or email so we can reach you."><button className="btn-primary">Submit enquiry</button></FormActions>
            </FormSection>
          </form>
        )}
      </div>
    </main>
  );
}
