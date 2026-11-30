"use client";

import { useActionState, useMemo, useState, type ReactNode } from "react";
import { CheckField, FormGrid, FormSection, SelectField, TextField } from "@/components/form-sections";
import { FormTabs } from "@/components/form-tabs";
import { useRecordTabs } from "@/components/record-tabs";
import { MasterSelect } from "@/components/master-select";
import { addMonths } from "@/lib/format";
import type { Batch, Branch, Client, College, Course, Education, MasterCategory, Student, TpoContact } from "@/lib/types";
import { careerGapRows, employmentRows, EDU_ALIASES, EDU_ROWS, formatExperience, INDIAN_STATES, monthsBetween, totalExperienceMonths, type AcademicRefRow, type CareerGapRow, type EmploymentRow, type PrevTrainingRow } from "@/lib/types-profile";

type Result = { ok: boolean; message: string } | null;

// The profile form is where the ERP-wide form layout comes from; the pieces live in form-sections.
const Section = FormSection;
const Grid = FormGrid;
const F = ({ value, ...p }: { label: string; name: string; value?: string | number | null; type?: string; placeholder?: string; wide?: boolean; required?: boolean }) => (
  <TextField id={p.name} value={value} {...p} />
);
const S = ({ onChange, options, ...p }: { label: string; name: string; value?: string | null; options: (string | [string, string])[]; onChange?: (v: string) => void }) => (
  <SelectField id={p.name} blank options={options} onValue={onChange} {...p} />
);
const C = ({ onChange, ...p }: { label: string; name: string; checked?: boolean; onChange?: (v: boolean) => void }) => (
  <CheckField inline onValue={onChange} {...p} />
);


const HEAD = "";
const CELL = "input";

/** §1 Employment history. Duration is shown, never typed. */
function EmploymentGrid({ rows, onChange }: { rows: EmploymentRow[]; onChange: (r: EmploymentRow[]) => void }) {
  const set = (i: number, k: keyof EmploymentRow, v: string) =>
    onChange(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  return (
    <div className="mb-4 overflow-x-auto">
      <table className="grid-edit min-w-[46rem]">
        <thead>
          <tr>{["Company", "Designation", "Start", "End", "CTC", "Location", "Experience", ""].map((h) => <th key={h} className={HEAD}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line">
              <td className="p-1"><input name={`emp.${i}.company`} value={r.company ?? ""} onChange={(e) => set(i, "company", e.target.value)} placeholder="Company" aria-label={`Company ${i + 1}`} className={CELL} /></td>
              <td className="p-1"><input name={`emp.${i}.designation`} value={r.designation ?? ""} onChange={(e) => set(i, "designation", e.target.value)} placeholder="Designation" aria-label={`Designation ${i + 1}`} className={CELL} /></td>
              <td className="p-1"><input name={`emp.${i}.from`} type="month" value={r.from ?? ""} onChange={(e) => set(i, "from", e.target.value)} aria-label={`Start ${i + 1}`} className={CELL} /></td>
              <td className="p-1"><input name={`emp.${i}.to`} type="month" value={r.to ?? ""} onChange={(e) => set(i, "to", e.target.value)} aria-label={`End ${i + 1}`} className={CELL} /></td>
              <td className="p-1"><input name={`emp.${i}.ctc`} value={r.ctc ?? ""} onChange={(e) => set(i, "ctc", e.target.value)} placeholder="12 LPA" aria-label={`CTC ${i + 1}`} className={CELL} /></td>
              <td className="p-1"><input name={`emp.${i}.location`} value={r.location ?? ""} onChange={(e) => set(i, "location", e.target.value)} placeholder="City" aria-label={`Location ${i + 1}`} className={CELL} /></td>
              <td className="px-2 py-1 text-[12px] tabular-nums text-muted">{r.from ? formatExperience(monthsBetween(r.from, r.to)) : "—"}</td>
              <td className="px-1 py-1">
                <button type="button" onClick={() => onChange(rows.filter((_, n) => n !== i))} aria-label={`Remove row ${i + 1}`} className="text-xs text-red-700 hover:underline">− Remove</button>
              </td>
            </tr>
          ))}
          {!rows.length && <tr className="border-t border-line"><td colSpan={8} className="px-2 py-3 text-[13px] text-muted">No employment recorded. Add a row for each company.</td></tr>}
        </tbody>
      </table>
      {rows.length < 8 && (
        <button type="button" onClick={() => onChange([...rows, {}])} className="mt-2 text-xs font-medium text-navy underline">+ Add row</button>
      )}
    </div>
  );
}

