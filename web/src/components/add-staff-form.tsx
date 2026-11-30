import { addStaffAction } from "@/app/(staff)/actions";
import { FormActions, FormGrid, FormGroup, SelectField, TextField } from "@/components/form-sections";

/** "Add staff member" form; returns to `back` with a message. `compact` fits it into a narrow column. */
export function AddStaffForm({ back, company = "mastervlsi", compact = false, branches = [] }: {
  back: string;
  company?: string;
  compact?: boolean;
  branches?: { id: string; name: string }[];
}) {
  const cols = compact ? 2 : 4;
  return (
    <form action={addStaffAction}>
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="company" value={company} />
      <FormGroup title="Personal information" first>
        <FormGrid cols={cols}>
          <TextField label="Full name" name="full_name" required minLength={2} wide />
          <TextField label="Email" name="email" type="email" />
          <TextField label="Mobile" name="phone" type="tel" />
        </FormGrid>
      </FormGroup>
      <FormGroup title="Employment details">
        <FormGrid cols={cols}>
          <TextField label="Employee code" name="employee_code" placeholder="Auto (MVE001…)" />
          <TextField label="Designation" name="designation" placeholder="e.g. DV Trainer" />
          <TextField label="Department" name="department" placeholder="Training" />
          <TextField label="Joining date" name="joining_date" type="date" />
          <TextField label="Monthly salary (₹)" name="monthly_salary" type="number" min={0} />
          {branches.length > 0 && (
            <SelectField label="Branch" name="branch_id" blank="All branches" options={branches.map((b) => [b.id, b.name] as const)} hint="Staff with a branch see only that branch's students" />
          )}
        </FormGrid>
      </FormGroup>
      <FormActions>
        <button className="btn-primary">+ Add staff member</button>
      </FormActions>
    </form>
  );
}
