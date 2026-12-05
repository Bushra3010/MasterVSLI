import { FormActions, FormGrid, FormGroup, FormSection, SelectField, TextField } from "@/components/form-sections";
import { Badge } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import type { CollegeSubmission } from "@/lib/types-colleges";
import { submitCollegeContactAction } from "../actions-360";

const TONE = { pending: "amber", verified: "green", rejected: "red" } as const;

/** Student shares their college's TPO / HOD contact (Education tab), and sees the contacts they shared so far. */
export function CollegeContactCard({ shared }: { shared: CollegeSubmission[] }) {
  return (
    <FormSection title="Your college's TPO / HOD contact" className="mt-4">
      {shared.length > 0 && (
        <div className="mb-4 overflow-x-auto">
          <table className="grid-edit w-full text-[13px]">
            <thead><tr><th>Shared on</th><th>College</th><th>Contact person</th><th>Designation</th><th>Mobile</th><th>Email</th><th>Department</th><th>Status</th></tr></thead>
            <tbody>
              {shared.map((c) => (
                <tr key={c.id}>
                  <td className="px-2 py-1.5 whitespace-nowrap">{fmtDate(c.created_at)}</td>
                  <td className="px-2 py-1.5">{c.college_name}{c.city ? `, ${c.city}` : ""}</td>
                  <td className="px-2 py-1.5">{c.contact_name}</td>
                  <td className="px-2 py-1.5">{c.designation ?? "—"}</td>
                  <td className="px-2 py-1.5">{c.phone}</td>
                  <td className="px-2 py-1.5">{c.email ?? "—"}</td>
                  <td className="px-2 py-1.5">{c.department ?? "—"}</td>
                  <td className="px-2 py-1.5"><Badge tone={TONE[c.status] ?? "slate"}>{c.status === "verified" ? "Added" : c.status === "rejected" ? "Not added" : "Pending review"}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form action={submitCollegeContactAction}>
        <input type="hidden" name="back" value="profile" />
        <FormGroup title="College" first>
          <FormGrid cols={3}>
            <TextField label="College" name="college_name" id="college_name" required wide />
            <TextField label="City" name="city" id="c_city" />
          </FormGrid>
        </FormGroup>
        <FormGroup title="Contact person">
          <FormGrid cols={5}>
            <TextField label="Contact person" name="contact_name" id="contact_name" required />
            <SelectField label="Designation" name="designation" id="designation" options={["TPO", "HOD", "Principal", "Faculty"]} />
            <TextField label="Mobile" name="phone" id="c_phone" type="tel" required />
            <TextField label="Email ID" name="email" id="c_email" type="email" required placeholder="e.g. tpo@college.edu" />
            <TextField label="Department" name="department" id="department" placeholder="e.g. ECE" />
          </FormGrid>
        </FormGroup>
        <FormActions note="Our college relations team reviews each contact."><button className="btn-primary">Share contact</button></FormActions>
      </form>
    </FormSection>
  );
}