/** §1 Career gaps. */
function GapGrid({ rows, onChange }: { rows: CareerGapRow[]; onChange: (r: CareerGapRow[]) => void }) {
  const set = (i: number, k: keyof CareerGapRow, v: string) =>
    onChange(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  return (
    <div className="overflow-x-auto">
      <table className="grid-edit min-w-[32rem]">
        <thead><tr>{["From", "To", "Reason", "Duration", ""].map((h) => <th key={h} className={HEAD}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line">
              <td className="p-1 w-36"><input name={`gap.${i}.from`} type="month" value={r.from ?? ""} onChange={(e) => set(i, "from", e.target.value)} aria-label={`Gap from ${i + 1}`} className={CELL} /></td>
              <td className="p-1 w-36"><input name={`gap.${i}.to`} type="month" value={r.to ?? ""} onChange={(e) => set(i, "to", e.target.value)} aria-label={`Gap to ${i + 1}`} className={CELL} /></td>
              <td className="p-1"><input name={`gap.${i}.reason`} value={r.reason ?? ""} onChange={(e) => set(i, "reason", e.target.value)} placeholder="Reason" aria-label={`Gap reason ${i + 1}`} className={CELL} /></td>
              <td className="px-2 py-1 text-[12px] tabular-nums text-muted">{r.from ? formatExperience(monthsBetween(r.from, r.to)) : "—"}</td>
              <td className="px-1 py-1"><button type="button" onClick={() => onChange(rows.filter((_, n) => n !== i))} aria-label={`Remove gap ${i + 1}`} className="text-xs text-red-700 hover:underline">− Remove</button></td>
            </tr>
          ))}
          {!rows.length && <tr className="border-t border-line"><td colSpan={5} className="px-2 py-3 text-[13px] text-muted">No career gaps.</td></tr>}
        </tbody>
      </table>
      {rows.length < 5 && <button type="button" onClick={() => onChange([...rows, {}])} className="mt-2 text-xs font-medium text-navy underline">+ Add row</button>}
    </div>
  );
}

