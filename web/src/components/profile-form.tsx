"use client";

import { useActionState, useMemo, useState, type ReactNode } from "react";
import { FormGrid, FormSection, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { FormTabs } from "@/components/form-tabs";
import { useRecordTabs } from "@/components/record-tabs";
import { MasterSelect } from "@/components/master-select";
import { QuickSelect } from "@/components/quick-select";
import { addMonths } from "@/lib/format";
import type { Address, Batch, Branch, Client, College, Course, Education, MasterCategory, Student, TpoContact } from "@/lib/types";
import {
  careerGapRows, employmentRows, EDU_ALIASES, EDU_ROWS, INDIAN_STATES, SECONDARY_LEVELS,
  type AcademicRefRow, type CareerGapRow, type EmploymentRow, type PrevTrainingRow,
} from "@/lib/types-profile";

type Result = { ok: boolean; message: string } | null;

// The student form follows the reference ERP 360 student module field for field: same sections, columns and order.
const Section = FormSection;
const Grid = FormGrid;
const F = ({ value, ...p }: { label: string; name: string; value?: string | number | null; type?: string; placeholder?: string; wide?: boolean; required?: boolean }) => (
  <TextField id={p.name} value={value} {...p} />
);
const S = ({ onChange, options, blank = "Select", ...p }: { label: string; name: string; value?: string | null; options: (string | [string, string])[]; onChange?: (v: string) => void; blank?: string | false }) => (
  <SelectField id={p.name} blank={blank} options={options} onValue={onChange} {...p} />
);
/** Keeps a saved value the visible form no longer shows, so saving never clears it. */
const Keep = ({ name, value }: { name: string; value?: string | number | null }) => (value === null || value === undefined || value === "" ? null : <input type="hidden" name={name} value={String(value)} />);
/** A value saved before that is not in today's list stays selectable. */
const withCurrent = (list: readonly string[], v?: string | null) => (v && !list.includes(v) ? [...list, v] : [...list]);

const OCCUPATIONS = ["Employed", "Business", "Farmer", "Homemaker", "Retired", "Other"];
const BRANCHES = ["ECE", "EEE", "CSE", "Mechanical", "Civil"];
const DESIGNATIONS = ["Professor", "HOD", "Assistant Professor", "Associate Professor", "Project Guide", "Lecturer"];
const BTN = "rounded-[6px] border border-[#cdd8e4] bg-white px-2.5 py-1 text-[12px] text-[#23354b] hover:bg-[#eef5fc]";
const MINUS = "rounded-[4px] border border-[#cdd8e4] bg-white px-2 text-[13px] leading-6 text-red-700 hover:bg-red-50";

/** Editable Excel-style grid: one input per cell, "−" per row and "+ Add row" below. `list` gives typing suggestions. */
type Col<T> = { key: keyof T & string; label: string; type?: string; placeholder?: string; options?: string[]; list?: string[]; w?: string };
function RowsGrid<T extends Record<string, string | undefined>>({ prefix, cols, rows, onChange, max, empty, addLabel = "+ Add row", note, present = true, minWidth = "min-w-[52rem]" }: {
  prefix: string; cols: Col<T>[]; rows: T[]; onChange: (r: T[]) => void; max: number; empty?: string; addLabel?: string; note?: ReactNode; present?: boolean; minWidth?: string;
}) {
  const set = (i: number, k: keyof T, v: string) => onChange(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  return (
    <div className="overflow-x-auto">
      {present && <input type="hidden" name={`${prefix}.present`} value="1" />}
      <table className={`grid-edit ${minWidth}`}>
        <thead><tr>{cols.map((c) => <th key={c.key}>{c.label}</th>)}<th className="w-10" /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map((c) => (
                <td key={c.key} className={c.w}>
                  {c.options ? (
                    <select name={`${prefix}.${i}.${c.key}`} value={r[c.key] ?? ""} onChange={(e) => set(i, c.key, e.target.value)} aria-label={`${c.label} ${i + 1}`} className="input">
                      <option value="">Select</option>
                      {withCurrent(c.options, r[c.key]).map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : (
                    <>
                      <input name={`${prefix}.${i}.${c.key}`} type={c.type ?? "text"} value={r[c.key] ?? ""} onChange={(e) => set(i, c.key, e.target.value)} placeholder={c.placeholder} list={c.list ? `${prefix}-${c.key}-list` : undefined} aria-label={`${c.label} ${i + 1}`} className="input" />
                    </>
                  )}
                </td>
              ))}
              <td className="text-center"><button type="button" onClick={() => onChange(rows.filter((_, n) => n !== i))} aria-label={`Remove row ${i + 1}`} className={MINUS}>−</button></td>
            </tr>
          ))}
          {!rows.length && empty && <tr><td colSpan={cols.length + 1} className="px-2 py-2 text-[12px] text-muted">{empty}</td></tr>}
        </tbody>
      </table>
      {cols.filter((c) => c.list).map((c) => <datalist key={c.key} id={`${prefix}-${c.key}-list`}>{c.list!.map((o) => <option key={o} value={o} />)}</datalist>)}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {rows.length < max && <button type="button" onClick={() => onChange([...rows, {} as T])} className={BTN}>{addLabel}</button>}
        {note && <small className="text-[11px] text-muted">{note}</small>}
      </div>
    </div>
  );
}

