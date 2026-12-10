"use client";

import { useState } from "react";
import { FormGrid, FormGroup, FormSection, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { GraduationCap } from "lucide-react";
import type { Client, College } from "@/lib/types";

const YEAR_NOW = new Date().getFullYear();
const PASSOUT_YEARS = Array.from({ length: 31 }, (_, k) => String(YEAR_NOW + 5 - k));

/** Two to four answer buttons in a row; one must be picked. */
function Choice({ label, name, options, value, onChange }: { label: string; name: string; options: readonly string[]; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="label">{label}<span className="text-red-600"> *</span></legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o} className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-[7px] border px-4 text-[13px] font-medium ${value === o ? "border-brand bg-brand-soft text-navy" : "border-[#cdd8e4] text-[#23354b]"}`}>
            <input type="radio" name={name} value={o} checked={value === o} onChange={() => onChange(o)} required /> {o}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * College details for normal and college students: programme, year of passout, college and technical knowledge
 * (all required except the projects). Normal students also say Fresher or Career Gap; college students add
 * their register (roll) number and current semester.
 */
export function CollegeLite({ colleges, college }: { colleges: College[]; college: boolean }) {
  const [program, setProgram] = useState("B.Tech");
  const [type, setType] = useState("Fresher");
  return (
    <FormSection title={<span className="flex items-center gap-2"><GraduationCap size={17} className="text-navy" /> College Details ({college ? "College Student" : "Normal Student"})</span>}>
      <FormGrid cols={4}>
        <Choice label="Program" name="program" options={["B.Tech", "M.Tech"]} value={program} onChange={setProgram} />
        {!college && <Choice label="Student Type" name="student_type" options={["Fresher", "Career Gap"]} value={type} onChange={setType} />}
        <SelectField label={college ? "Year of passout (expected)" : "Year of Passout"} name="passout_year" blank="Select" options={PASSOUT_YEARS} required />
        <div>
          <label className="label" htmlFor="college_name">College Name<span className="text-red-600"> *</span></label>
          <input id="college_name" name="college_name" list="college-name-list" required maxLength={150} placeholder="e.g. XYZ College of Engineering" className="input" autoComplete="off" />
          <datalist id="college-name-list">{colleges.map((c) => <option key={c.id} value={c.name}>{c.city ?? ""}</option>)}</datalist>
        </div>
        {college && <TextField label="Register / Roll No." name="roll_no" placeholder="e.g. 4MV22EC042" required />}
        {college && <SelectField label="Current semester" name="semester" blank="Select" options={["1", "2", "3", "4"]} required />}
        <TextAreaField label="Technical knowledge and major projects done" name="tech_knowledge" rows={2} maxLength={2000} placeholder="e.g. Verilog, SystemVerilog, UVM, AXI; Project: SoC Verification, PCIe VIP" />
      </FormGrid>
    </FormSection>
  );
}

type Hr = { role: string; name: string; phone: string; email: string; linkedin: string };

/** Corporate student: employee ID, technical knowledge / major projects, and the company's HR contacts (role, name, mobile, email, LinkedIn). The company is optional. */
export function CorporateLite({ clients }: { clients: Client[] }) {
  const [rows, setRows] = useState<Hr[]>([{ role: "HR", name: "", phone: "", email: "", linkedin: "" }]);
  const set = (i: number, k: keyof Hr, v: string) => setRows((r) => r.map((x, n) => (n === i ? { ...x, [k]: v } : x)));
  return (
    <FormSection title="Corporate student">
      <FormGroup title="Employee" first>
        <FormGrid cols={3}>
          <TextField label="Employee ID" name="employee_id" />
          <div>
            <label className="label" htmlFor="company_name">Company <span className="font-normal text-muted">(optional)</span></label>
            <input id="company_name" name="company_name" list="company-list" className="input" placeholder="Type or pick a company" data-optional="" />
            <datalist id="company-list">{clients.map((c) => <option key={c.id} value={c.name} />)}</datalist>
          </div>
          <TextAreaField label="Technical Knowledge & Major Projects Done" name="tech_knowledge" wide={false}
            required rows={2} maxLength={2000} placeholder="Enter key technical knowledge and major projects done" />
        </FormGrid>
      </FormGroup>
      <FormGroup title="Corporate referrals">
        <input type="hidden" name="hr_rows" value={rows.map((_, i) => i).join(",")} />
        <div className="overflow-x-auto">
          <table className="grid-edit min-w-[60rem]">
            <thead><tr><th>Role</th><th>Name</th><th>Mobile</th><th>Email</th><th>LinkedIn Profile <span className="font-normal text-muted">(optional)</span></th><th className="w-10" /></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td><input name={`hr.${i}.designation`} value={r.role} onChange={(e) => set(i, "role", e.target.value)} list="hr-role-list" aria-label={`Role ${i + 1}`} className="input" /></td>
                  <td><input name={`hr.${i}.name`} value={r.name} onChange={(e) => set(i, "name", e.target.value)} aria-label={`HR name ${i + 1}`} className="input" /></td>
                  <td><input name={`hr.${i}.phone`} value={r.phone} onChange={(e) => set(i, "phone", e.target.value)} aria-label={`HR mobile ${i + 1}`} className="input" /></td>
                  <td><input name={`hr.${i}.email`} type="email" value={r.email} onChange={(e) => set(i, "email", e.target.value)} aria-label={`HR email ${i + 1}`} className="input" /></td>
                  <td>
                    <div className="flex items-center gap-2">
                      <span aria-hidden className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] bg-[#0a66c2] text-[13px] font-bold leading-none text-white">in</span>
                      <input name={`hr.${i}.linkedin`} type="url" value={r.linkedin} onChange={(e) => set(i, "linkedin", e.target.value)} placeholder="Enter LinkedIn Profile URL (optional)" aria-label={`HR LinkedIn ${i + 1}`} className="input" data-optional="" />
                    </div>
                  </td>
                  <td className="text-center"><button type="button" onClick={() => setRows((x) => x.filter((_, n) => n !== i))} aria-label={`Remove HR ${i + 1}`} className="rounded-[4px] border border-[#cdd8e4] bg-white px-2 text-[13px] leading-6 text-red-700 hover:bg-red-50">−</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="hr-role-list">{["HR", "Senior Recruiter", "Junior Recruiter", "Manager", "Technical Manager"].map((o) => <option key={o} value={o} />)}</datalist>
        </div>
        <button type="button" onClick={() => setRows((x) => [...x, { role: "", name: "", phone: "", email: "", linkedin: "" }])} className="mt-2 rounded-[6px] border border-[#cdd8e4] bg-white px-2.5 py-1 text-[12px] text-[#23354b] hover:bg-[#eef5fc]">+ Add row</button>
      </FormGroup>
    </FormSection>
  );
}