/** Simple editable grid of text cells (academic references, previous training …), "+ Add row" and "−" per row. */
type Col<T> = { key: keyof T & string; label: string; type?: string; placeholder?: string; options?: string[]; w?: string };
function RowsGrid<T extends Record<string, string | undefined>>({ prefix, cols, rows, onChange, max, empty, addLabel = "+ Add row" }: {
  prefix: string; cols: Col<T>[]; rows: T[]; onChange: (r: T[]) => void; max: number; empty: string; addLabel?: string;
}) {
  const set = (i: number, k: keyof T, v: string) => onChange(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  return (
    <div className="overflow-x-auto">
      <input type="hidden" name={`${prefix}.present`} value="1" />
      <table className="grid-edit min-w-[52rem]">
        <thead><tr>{cols.map((c) => <th key={c.key}>{c.label}</th>)}<th className="w-10" /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map((c) => (
                <td key={c.key} className={c.w}>
                  {c.options ? (
                    <select name={`${prefix}.${i}.${c.key}`} value={r[c.key] ?? ""} onChange={(e) => set(i, c.key, e.target.value)} aria-label={`${c.label} ${i + 1}`} className="input">
                      <option value="">Select</option>
                      {c.options.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : (
                    <input name={`${prefix}.${i}.${c.key}`} type={c.type ?? "text"} value={r[c.key] ?? ""} onChange={(e) => set(i, c.key, e.target.value)} placeholder={c.placeholder} aria-label={`${c.label} ${i + 1}`} className="input" />
                  )}
                </td>
              ))}
              <td className="text-center"><button type="button" onClick={() => onChange(rows.filter((_, n) => n !== i))} aria-label={`Remove row ${i + 1}`} className="rounded-[4px] border border-[#cdd8e4] bg-white px-2 text-[13px] leading-6 text-red-700 hover:bg-red-50">−</button></td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={cols.length + 1} className="px-2 py-2 text-[12px] text-muted">{empty}</td></tr>}
        </tbody>
      </table>
      {rows.length < max && <button type="button" onClick={() => onChange([...rows, {} as T])} className="mt-2 rounded-[6px] border border-[#cdd8e4] bg-white px-2.5 py-1 text-[12px] text-[#23354b] hover:bg-[#eef5fc]">{addLabel}</button>}
    </div>
  );
}

const SUB = ({ children }: { children: ReactNode }) => <h3 className="mb-2 text-[14px] font-bold text-[#23354b]">{children}</h3>;

/** Tab ids shared with the student record page (students/[id]). */
export const PROFILE_TAB_LABEL: Record<string, string> = {
  personal: "Personal Information", education: "Education", professional: "Professional", admission: "Admission",
  training: "Training", placement: "Placement", access: "Access Management",
};

export function ProfileForm({
  mode,
  action,
  student: s,
  education,
  refs,
  options,
  canRemove = false,
  courses = [],
  batches = [],
  branches = [],
  colleges = [],
  clients = [],
  contacts = [],
  cancelHref,
  slots = {},
}: {
  mode: "staff" | "student";
  action: (prev: Result, form: FormData) => Promise<Result>;
  student: Student;
  education: Education[];
  refs: { zoom?: string | null; teamviewer?: string | null; biometric?: string | null };
  options: Record<MasterCategory, string[]>;
  canRemove?: boolean;
  courses?: Course[];
  batches?: Batch[];
  branches?: Branch[];
  colleges?: College[];
  clients?: Client[];
  contacts?: TpoContact[];
  cancelHref: string;
  /** Read-only content shown at the end of a tab's form part (e.g. the installment schedule on Admission). No forms. */
  slots?: Partial<Record<string, ReactNode>>;
}) {
  const staff = mode === "staff";
  const tabs = useRecordTabs();
  const [state, run, pending] = useActionState(action, null);
  const x = s.extra ?? {};
  const pr = s.professional ?? {};
  const [sameAddress, setSameAddress] = useState(x.current_same ?? true);
  const [category, setCategory] = useState(s.category ?? "normal");
  const [gender, setGender] = useState(s.gender ?? "");
  const [marital, setMarital] = useState(s.marital_status ?? "");
  const [working, setWorking] = useState(pr.working_status ?? "");
  const [courseId, setCourseId] = useState(s.course_id ?? "");
  const course = courses.find((c) => c.id === courseId);
  const [months, setMonths] = useState(String(x.validity_months ?? course?.validity_months ?? ""));
  const [comp, setComp] = useState(String(x.complementary_months ?? 0));
  const [joined, setJoined] = useState(s.admission_date);
  const [validUntil, setValidUntil] = useState(s.validity_end ?? "");
  const recompute = (m = months, c = comp, j = joined) => {
    if (Number(m) > 0 && j) setValidUntil(addMonths(j, Number(m) + Number(c || 0)));
  };
  const edu = (key: string) => education.find((e) => e.level === key || EDU_ALIASES[e.level] === key);
  const courseBatches = useMemo(() => batches.filter((b) => !courseId || b.course_id === courseId), [batches, courseId]);
  const [rows, setRows] = useState(Math.max(3, contacts.length));
  // Older records held a single employment entry and a single gap; both read as one-row grids.
  const [empRows, setEmpRows] = useState<EmploymentRow[]>(() => employmentRows(x, pr.company));
  const [gapRows, setGapRows] = useState<CareerGapRow[]>(() => careerGapRows(x));
  const [bgvRows, setBgvRows] = useState<AcademicRefRow[]>(() => x.academic_refs ?? []);
  const [ptrRows, setPtrRows] = useState<PrevTrainingRow[]>(() => x.prev_training ?? []);
  const states = INDIAN_STATES as readonly string[];
  const showSpouse = gender === "Female" && marital === "Married";

  // Family grid: the Emergency column picks which family member is the emergency contact; "Other contact" adds one.
  const [fam, setFam] = useState({
    father: { name: s.family?.father_name ?? "", phone: s.family?.father_phone ?? "" },
    mother: { name: s.family?.mother_name ?? "", phone: s.family?.mother_phone ?? "" },
    spouse: { name: s.spouse?.name ?? "", phone: s.spouse?.phone ?? "" },
  });
  const em = s.emergency ?? {};
  const initialPick = (() => {
    const rel = (em.relation ?? "").toLowerCase();
    if (rel === "father" && (!em.name || em.name === s.family?.father_name)) return "father";
    if (rel === "mother" && (!em.name || em.name === s.family?.mother_name)) return "mother";
    if ((rel === "spouse" || rel === "husband") && (!em.name || em.name === s.spouse?.name)) return "spouse";
    return em.name || em.phone ? "other" : "";
  })();
  const [pick, setPick] = useState(initialPick);
  const picked = pick === "father" || pick === "mother" || pick === "spouse" ? fam[pick] : null;
  const pickRel = { father: "Father", mother: "Mother", spouse: "Spouse" } as Record<string, string>;
  const [now] = useState(() => Date.now());
  const age = s.dob ? Math.floor((now - Date.parse(s.dob)) / (365.25 * 864e5)) : null;

  const famRow = (key: "father" | "mother" | "spouse", label: string) => {
    const nm = key === "spouse" ? "spouse.name" : `family.${key}_name`;
    const oc = key === "spouse" ? "spouse.occupation" : `family.${key}_occupation`;
    const ph = key === "spouse" ? "spouse.phone" : `family.${key}_phone`;
    const occ = key === "spouse" ? s.spouse?.occupation : key === "father" ? s.family?.father_occupation : s.family?.mother_occupation;
    return (
      <tr key={key}>
        <th scope="row" className="!bg-white">{label}</th>
        <td><input name={nm} defaultValue={fam[key].name} onChange={(e) => setFam((f) => ({ ...f, [key]: { ...f[key], name: e.target.value } }))} aria-label={`${label} name`} className="input" /></td>
        <td><input name={oc} defaultValue={occ ?? ""} aria-label={`${label} occupation`} className="input" /></td>
        <td><input name={ph} defaultValue={fam[key].phone} onChange={(e) => setFam((f) => ({ ...f, [key]: { ...f[key], phone: e.target.value } }))} aria-label={`${label} mobile`} className="input" /></td>
        <td><input name={`famemail.${key}`} type="email" defaultValue={x.family_email?.[key] ?? ""} aria-label={`${label} email`} className="input" /></td>
        <td className="text-center"><input type="radio" name="emergency_pick" checked={pick === key} onChange={() => setPick(key)} aria-label={`${label} is the emergency contact`} className="size-4" /></td>
      </tr>
    );
  };

  const panels: { id: string; content: ReactNode }[] = [
    { id: "personal", content: (
      <div className="space-y-4">
        <Section id="personal" title="Personal Information">
          <SUB>Basic information</SUB>
          <Grid cols={4}>
            <div>
              <F label="Mobile" name="phone" value={s.phone} />
              <div className="mt-1"><C label="On WhatsApp" name="extra.phone_whatsapp" checked={x.phone_whatsapp ?? true} /></div>
            </div>
            <div>
              <F label="Alternate mobile" name="alt_phone" value={s.alt_phone} />
              <div className="mt-1"><C label="On WhatsApp" name="extra.alt_whatsapp" checked={x.alt_whatsapp} /></div>
            </div>
            <F label="Full name *" name="full_name" value={s.full_name} required />
            <F label="Email" name="email" type="email" value={s.email} />
            <F label="Date of birth" name="dob" type="date" value={s.dob} />
            <S label="Gender" name="gender" value={s.gender} options={["Female", "Male", "Other"]} onChange={setGender} />
            <S label="Marital status" name="marital_status" value={s.marital_status} options={["Single", "Married", "Other"]} onChange={setMarital} />
            <S label="Blood group" name="blood_group" value={s.blood_group} options={["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]} />
            <F label="Native place" name="native_place" value={s.native_place} />
            <F label="Nationality" name="nationality" value={s.nationality ?? "Indian"} />
            <F label="Languages (comma separated)" name="languages" value={s.languages?.join(", ")} />
            <F label="Alternate email" name="alt_email" type="email" value={s.alt_email} />
            <F label="LinkedIn" name="linkedin" value={s.linkedin} />
          </Grid>
          <p className="mt-2 text-[12px] text-[#475569]">Age: {age !== null && age >= 0 ? `${age} years` : "—"}</p>
        </Section>

        <Section id="family" title="Family & emergency contact">
          <input type="hidden" name="famemail.present" value="1" />
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[48rem]">
              <thead><tr>{["Relationship", "Name", "Occupation", "Mobile", "Email", "Emergency"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {famRow("father", "Father")}
                {famRow("mother", "Mother")}
                {showSpouse && famRow("spouse", "Husband")}
              </tbody>
            </table>
          </div>
          {picked ? (
            <>
              <input type="hidden" name="emergency.name" value={picked.name} />
              <input type="hidden" name="emergency.phone" value={picked.phone} />
              <input type="hidden" name="emergency.relation" value={pickRel[pick]} />
            </>
          ) : pick === "other" ? (
            <div className="mt-3 rounded-[9px] border border-[#dce4ed] bg-[#f3f6fa] p-3">
              <SUB>Other emergency contact</SUB>
              <Grid cols={3}>
                <F label="Contact person" name="emergency.name" value={em.name} />
                <F label="Mobile number" name="emergency.phone" value={em.phone} />
                <S label="Relation" name="emergency.relation" value={em.relation} options={["Father", "Mother", "Spouse", "Brother", "Sister", "Guardian", "Friend", "Other"]} />
              </Grid>
            </div>
          ) : (
            <>
              <input type="hidden" name="emergency.name" value="" />
              <input type="hidden" name="emergency.phone" value="" />
              <input type="hidden" name="emergency.relation" value="" />
            </>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-[#475569]">
            Emergency contact: <b className="text-[#23354b]">{picked ? `${pickRel[pick]}${picked.name ? ` · ${picked.name}` : ""}` : pick === "other" ? "Other contact" : "Not selected"}</b>
            <button type="button" onClick={() => setPick(pick === "other" ? "" : "other")} className="rounded-[6px] border border-[#cdd8e4] bg-white px-2.5 py-1 text-[12px] text-[#23354b] hover:bg-[#eef5fc]">{pick === "other" ? "Remove other contact" : "Other contact"}</button>
          </div>
        </Section>

        <Section id="address" title="Address & identity">
          <div className="mb-2"><C label="Current address same as permanent" name="extra.current_same" checked={sameAddress} onChange={setSameAddress} /></div>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[48rem]">
              <thead><tr>{["Address type", "Address", "City", "District", "State", "PIN"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {([["address", "Permanent", s.address], ...(sameAddress ? [] : [["current", "Current", x.current_address]])] as [string, string, typeof s.address][]).map(([pre, label, a]) => (
                  <tr key={pre}>
                    <th scope="row" className="!bg-white">{label}</th>
                    <td className="min-w-56"><input name={`${pre}.line`} defaultValue={a?.line ?? ""} aria-label={`${label} address`} className="input" /></td>
                    <td><input name={`${pre}.city`} defaultValue={a?.city ?? ""} aria-label={`${label} city`} className="input" /></td>
                    <td><input name={`${pre}.district`} defaultValue={a?.district ?? ""} aria-label={`${label} district`} className="input" /></td>
                    <td className="min-w-36">
                      <select name={`${pre}.state`} defaultValue={a?.state ?? ""} aria-label={`${label} state`} className="input">
                        <option value="">—</option>
                        {states.map((st) => <option key={st} value={st}>{st}</option>)}
                      </select>
                    </td>
                    <td className="w-28"><input name={`${pre}.pincode`} defaultValue={a?.pincode ?? ""} aria-label={`${label} PIN`} className="input" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sameAddress && <p className="mt-1 text-[11px] text-muted">Current address is the same as the permanent address.</p>}
        </Section>
        {slots.personal}
      </div>
    ) },

    { id: "education", content: (
      <div className="space-y-4">
        <Section id="education" title="Complete education">
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[64rem]">
              <thead>
                <tr>{["Level", "Institute", "Board / University", "Start year", "Passing year", "Percentage / CGPA", "State", "Degree / Stream", "End year", ...(category === "college" ? ["Roll No."] : [])].map((h) => <th key={h}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {EDU_ROWS.map((r, i) => {
                  const e = edu(r.key);
                  const cell = (label: string, name: string, value?: string | number | null, type = "text", placeholder?: string, w = "") => (
                    <td className={w}><input name={name} type={type} defaultValue={value ?? ""} placeholder={placeholder} aria-label={`${r.label} ${label}`} className="input" /></td>
                  );
                  return (
                    <tr key={r.key}>
                      <th scope="row" className="!bg-white text-[12px] font-semibold">{r.label}</th>
                      {cell("institute", `edu.${i}.institution`, e?.institution, "text", "College / school", "min-w-40")}
                      <td className="min-w-48"><MasterSelect name={`edu.${i}.board`} category={r.list} options={options[r.list]} defaultValue={e?.board} editable={staff} canRemove={canRemove} placeholder={r.list === "board" ? "Board…" : "University…"} /></td>
                      {cell("start year", `edu.${i}.start`, e?.start_year, "number", "2018", "w-20")}
                      {cell("year of passing", `edu.${i}.year`, e?.year_of_passing, "number", undefined, "w-20")}
                      {cell("% / CGPA", `edu.${i}.score`, e?.score, "text", "86% / 8.4", "w-24")}
                      <td className="min-w-32">
                        <select name={`edu.${i}.state`} defaultValue={e?.state ?? e?.location ?? ""} aria-label={`${r.label} state`} className="input">
                          <option value="">—</option>
                          {states.map((st) => <option key={st} value={st}>{st}</option>)}
                        </select>
                      </td>
                      <td className="min-w-44"><MasterSelect name={`edu.${i}.stream`} category="stream" options={options.stream} defaultValue={e?.stream} editable={staff} canRemove={canRemove} placeholder="Stream…" /></td>
                      {cell("end year", `edu.${i}.end`, e?.end_year, "number", "2020", "w-20")}
                      {/* One Roll No. for college students, on the graduation (current college) row. */}
                      {category === "college" && (r.key === "B.Tech / B.E" ? cell("Roll No.", "ci.roll_no", x.college_info?.roll_no, "text", undefined, "w-32") : <td />)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>

        <Section id="bgv" title="Academic References – Background Verification (BGV)" note="Official email optional.">
          <RowsGrid<AcademicRefRow>
            prefix="bgv"
            max={6}
            rows={bgvRows}
            onChange={setBgvRows}
            empty="No references yet. Add the faculty who can confirm your studies."
            addLabel="+ Add reference"
            cols={[
              { key: "level", label: "Level", options: ["10th", "12th / PUC", "Diploma", "UG", "PG", "PhD"], w: "w-32" },
              { key: "faculty", label: "Faculty name" },
              { key: "designation", label: "Designation / Relationship" },
              { key: "college", label: "College name" },
              { key: "department", label: "Department" },
              { key: "phone", label: "Mobile number", type: "tel" },
              { key: "email", label: "Official email ID", type: "email" },
            ]}
          />
        </Section>

        {category === "college" && (
          <Section id="college-info" title="College details">
            <Grid cols={4}>
              <F label="Department" name="ci.department" value={x.college_info?.department} />
              <F label="HOD name" name="ci.hod" value={x.college_info?.hod} />
              <F label="TPO name" name="ci.tpo" value={x.college_info?.tpo} />
              <F label="Faculty coordinator" name="ci.faculty" value={x.college_info?.faculty} />
            </Grid>
          </Section>
        )}
        {staff && category === "college" && (
          <Section id="college" title="College details — key contacts" note="Saved to the college in College Management">
            {!s.college_id && <p className="mb-2 text-xs text-amber-700">Pick the college under Admission and save first; then add its contacts here.</p>}
            <div className="overflow-x-auto">
              <table className="grid-edit min-w-[44rem]">
                <thead><tr>{["Position", "Name", "Mobile", "Email", ""].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {Array.from({ length: rows }, (_, i) => {
                    const c = contacts[i];
                    return (
                      <tr key={i}>
                        <td className="min-w-44">
                          {c && <input type="hidden" name={`contact.${i}.id`} value={c.id} />}
                          <MasterSelect name={`contact.${i}.position`} category="contact_position" options={options.contact_position} defaultValue={c?.designation ?? ["TPO", "HOD", "Principal"][i]} canRemove={canRemove} />
                        </td>
                        <td><input id={`contact.${i}.name`} name={`contact.${i}.name`} defaultValue={c?.name ?? ""} placeholder="Name" aria-label={`Contact ${i + 1} name`} className="input" /></td>
                        <td><input id={`contact.${i}.phone`} name={`contact.${i}.phone`} defaultValue={c?.phone ?? ""} placeholder="Mobile" aria-label={`Contact ${i + 1} mobile`} className="input" /></td>
                        <td><input id={`contact.${i}.email`} name={`contact.${i}.email`} type="email" defaultValue={c?.email ?? ""} placeholder="Email" aria-label={`Contact ${i + 1} email`} className="input" /></td>
                        <td className="w-24 text-center">{c ? <label className="inline-flex items-center gap-1 text-xs text-red-700"><input type="checkbox" name={`contact.${i}.remove`} /> Remove</label> : null}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {rows < 5 && <button type="button" onClick={() => setRows((r) => r + 1)} className="mt-2 rounded-[6px] border border-[#cdd8e4] bg-white px-2.5 py-1 text-[12px] text-[#23354b] hover:bg-[#eef5fc]">+ Add another contact</button>}
          </Section>
        )}
        {slots.education}
      </div>
    ) },

    { id: "professional", content: (
      <div className="space-y-4">
        <Section id="professional" title="Professional" note="Experience is calculated from the employment dates">
          <Grid cols={4}>
            <S label="Employment status" name="pro.working_status" value={pr.working_status} options={["Fresher", "Working", "Not working"]} onChange={setWorking} />
          </Grid>
          <div hidden={working === "Fresher"} className="mt-4">
            <SUB>Employment history (before joining MasterVLSI)</SUB>
            <input type="hidden" name="emp.present" value="1" />
            <EmploymentGrid rows={empRows} onChange={setEmpRows} />
            <Grid cols={4}>
              <div>
                <label className="label">Total experience</label>
                <div className="input bg-slate-50 tabular-nums">{formatExperience(totalExperienceMonths(empRows))}</div>
              </div>
              <F label="Relevant experience" name="pro.relevant_exp" value={pr.relevant_exp} placeholder="in the target domain" />
              <F label="Current CTC" name="pro.current_ctc" value={pr.current_ctc} />
              <F label="Notice period" name="pro.notice_period" value={pr.notice_period} />
            </Grid>
          </div>
          <div className="mt-4">
            <SUB>Job preferences</SUB>
            <Grid cols={4}>
              <F label="Expected CTC" name="pro.expected_ctc" value={pr.expected_ctc} />
              <F label="Preferred location" name="pro.preferred_location" value={pr.preferred_location} />
              <S label="Interview mode" name="pro.interview_mode" value={pr.interview_mode} options={["Online", "Offline", "Both"]} />
              <CheckField label="Willing to relocate" name="pro.relocate" checked={pr.relocate} />
            </Grid>
          </div>
          <div className="mt-4">
            <SUB>Career gaps</SUB>
            <GapGrid rows={gapRows} onChange={setGapRows} />
            <div className="mt-3">
              <label className="label" htmlFor="career_objective">Career objective</label>
              <textarea id="career_objective" name="career_objective" rows={2} defaultValue={x.career_objective ?? ""} placeholder="e.g. Become a Design Verification engineer at a product semiconductor company" className="input" />
            </div>
          </div>
        </Section>
        {slots.professional}
      </div>
    ) },

    ...(staff ? [{ id: "admission", content: (
      <div className="space-y-4">
        <Section id="master" title="Admission & course details" note="+ adds to a list · Course & batch lists are managed in Course & Batch Management">
          <Grid cols={4}>
            <S label="Lead source" name="lead_source" value={s.lead_source} options={["Website", "Google", "Instagram", "LinkedIn", "WhatsApp", "Referral", "Walk-in", "College"]} />
            <F label="Referred by" name="referred_by" value={s.referred_by} />
            <S label="Branch / domain" name="branch_id" value={s.branch_id} options={branches.map((b) => [b.id, `${b.name}${b.domain ? ` · ${b.domain}` : ""}`])} />
            <S label="Student category" name="category" value={category} options={[["normal", "Normal"], ["college", "College"], ["corporate", "Corporate"]]} onChange={(v) => setCategory(v as typeof category)} />
            {category === "college" && <S label="College" name="college_id" value={s.college_id} options={colleges.map((c) => [c.id, `${c.name}${c.city ? ` — ${c.city}` : ""}`])} />}
            {category === "corporate" && <S label="Company (sponsor)" name="client_id" value={s.client_id} options={clients.map((c) => [c.id, c.name])} />}
            {category === "corporate" && <MasterSelect name="extra.company_designation" category="designation" label="Employee designation" options={options.designation} defaultValue={x.company_designation} canRemove={canRemove} />}
            <div>
              <label className="label" htmlFor="course_id">Course</label>
              <select id="course_id" name="course_id" value={courseId} onChange={(e) => { setCourseId(e.target.value); const m = String(courses.find((c) => c.id === e.target.value)?.validity_months ?? ""); setMonths(m); recompute(m); }} className="input">
                <option value="">—</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <S label="Batch" name="batch_id" value={s.batch_id} options={courseBatches.map((b) => [b.id, b.name])} />
            <S label="Training mode" name="training_mode" value={s.training_mode} options={[["online", "Online"], ["offline", "Offline"], ["hybrid", "Hybrid"]]} />
            <div>
              <label className="label" htmlFor="admission_date">Joining date</label>
              <input id="admission_date" name="admission_date" type="date" value={joined} onChange={(e) => { setJoined(e.target.value); recompute(months, comp, e.target.value); }} className="input" />
            </div>
            <MasterSelect name="validity_months" category="validity_months" label="Validity months" options={options.validity_months} defaultValue={months} canRemove={canRemove} onChange={(v) => { setMonths(v); recompute(v); }} />
            <S label="Complementary duration" name="extra.complementary_months" value={String(x.complementary_months ?? 0)} options={[["0", "None"], ["1", "1 month"], ["2", "2 months"], ["3", "3 months"], ["6", "6 months"]]} onChange={(v) => { setComp(v); recompute(months, v); }} />
            <S label="Validity type" name="extra.validity_type" value={x.validity_type ?? "fixed"} options={[["fixed", "Fixed (months)"], ["extendable", "Extendable"]]} />
            <div>
              <label className="label" htmlFor="validity_end">Training expiry</label>
              <input id="validity_end" name="validity_end" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="input" />
            </div>
            <div><span className="label">Course duration</span><div className="input bg-slate-50">{course ? `${course.duration_months} months` : "—"}</div></div>
            <div><span className="label">Total validity</span><div className="input bg-slate-50">{Number(months) ? `${Number(months) + Number(comp || 0)} months` : "—"}</div></div>
            <F label="Number of installments / payment plan" name="payment_plan" value={s.payment_plan} />
            <F label="Remarks" name="extra.admission_remarks" value={x.admission_remarks} wide />
          </Grid>
          <p className="mt-2 text-[11px] text-muted">Training expiry = joining date + validity + complementary months (you can still change it by hand).</p>
        </Section>
        {category === "corporate" && (
          <Section id="corporate" title="Corporate details">
            <Grid cols={4}>
              <F label="Employee ID" name="co.employee_id" value={x.corporate?.employee_id} />
              <F label="Department" name="co.department" value={x.corporate?.department} />
              <F label="HR name" name="co.hr_name" value={x.corporate?.hr_name} />
              <F label="HR contact" name="co.hr_contact" value={x.corporate?.hr_contact} />
              <F label="Reporting manager" name="co.manager_name" value={x.corporate?.manager_name} />
              <F label="Manager contact" name="co.manager_contact" value={x.corporate?.manager_contact} />
              <F label="Corporate billing (office only)" name="co.billing" value={x.corporate?.billing} wide />
            </Grid>
          </Section>
        )}
        {slots.admission}
      </div>
    ) }] : []),

    { id: "training", content: (
      <div className="space-y-4">
        <Section id="prev-training" title="Previous training">
          <RowsGrid<PrevTrainingRow>
            prefix="ptr"
            max={6}
            rows={ptrRows}
            onChange={setPtrRows}
            empty="No previous training. Add a row for each institute trained at before MasterVLSI."
            cols={[
              { key: "institute", label: "Institute" },
              { key: "course", label: "Course" },
              { key: "faculty", label: "Faculty" },
              { key: "location", label: "Location" },
              { key: "from", label: "Start date", type: "date", w: "w-36" },
              { key: "to", label: "End date", type: "date", w: "w-36" },
              { key: "fee", label: "Fee paid", w: "w-28" },
              { key: "mode", label: "Mode", options: ["Online", "Offline", "Hybrid"], w: "w-28" },
              { key: "reason", label: "Reason for leaving" },
            ]}
          />
        </Section>
        {slots.training}
      </div>
    ) },

    ...(staff ? [{ id: "placement", content: (
      <div className="space-y-4">
        <Section id="placement-after" title="Placement after MasterVLSI">
          <Grid cols={4}>
            <S label="Working status" name="after.status" value={x.placement?.status} options={["Training", "Placed", "Working", "Looking"]} />
            <F label="Company" name="after.company" value={x.placement?.company} />
            <MasterSelect name="after.designation" category="designation" label="Designation" options={options.designation} defaultValue={x.placement?.designation} canRemove={canRemove} />
            <F label="Package (CTC)" name="after.package" value={x.placement?.package} placeholder="12 LPA" />
            <F label="Date of joining" name="after.doj" type="date" value={x.placement?.doj} />
            <F label="HR POC name" name="after.hr_name" value={x.placement?.hr_name} />
            <F label="HR POC email" name="after.hr_email" type="email" value={x.placement?.hr_email} />
            <F label="Job location" name="after.location" value={x.placement?.location} />
          </Grid>
          <div className="mt-3 flex flex-wrap gap-4">
            <C label="Placement consent" name="placement_consent" checked={s.placement_consent} />
            <C label="Placement eligible" name="placement_eligible" checked={s.placement_eligible} />
          </div>
        </Section>
        {slots.placement}
      </div>
    ) }, { id: "access", content: (
      <div className="space-y-4">
        <Section id="access-ids" title="Access & tools (attendance matching)">
          <Grid cols={4}>
            <F label="Zoom email ID" name="ref.zoom" type="email" value={refs.zoom || s.email} />
            <F label="Biometric ID no." name="ref.biometric" value={refs.biometric || s.enrollment_no} />
            <F label="TeamViewer ID" name="ref.teamviewer" value={refs.teamviewer} placeholder="optional" />
            <F label="Admin contact no." name="extra.admin_contact" value={x.admin_contact} />
          </Grid>
        </Section>
        {slots.access}
      </div>
    ) }] : []),
  ];

  const saveBar = (
    <div className="form-actions sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-[9px] border border-[#dce4ed] bg-white/95 p-3 backdrop-blur">
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save profile"}</button>
      <a href={cancelHref} className="btn-ghost">Cancel</a>
      {state && !state.ok && <span role="alert" className="text-sm text-red-600">{state.message}</span>}
      {state?.ok && <span role="status" className="text-sm text-emerald-700">{state.message}</span>}
    </div>
  );

  // On the student record page the header's tab strip picks the part shown; elsewhere (student portal) the form has its own tabs.
  if (tabs) {
    const ids = panels.map((p) => p.id);
    const onInvalid = (e: React.FormEvent<HTMLFormElement>) => {
      const panel = (e.target as HTMLElement).closest<HTMLElement>("[data-record-tab]");
      if (panel?.dataset.recordTab && panel.hidden) tabs.setActive(panel.dataset.recordTab);
    };
    return (
      <form action={run} onInvalidCapture={onInvalid} hidden={!ids.includes(tabs.active)} className="mb-4 space-y-4">
        {panels.map((p) => <div key={p.id} data-record-tab={p.id} hidden={tabs.active !== p.id}>{p.content}</div>)}
        {saveBar}
      </form>
    );
  }
  return (
    <form action={run} className="space-y-5">
      <FormTabs tabs={panels.map((p) => ({ id: `${p.id}-tab`, label: PROFILE_TAB_LABEL[p.id], content: p.content }))} />
      {saveBar}
    </form>
  );
}