const SUB = ({ children }: { children: ReactNode }) => <h3 className="mb-2 text-[14px] font-bold text-[#23354b]">{children}</h3>;

/** Tab ids shared with the student record page (students/[id]). */
export const PROFILE_TAB_LABEL: Record<string, string> = {
  personal: "Personal Information", education: "Education", professional: "Professional", admission: "Admission",
  training: "Training", placement: "Placement", access: "Access Management",
};

type EduKey = (typeof EDU_ROWS)[number]["key"];
const OPTIONAL_ROWS: EduKey[] = ["12th / Diploma", "B.Tech / B.E", "M.Tech / PG", "PhD"];
const ADD_LABEL: Record<string, string> = { "12th / Diploma": "12th / PUC / Diploma", "B.Tech / B.E": "UG", "M.Tech / PG": "PG", PhD: "PhD" };
/** Degree / stream suggestions per row (10th, 12th / PUC / Diploma, UG, PG, PhD), as in ERP 360. */
const STREAMS = [[], ["Science", "Commerce", "Arts", "Diploma"], ["B.E.", "B.Tech", "B.Sc", "BCA", "B.Com", "BA"], ["M.E.", "M.Tech", "M.Sc", "MCA", "MBA", "MA"], ["PhD"]];
const LEVEL_OF: Record<string, string> = { "B.Tech / B.E": "UG", "M.Tech / PG": "PG", PhD: "PhD" };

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
  staffOptions = [],
  leadId,
  leadOptions = [],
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
  /** Staff who can be "Admission handled by", as [id, name]. */
  staffOptions?: [string, string][];
  /** The lead this student was converted from, if any. */
  leadId?: string | null;
  /** Leads that can be linked, as [id, "Lead no · name"]. */
  leadOptions?: [string, string][];
  cancelHref?: string;
  /** Read-only content shown at the end of a tab's form part (e.g. the installment schedule on Admission). No forms. */
  slots?: Partial<Record<string, ReactNode>>;
}) {
  void cancelHref;
  const staff = mode === "staff";
  const tabs = useRecordTabs();
  const [state, run, pending] = useActionState(action, null);
  const x = s.extra ?? {};
  const pr = s.professional ?? {};
  const [sameAddress, setSameAddress] = useState(x.current_same ?? true);
  const [category, setCategory] = useState(s.category ?? "normal");
  const [gender, setGender] = useState(s.gender ?? "");
  const [marital, setMarital] = useState(s.marital_status ?? "");
  const [working, setWorking] = useState(pr.working_status || "Fresher");
  const [courseId, setCourseId] = useState(s.course_id ?? "");
  const course = courses.find((c) => c.id === courseId);
  const [months, setMonths] = useState(String(x.validity_months ?? course?.duration_months ?? ""));
  const comp = String(x.complementary_months ?? 0);
  const [joined, setJoined] = useState(s.admission_date);
  const [validUntil, setValidUntil] = useState(s.validity_end ?? "");
  const recompute = (m = months, j = joined) => {
    if (Number(m) > 0 && j) setValidUntil(addMonths(j, Number(m) + Number(comp || 0)));
  };
  const edu = (key: string) => education.find((e) => e.level === key || EDU_ALIASES[e.level] === key);
  const courseBatches = useMemo(() => batches.filter((b) => !courseId || b.course_id === courseId), [batches, courseId]);
  const [rows, setRows] = useState(Math.max(3, contacts.length));
  const [empRows, setEmpRows] = useState<EmploymentRow[]>(() => { const r = employmentRows(x, pr.company); return r.length ? r : [{}]; });
  const [gapRows, setGapRows] = useState<CareerGapRow[]>(() => careerGapRows(x));
  const [ptrRows, setPtrRows] = useState<PrevTrainingRow[]>(() => x.prev_training ?? []);
  const states = INDIAN_STATES as readonly string[];
  const showSpouse = gender === "Female" && marital === "Married";

  // Education rows: 10th always; 12th / PUC / Diploma and UG by default; PG and PhD once added (or when saved before).
  const hasData = (k: string) => { const e = edu(k); return Boolean(e && (e.institution || e.board || e.year_of_passing || e.score || e.stream)); };
  const [shown, setShown] = useState<EduKey[]>(() => EDU_ROWS.map((r) => r.key).filter((k) => k === "10th" || k === "12th / Diploma" || k === "B.Tech / B.E" || hasData(k)));
  const [eduInst, setEduInst] = useState<Record<string, string>>(() => Object.fromEntries(EDU_ROWS.map((r) => [r.key, edu(r.key)?.institution ?? ""])));
  const [eduBranch, setEduBranch] = useState<Record<string, string>>(() => ({ ...(x.edu_branch ?? {}) }));
  const removeEdu = (k: EduKey) => {
    if (hasData(k) && !window.confirm("Remove this qualification?")) return;
    setShown((v) => v.filter((z) => z !== k));
  };
  const rollKey: EduKey = shown.includes("M.Tech / PG") ? "M.Tech / PG" : "B.Tech / B.E";
  const [hrRows, setHrRows] = useState<{ role?: string; name?: string; phone?: string; email?: string; linkedin?: string }[]>(() => x.corporate_hr?.length ? x.corporate_hr : [{}]);
  const refLevels = shown.filter((k) => LEVEL_OF[k]).map((k) => ({ level: LEVEL_OF[k], key: k }));
  const [bgvRows, setBgvRows] = useState<AcademicRefRow[]>(() =>
    x.academic_refs?.length ? x.academic_refs : [{ level: "UG", college: edu("B.Tech / B.E")?.institution ?? "", department: x.edu_branch?.["B.Tech / B.E"] ?? "" }, { level: "UG", college: edu("B.Tech / B.E")?.institution ?? "", department: x.edu_branch?.["B.Tech / B.E"] ?? "" }],
  );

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
  const pickRel = { father: "Father", mother: "Mother", spouse: "Husband" } as Record<string, string>;
  const otherRel = em.relation && !["father", "mother", "spouse", "husband"].includes(em.relation.toLowerCase()) ? em.relation : "Other";
  const [now] = useState(() => Date.now());
  const age = s.dob ? Math.floor((now - Date.parse(s.dob)) / (365.25 * 864e5)) : null;

  // Permanent address is mirrored into the Current row while "same as permanent" is ticked.
  const [perm, setPerm] = useState<Address>({ country: "India", ...(s.address ?? {}) });

  const famRow = (key: "father" | "mother" | "spouse", label: string) => {
    const nm = key === "spouse" ? "spouse.name" : `family.${key}_name`;
    const oc = key === "spouse" ? "spouse.occupation" : `family.${key}_occupation`;
    const ph = key === "spouse" ? "spouse.phone" : `family.${key}_phone`;
    const occ = key === "spouse" ? s.spouse?.occupation : key === "father" ? s.family?.father_occupation : s.family?.mother_occupation;
    return (
      <tr key={key}>
        <th scope="row" className="!bg-white">{label}</th>
        <td><input name={nm} defaultValue={fam[key].name} onChange={(e) => setFam((f) => ({ ...f, [key]: { ...f[key], name: e.target.value } }))} aria-label={`${label} name`} className="input" /></td>
        <td><input name={oc} defaultValue={occ ?? ""} list="occupation-list" aria-label={`${label} occupation`} className="input" /></td>
        <td><input name={ph} defaultValue={fam[key].phone} onChange={(e) => setFam((f) => ({ ...f, [key]: { ...f[key], phone: e.target.value } }))} aria-label={`${label} mobile`} className="input" /></td>
        <td><input name={`famemail.${key}`} type="email" defaultValue={x.family_email?.[key] ?? ""} aria-label={`${label} email`} className="input" /></td>
        <td className="text-center"><input type="radio" name="emergency_pick" checked={pick === key} onChange={() => setPick(key)} aria-label={`${label} emergency contact`} className="size-4" /></td>
      </tr>
    );
  };

  const addrRow = (pre: "address" | "current", label: string, a: Address | undefined, mirror: boolean) => {
    const v = (k: keyof Address) => (mirror ? perm[k] ?? "" : undefined);
    const input = (k: keyof Address, aria: string, cls = "") => mirror
      ? <td className={cls}><input value={v(k)} readOnly tabIndex={-1} aria-label={`${label} ${aria}`} className="input" /></td>
      : <td className={cls}><input name={`${pre}.${k}`} defaultValue={a?.[k] ?? (k === "country" ? "India" : "")} onChange={pre === "address" ? (e) => setPerm((p) => ({ ...p, [k]: e.target.value })) : undefined} aria-label={`${label} ${aria}`} className="input" /></td>;
    return (
      <tr key={pre}>
        <th scope="row" className="!bg-white">{label}</th>
        {input("line", "address", "min-w-56")}
        {input("city", "city")}
        {input("district", "district")}
        {input("country", "country", "w-28")}
        <td className="min-w-36">
          {mirror ? <input value={perm.state ?? ""} readOnly tabIndex={-1} aria-label={`${label} state`} className="input" /> : (
            <select name={`${pre}.state`} defaultValue={a?.state ?? ""} onChange={pre === "address" ? (e) => setPerm((p) => ({ ...p, state: e.target.value })) : undefined} aria-label={`${label} state`} className="input">
              <option value="">—</option>
              {withCurrent(states, a?.state).map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
          )}
        </td>
        {input("pincode", "PIN", "w-28")}
      </tr>
    );
  };

  const panels: { id: string; content: ReactNode }[] = [
    { id: "personal", content: (
      <div className="space-y-4">
        <Section id="personal" title="Personal Information">
          <SUB>Basic information</SUB>
          <Grid cols={4}>
            <F label="Mobile" name="phone" value={s.phone} />
            <F label="Alternate mobile" name="alt_phone" value={s.alt_phone} />
            <F label="Full name *" name="full_name" value={s.full_name} required />
            <F label="Email" name="email" type="email" value={s.email} />
            <F label="Date of birth" name="dob" type="date" value={s.dob} />
            <S label="Gender" name="gender" value={s.gender} options={withCurrent(["Female", "Male", "Other"], s.gender)} onChange={setGender} />
            <S label="Marital status" name="marital_status" value={s.marital_status} options={withCurrent(["Married", "Single"], s.marital_status)} onChange={setMarital} />
            <S label="Blood group" name="blood_group" value={s.blood_group} options={withCurrent(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"], s.blood_group)} />
            <F label="Native place" name="native_place" value={s.native_place} />
            <F label="District" name="extra.native_district" value={x.native_district} />
            <S label="State" name="extra.native_state" value={x.native_state} options={withCurrent(states, x.native_state)} />
          </Grid>
          <p className="mt-2 text-[12px] text-[#475569]">Age: {age !== null && age >= 0 ? `${age} years` : "—"}</p>
          {/* Saved details the ERP 360 form does not show; kept as they are. */}
          <Keep name="nationality" value={s.nationality} />
          <Keep name="languages" value={s.languages?.join(", ")} />
          <Keep name="alt_email" value={s.alt_email} />
          <Keep name="linkedin" value={s.linkedin} />
          {(x.phone_whatsapp ?? true) && <input type="hidden" name="extra.phone_whatsapp" value="on" />}
          {x.alt_whatsapp && <input type="hidden" name="extra.alt_whatsapp" value="on" />}
        </Section>

        <Section id="family" title="Family & emergency contact">
          <input type="hidden" name="famemail.present" value="1" />
          <datalist id="occupation-list">{OCCUPATIONS.map((o) => <option key={o} value={o} />)}</datalist>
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
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-[#475569]">
            Emergency contact: <b className="text-[#23354b]">{picked ? pickRel[pick] : pick === "other" ? "Other" : "Not selected"}</b>
            <button type="button" onClick={() => setPick("other")} className={BTN}>Other contact</button>
          </div>
          {picked ? (
            <>
              <input type="hidden" name="emergency.name" value={picked.name} />
              <input type="hidden" name="emergency.phone" value={picked.phone} />
              <input type="hidden" name="emergency.relation" value={pickRel[pick] === "Husband" ? "Spouse" : pickRel[pick]} />
            </>
          ) : pick === "other" ? (
            <div className="mt-3">
              <Grid cols={4}>
                <F label="Emergency name" name="emergency.name" value={em.name} />
                <F label="Emergency mobile" name="emergency.phone" value={em.phone} />
              </Grid>
              <input type="hidden" name="emergency.relation" value={otherRel} />
            </div>
          ) : (
            <>
              <input type="hidden" name="emergency.name" value="" />
              <input type="hidden" name="emergency.phone" value="" />
              <input type="hidden" name="emergency.relation" value="" />
            </>
          )}
        </Section>

        <Section id="address" title="Address & identity">
          <label className="mb-2 flex items-center gap-2 text-[13px] text-[#23354b]">
            <input type="checkbox" name="extra.current_same" checked={sameAddress} onChange={(e) => setSameAddress(e.target.checked)} className="size-4" /> Current address same as permanent
          </label>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[52rem]">
              <thead><tr>{["Address type", "Address", "City", "District", "Country", "State", "PIN"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {addrRow("address", "Permanent", s.address, false)}
                {addrRow("current", "Current", x.current_address, sameAddress)}
              </tbody>
            </table>
          </div>
        </Section>
        {slots.personal}
      </div>
    ) },

    { id: "education", content: (
      <div className="space-y-4">
        <Section id="education" title="Complete education">
          <input type="hidden" name="edu.present" value="1" />
          <datalist id="branch-list">{BRANCHES.map((o) => <option key={o} value={o} />)}</datalist>
          <datalist id="edu-list-board">{[...new Set(["KSEAB", "CBSE", "ICSE", ...options.board])].map((o) => <option key={o} value={o} />)}</datalist>
          <datalist id="edu-list-university">{[...new Set(["VTU", "Bangalore University", ...options.university])].map((o) => <option key={o} value={o} />)}</datalist>
          {STREAMS.map((list, i) => <datalist key={i} id={`edu-stream-${i}`}>{[...new Set([...list, ...(i ? options.stream : [])])].map((o) => <option key={o} value={o} />)}</datalist>)}
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[70rem]">
              <thead>
                <tr>{["Level", "Institute", "Board / University", "Start year", "Passing year", "Percentage / CGPA", "Location", "State", "Degree / Stream", "Branch", ...(category === "college" ? ["Roll No.", "Semester"] : []), ""].map((h, i) => <th key={i}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {EDU_ROWS.map((r, i) => {
                  if (!shown.includes(r.key)) return null;
                  const e = edu(r.key);
                  const cell = (label: string, name: string, value?: string | number | null, type = "text", placeholder?: string, w = "") => (
                    <td className={w}><input name={name} type={type} defaultValue={value ?? ""} placeholder={placeholder} aria-label={`${r.label} ${label}`} className="input" /></td>
                  );
                  const loc = e?.location && e.location !== e.state ? e.location : "";
                  return (
                    <tr key={r.key}>
                      <th scope="row" className="!bg-white text-[12px] font-semibold">
                        {i === 1 ? (
                          <select name="edu.1.level" style={{ minWidth: "6.5rem" }} defaultValue={e && (SECONDARY_LEVELS as readonly string[]).includes(e.level) ? e.level : "PUC"} aria-label="12th / PUC / Diploma level" className="input">
                            {SECONDARY_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                          </select>
                        ) : r.label}
                      </th>
                      <td className="min-w-40"><input name={`edu.${i}.institution`} defaultValue={e?.institution ?? ""} onChange={(ev) => setEduInst((m) => ({ ...m, [r.key]: ev.target.value }))} aria-label={`${r.label} institute`} className="input" /></td>
                      <td className="min-w-44"><input name={`edu.${i}.board`} defaultValue={e?.board ?? ""} list={`edu-list-${r.list}`} aria-label={`${r.label} board / university`} className="input" /></td>
                      {cell("start year", `edu.${i}.start`, e?.start_year, "number", undefined, "w-20")}
                      {cell("year of passing", `edu.${i}.year`, e?.year_of_passing, "number", undefined, "w-20")}
                      {cell("% / CGPA", `edu.${i}.score`, e?.score, "text", undefined, "w-24")}
                      {cell("location", `edu.${i}.location`, loc, "text", undefined, "min-w-28")}
                      <td className="min-w-32">
                        <select name={`edu.${i}.state`} defaultValue={e?.state ?? e?.location ?? ""} aria-label={`${r.label} state`} className="input">
                          <option value="">—</option>
                          {withCurrent(states, e?.state).map((st) => <option key={st} value={st}>{st}</option>)}
                        </select>
                      </td>
                      <td className="min-w-36">{i === 0 ? <span className="px-1.5 text-muted">—</span> : <input name={`edu.${i}.stream`} defaultValue={e?.stream ?? ""} list={`edu-stream-${i}`} aria-label={`${r.label} degree / stream`} className="input" />}</td>
                      <td className="min-w-28">
                        {i === 0 ? <span className="px-1.5 text-muted">—</span> : <input name={`edu.${i}.branch`} value={eduBranch[r.key] ?? ""} onChange={(ev) => setEduBranch((m) => ({ ...m, [r.key]: ev.target.value }))} list="branch-list" aria-label={`${r.label} branch`} className="input" />}
                        <Keep name={`edu.${i}.end`} value={e?.end_year} />
                      </td>
                      {/* College students: Roll No. and current semester on the highest of UG / PG (their current course). */}
                      {category === "college" && (r.key === rollKey ? (
                        <>
                          {cell("Roll No.", "ci.roll_no", x.college_info?.roll_no, "text", undefined, "w-32")}
                          <td className="w-20"><select name="ci.semester" defaultValue={x.college_info?.semester ?? ""} aria-label="Current semester" className="input"><option value="">—</option>{["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"].map((n) => <option key={n} value={n}>{n}</option>)}</select></td>
                        </>
                      ) : <><td className="text-center text-muted">NA</td><td className="text-center text-muted">NA</td></>)}
                      <td className="w-10 text-center">{i === 0 ? null : <button type="button" onClick={() => removeEdu(r.key)} aria-label={`Remove ${r.label}`} className={MINUS}>−</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {OPTIONAL_ROWS.filter((k) => !shown.includes(k)).map((k) => (
              <button key={k} type="button" onClick={() => setShown((v) => [...v, k])} className={BTN}>+ {ADD_LABEL[k]}</button>
            ))}
          </div>
        </Section>

        <Section id="bgv" title="Academic References – Background Verification (BGV)">
          <RowsGrid<AcademicRefRow>
            prefix="bgv"
            max={6}
            rows={bgvRows}
            onChange={setBgvRows}
            addLabel="+ Add reference"
            note="Official email optional."
            cols={[
              { key: "level", label: "Level", options: refLevels.map((l) => l.level), w: "w-28" },
              { key: "faculty", label: "Faculty name" },
              { key: "designation", label: "Designation / Relationship", list: DESIGNATIONS },
              { key: "college", label: "College name", list: refLevels.map((l) => eduInst[l.key]).filter(Boolean) },
              { key: "department", label: "Department", list: BRANCHES },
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
            {rows < 5 && <button type="button" onClick={() => setRows((r) => r + 1)} className={`mt-2 ${BTN}`}>+ Add another contact</button>}
          </Section>
        )}
        {slots.education}
      </div>
    ) },

    { id: "professional", content: (
      <div className="space-y-4">
        <Section id="professional" title="Professional">
          <Grid cols={4}>
            <S label="Employment status" name="pro.working_status" value={working} blank={false} options={withCurrent(["Fresher", "Experienced"], pr.working_status)} onChange={setWorking} />
          </Grid>
          <div hidden={working === "Fresher" && category !== "corporate"} className="mt-4">
            <SUB>Employment history</SUB>
            <input type="hidden" name="emp.present" value="1" />
            <RowsGrid<EmploymentRow & Record<string, string | undefined>>
              prefix="emp"
              present={false}
              max={8}
              rows={empRows as (EmploymentRow & Record<string, string | undefined>)[]}
              onChange={setEmpRows}
              minWidth="min-w-[84rem]"
              cols={[
                { key: "company", label: "Company" },
                { key: "designation", label: "Designation" },
                { key: "department", label: "Department" },
                { key: "domain", label: "Domain" },
                { key: "employee_id", label: "Employee ID" },
                { key: "location", label: "Location" },
                { key: "from", label: "Start date", type: "month", w: "w-36" },
                { key: "to", label: "End date", type: "month", w: "w-36" },
                { key: "ctc", label: "Annual CTC" },
                { key: "relevant_months", label: "Relevant months", w: "w-24" },
                { key: "reason", label: "Reason for leaving" },
              ]}
            />
            <div className="mt-4">
              <SUB>Career gaps</SUB>
              <RowsGrid<CareerGapRow & Record<string, string | undefined>>
                prefix="gap"
                present={false}
                max={5}
                rows={gapRows as (CareerGapRow & Record<string, string | undefined>)[]}
                onChange={setGapRows}
                minWidth="min-w-[36rem]"
                cols={[
                  { key: "from", label: "Start date", type: "month", w: "w-40" },
                  { key: "to", label: "End date", type: "month", w: "w-40" },
                  { key: "reason", label: "Reason" },
                ]}
              />
            </div>
          </div>
          {/* Saved details the ERP 360 form does not show; kept as they are. */}
          <Keep name="pro.relevant_exp" value={pr.relevant_exp} />
          <Keep name="pro.current_ctc" value={pr.current_ctc} />
          <Keep name="pro.notice_period" value={pr.notice_period} />
          <Keep name="pro.expected_ctc" value={pr.expected_ctc} />
          <Keep name="pro.preferred_location" value={pr.preferred_location} />
          <Keep name="pro.interview_mode" value={pr.interview_mode} />
          {pr.relocate && <input type="hidden" name="pro.relocate" value="on" />}
          <input type="hidden" name="career_objective" value={x.career_objective ?? ""} />
        </Section>
        {category === "corporate" && (
          <Section id="corporate-hr" title="Corporate HR contacts">
            <RowsGrid<{ role?: string; name?: string; phone?: string; email?: string; linkedin?: string }>
              prefix="chr"
              max={8}
              rows={hrRows}
              onChange={setHrRows}
              minWidth="min-w-[60rem]"
              cols={[
                { key: "role", label: "Role", options: ["HR", "Manager"], w: "w-36" },
                { key: "name", label: "Name" },
                { key: "phone", label: "Mobile", type: "tel" },
                { key: "email", label: "Email", type: "email" },
                { key: "linkedin", label: "LinkedIn Profile", type: "url" },
              ]}
            />
          </Section>
        )}
        {slots.professional}
      </div>
    ) },

    ...(staff ? [{ id: "admission", content: (
      <div className="space-y-4">
        <Section id="master" title="Admission & course details">
          <Grid cols={4}>
            {/* Lead ID: the lead this student came from; choose one to link it (its history then shows the admission). */}
            <S label="Lead ID" name="lead_id" value={leadId ?? ""} blank="Not from a lead" options={leadOptions} />
            <QuickSelect label="Lead source" name="lead_source" value={s.lead_source} options={withCurrent(["Website", "Google", "Instagram", "LinkedIn", "WhatsApp", "Referral", "Walk-in", "College"], s.lead_source).map((x) => [x, x] as [string, string])} placeholder="New lead source" canRemove={canRemove} />
            <QuickSelect label="Admission handled by" name="counsellor_id" value={s.counsellor_id} options={staffOptions} kind="staff" placeholder="Full name of the staff member" canRemove={canRemove} />
            <QuickSelect
              label="Course"
              name="course_id"
              value={courseId}
              options={courses.map((c) => [c.id, c.name] as [string, string])}
              kind="course"
              canRemove={canRemove}
              placeholder="New course name"
              onChange={(v) => { setCourseId(v); const m = String(courses.find((c) => c.id === v)?.duration_months ?? ""); if (m) { setMonths(m); recompute(m); } }}
            />
            <div>
              <label className="label" htmlFor="admission_date">Joining date</label>
              <input id="admission_date" name="admission_date" type="date" value={joined} onChange={(e) => { setJoined(e.target.value); recompute(months, e.target.value); }} className="input" />
            </div>
            <MasterSelect name="validity_months" category="validity_months" label="Validity months" options={options.validity_months} defaultValue={months} canRemove={canRemove} onChange={(v) => { setMonths(v); recompute(v); }} />
            <div>
              <label className="label" htmlFor="validity_end">Training expiry</label>
              <input id="validity_end" name="validity_end" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="input" />
            </div>
            <F label="Remarks" name="extra.admission_remarks" value={x.admission_remarks} />
            <S label="Number of installments" name="payment_plan" value={s.payment_plan} blank="Select plan" options={withCurrent(["1", "2", "3"], s.payment_plan)} />
          </Grid>
          <div className="mt-4">
            <SUB>Course & batch</SUB>
            <Grid cols={4}>
              <S label="Student category" name="category" value={category} blank={false} options={[["normal", "Normal Student"], ["college", "College Student"], ["corporate", "Corporate Student"]]} onChange={(v) => setCategory(v as typeof category)} />
              {category === "college" && <QuickSelect label="College" name="college_id" value={s.college_id} kind="college" canRemove={canRemove} placeholder="New college name" options={colleges.map((c) => [c.id, `${c.name}${c.city ? ` — ${c.city}` : ""}`] as [string, string])} />}
              {category === "corporate" && <S label="Company (sponsor)" name="client_id" value={s.client_id} options={clients.map((c) => [c.id, c.name])} />}
              {category === "corporate" && <MasterSelect name="extra.company_designation" category="designation" label="Employee designation" options={options.designation} defaultValue={x.company_designation} canRemove={canRemove} />}
              <QuickSelect label="Branch" name="branch_id" value={s.branch_id} options={branches.map((b) => [b.id, `${b.name}${b.domain ? ` · ${b.domain}` : ""}`] as [string, string])} kind="branch" placeholder="New branch name" canRemove={canRemove} />
              <QuickSelect key={courseId} label="Batch" name="batch_id" value={s.batch_id} options={courseBatches.map((b) => [b.id, b.name] as [string, string])} kind="batch" courseId={courseId || undefined} placeholder={courseId ? "New batch name" : "Choose the course first"} canRemove={canRemove} />
              <S label="Mode" name="training_mode" value={s.training_mode} blank={false} options={[["online", "Online"], ["offline", "Offline"], ["hybrid", "Hybrid"]]} />
            </Grid>
          </div>
          <Keep name="referred_by" value={s.referred_by} />
          <input type="hidden" name="extra.complementary_months" value={comp} />
          <input type="hidden" name="extra.validity_type" value={x.validity_type ?? "fixed"} />
        </Section>
        {category === "corporate" && (
          <Section id="corporate" title="Corporate details">
            <Grid cols={4}>
              <F label="Employee ID" name="co.employee_id" value={x.corporate?.employee_id} />
              <TextAreaField id="co.tech_knowledge" label="Technical knowledge & major projects done" name="co.tech_knowledge" value={x.corporate?.tech_knowledge} rows={2} maxLength={2000} />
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
            minWidth="min-w-[70rem]"
            cols={[
              { key: "trained", label: "Previously trained", options: ["Yes", "No"], w: "w-28" },
              { key: "institute", label: "Institute" },
              { key: "course", label: "Course" },
              { key: "faculty", label: "Faculty" },
              { key: "location", label: "Location" },
              { key: "from", label: "Start date", type: "date", w: "w-36" },
              { key: "to", label: "End date", type: "date", w: "w-36" },
              { key: "fee", label: "Fee paid", w: "w-28" },
              { key: "mode", label: "Mode", options: ["Online", "Offline", "Hybrid"], w: "w-28" },
              { key: "reason", label: "Reason" },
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
          <div className="mt-3 flex flex-wrap gap-4 text-[13px]">
            <label className="flex items-center gap-2"><input type="checkbox" name="placement_consent" defaultChecked={s.placement_consent} className="size-4" /> Placement consent</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="placement_eligible" defaultChecked={s.placement_eligible} className="size-4" /> Placement eligible</label>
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
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save All"}</button>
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
