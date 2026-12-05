"use client";

import { useState } from "react";
import { FormActions, FormGrid, SelectField, TextField } from "@/components/form-sections";

/** Add-a-resume form. Picking "Other" as the domain asks for the subject name. */
export function ResumeForm({ action, domains }: { action: (form: FormData) => Promise<void>; domains: readonly string[] }) {
  const [domain, setDomain] = useState(domains[0] ?? "");
  return (
    <form action={action} onReset={() => setDomain(domains[0] ?? "")}>
      <FormGrid cols={2}>
        <TextField label="Resume name" name="title" id="title" required placeholder="e.g. DV Resume" wide />
        <SelectField label="Domain" name="domain" id="domain" options={domains} required onValue={setDomain} />
        <TextField label="Version" name="version" id="version" value="v1" required placeholder="e.g. v1" maxLength={20} />
        {domain === "Other" && (
          <TextField label="Subject / domain name" name="domain_other" id="domain_other" required maxLength={60} placeholder="e.g. Memory Design, Formal Verification" wide />
        )}
        <div className="sm:col-span-2"><label className="label" htmlFor="file">File (PDF or Word, max 5 MB) <span className="text-red-600">*</span></label><input id="file" name="file" type="file" required accept=".pdf,.doc,.docx" className="input" /></div>
      </FormGrid>
      <p className="mt-2 text-[11px] text-muted">Each resume needs a different name, domain or version. For an updated copy of the same resume, use the next version (v2, v3 …).</p>
      <FormActions><button className="btn-primary">Add resume</button></FormActions>
    </form>
  );
}
