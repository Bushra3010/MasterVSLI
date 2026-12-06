import type { ReactNode } from "react";
import { FormActions, FormGrid, FormGroup, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { addRequirementAction } from "./actions";

/** The statuses offered when a requirement is added ("On hold" is stored as pending). */
export const NEW_REQUIREMENT_STATUSES: [string, string][] = [["tentative", "Tentative"], ["confirmed", "Confirmed"], ["pending", "On hold"], ["closed", "Closed"]];

/**
 * "Hiring requirement" + "Candidate profile": every field required. Used on the HR record and on the
 * Requirements tab; `hr` is the HR field (a picker, or the record's own HR with a hidden hr_id).
 */
export function RequirementForm({ hr, company, staff, owner, hidden }: { hr: ReactNode; company?: string | null; staff: string[]; owner?: string | null; hidden?: ReactNode }) {
  return (
    <form action={addRequirementAction}>
      {hidden}
      <FormGroup title="Hiring requirement" first>
        <FormGrid cols={3}>
          <TextField label="Company name" name="company" value={company ?? ""} required />
          {hr}
          <TextField label="Role" name="role" required />
          <TextField label="Expected CTC (LPA)" name="ctc" type="number" min={0} step="0.1" placeholder="e.g. 6.5" required />
          <SelectField label="Status" name="status" options={NEW_REQUIREMENT_STATUSES} value="tentative" required />
          <SelectField label="Staff handling it" name="assigned_to" value={owner ?? ""} blank="Select staff" required>
            {staff.map((n) => <option key={n}>{n}</option>)}
          </SelectField>
          <TextField label="Interview start date" name="interview_from" type="date" required />
          <TextField label="Interview end date" name="interview_to" type="date" required />
          <SelectField label="Mode of interview" name="interview_mode" blank="Select mode" options={["Online", "Offline", "Hybrid"]} required />
        </FormGrid>
      </FormGroup>
      <FormGroup title="Candidate profile">
        <FormGrid cols={3}>
          <TextField label="Qualification" name="qualification" placeholder="e.g. B.Tech, BCA" required />
          <TextField label="Branches" name="branches" placeholder="e.g. CSE, IT, ECE" required />
          <TextField label="Technical domain" name="domain" placeholder="e.g. VLSI, Embedded" required />
          <TextField label="Minimum passout year" name="passout_from" type="number" min={1900} max={2100} step={1} placeholder="e.g. 2023" required />
          <TextField label="Maximum passout year" name="passout_to" type="number" min={1900} max={2100} step={1} placeholder="e.g. 2026" required />
          <SelectField label="Category" name="category" blank="Select category" options={["Fresher", "Experienced", "Both"]} required />
          <TextAreaField label="Other special requirements" name="special" rows={3} placeholder="Write None if there are none" required />
        </FormGrid>
      </FormGroup>
      <FormActions><button className="btn-primary">Add requirement</button></FormActions>
    </form>
  );
}
