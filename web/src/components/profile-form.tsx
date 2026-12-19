"use client";

import { useActionState, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FormGrid, FormSection, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { FormTabs } from "@/components/form-tabs";
import { PhoneField, WhatsAppField } from "@/components/whatsapp-field";
import { useRecordTabs } from "@/components/record-tabs";
import { MasterSelect } from "@/components/master-select";
import { QuickSelect } from "@/components/quick-select";
import { Counter } from "@/components/counter-field";
import { addMonths, todayISO } from "@/lib/format";
import { isNextSignal, SAVE_FAILED, submitKeeping } from "@/lib/keep-form";
import type { Address, Batch, Branch, Client, College, Course, Education, MasterCategory, Student, TpoContact } from "@/lib/types";
import {
  careerGapRows, employmentRows, EDU_ALIASES, EDU_ROWS, EDU_SCALES, guessScale, INDIAN_STATES, SCHOOL_BOARDS, SECONDARY_LEVELS,
  type AcademicRefRow, type CareerGapRow, type EmploymentRow, type PrevTrainingRow, monthsBetween,
} from "@/lib/types-profile";

type Result = { ok: boolean; message: string } | null;

// The student form follows the reference ERP 360 student module field for field: same sections, columns and order.
const Section = FormSection;
const Grid = FormGrid;
const F = ({ value, ...p }: { label: string; name: string; value?: string | number | null; type?: string; placeholder?: string; wide?: boolean; required?: boolean }) => (
  <TextField id={p.name} value={value} {...p} />
);
const S = ({ onChange, options, blank = "Select", ...p }: { label: string; name: string; value?: string | null; options: (string | [string, string])[]; onChange?: (v: string) => void; blank?: string | false; required?: boolean }) => (
  <SelectField id={p.name} blank={blank} options={options} onValue={onChange} {...p} />
);
/** Keeps a saved value the visible form no longer shows, so saving never clears it. */
const Keep = ({ name, value }: { name: string; value?: string | number | null }) => (value === null || value === undefined || value === "" ? null : <input type="hidden" name={name} value={String(value)} />);
/** A value saved before that is not in today's list stays selectable. */
const withCurrent = (list: readonly string[], v?: string | null) => (v && !list.includes(v) ? [...list, v] : [...list]);

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Bombay (hh / Oh)"];
const OCCUPATIONS = ["Employed", "Business", "Farmer", "Homemaker", "Retired", "Other"];
/** Branch choices; any other branch (Instrumentation, Control, …) is typed in under "Others". */
const BRANCHES = ["ECE", "CSE", "EEE"];
/** Branch / specialisation choices by level (12th, UG, PG, PhD); anything else is typed in under "Others". */
const BRANCH_CHOICES: Record<number, string[]> = {
  1: ["Science (PCM)", "Science (PCB)", "Science (PCMB)", "Commerce", "Arts", "ECE", "EEE", "CSE", "Mechanical"],
  2: ["ECE", "CSE", "EEE", "EIE", "IT", "Telecommunication", "Mechanical", "Civil"],
  3: ["VLSI Design", "Embedded Systems", "VLSI & Embedded Systems", "AI / ML", "Microelectronics", "Communication Systems", "Signal Processing", "Power Electronics", "Computer Science"],
  4: ["VLSI", "Embedded Systems", "AI / ML", "Microelectronics", "Communication", "Signal Processing"],
};
const DESIGNATIONS = ["Professor", "HOD", "Assistant Professor", "Associate Professor", "Project Guide", "Lecturer"];
const BTN = "rounded-[6px] border border-[#cdd8e4] bg-white px-2.5 py-1 text-[12px] text-[#23354b] hover:bg-[#eef5fc]";
const MINUS = "rounded-[4px] border border-[#cdd8e4] bg-white px-2 text-[13px] leading-6 text-red-700 hover:bg-red-50";

/** Editable Excel-style grid: one input per cell, "−" per row and "+ Add row" below. `list` gives typing suggestions. */
type Col<T> = { key: keyof T & string; label: string; type?: string; placeholder?: string; options?: string[]; list?: string[]; w?: string; required?: boolean; optional?: boolean; compute?: (row: T) => string; fixed?: boolean };
function RowsGrid<T extends Record<string, string | undefined>>({ prefix, cols: given, rows, onChange, max, empty, addLabel = "+ Add row", note, present = true, minWidth = "min-w-[52rem]", requireAll = false, locked = false }: {
  /** The rows are given (e.g. one per company): no adding or removing. */
  locked?: boolean;
  prefix: string; cols: Col<T>[]; rows: T[]; onChange: (r: T[]) => void; max: number; empty?: string; addLabel?: string; note?: ReactNode; present?: boolean; minWidth?: string;
  /** Every column of every row is required (type NA when not applicable), except columns marked optional. */
  requireAll?: boolean;
}) {
  const cols = requireAll ? given.map((c) => ({ ...c, required: c.required || !c.optional })) : given;
  const set = (i: number, k: keyof T, v: string) => onChange(rows.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  return (
    <div className="overflow-x-auto">
      {present && <input type="hidden" name={`${prefix}.present`} value="1" />}
      <table className={`grid-edit ${minWidth}`}>
        <thead><tr>{cols.map((c) => <th key={c.key}>{c.label}{c.required && <span className="text-red-600"> *</span>}</th>)}<th className="w-10" /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map((c) => (
                <td key={c.key} className={c.w}>
                  {c.options ? (
                    <select name={`${prefix}.${i}.${c.key}`} value={r[c.key] ?? ""} onChange={(e) => set(i, c.key, e.target.value)} aria-label={`${c.label} ${i + 1}`} required={c.required} className="input">
                      <option value="">Select</option>
                      {withCurrent(c.options, r[c.key]).map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : (
                    c.fixed ? (
                      <input name={`${prefix}.${i}.${c.key}`} value={r[c.key] ?? ""} readOnly tabIndex={-1} aria-label={`${c.label} ${i + 1}`} className="input cursor-default bg-slate-50 font-medium" />
                    ) : c.compute ? (
                      <input name={`${prefix}.${i}.${c.key}`} value={c.compute(r)} readOnly tabIndex={-1} title="Worked out from the start and end dates" aria-label={`${c.label} ${i + 1}`} className="input cursor-not-allowed bg-slate-50" />
                    ) : <>
                      <input name={`${prefix}.${i}.${c.key}`} type={c.type ?? "text"} data-optional={c.optional || undefined} value={r[c.key] ?? ""} onChange={(e) => set(i, c.key, e.target.value)} placeholder={c.placeholder} list={c.list ? `${prefix}-${c.key}-list` : undefined} aria-label={`${c.label} ${i + 1}`} required={c.required} className="input" />
                    </>
                  )}
                </td>
              ))}
              <td className="text-center">{!locked && <button type="button" onClick={() => onChange(rows.filter((_, n) => n !== i))} aria-label={`Remove row ${i + 1}`} className={MINUS}>−</button>}</td>
            </tr>
          ))}
          {!rows.length && empty && <tr><td colSpan={cols.length + 1} className="px-2 py-2 text-[12px] text-muted">{empty}</td></tr>}
        </tbody>
      </table>
      {cols.filter((c) => c.list).map((c) => <datalist key={c.key} id={`${prefix}-${c.key}-list`}>{c.list!.map((o) => <option key={o} value={o} />)}</datalist>)}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {!locked && rows.length < max && <button type="button" onClick={() => onChange([...rows, {} as T])} className={BTN}>{addLabel}</button>}
        {note && <small className="text-[11px] text-muted">{note}</small>}
      </div>
    </div>
  );
}

const YEAR_MIN = 1900;
const YEAR_MAX = new Date().getFullYear();
/** Marks the passing year invalid (the browser then blocks saving and says why) unless it is after the start year. */
function checkYears(form: HTMLFormElement | null, i: number, label: string) {
  const start = form?.elements.namedItem(`edu.${i}.start`) as HTMLInputElement | null;
  const pass = form?.elements.namedItem(`edu.${i}.year`) as HTMLInputElement | null;
  if (!start || !pass) return;
  const a = Number(start.value), b = Number(pass.value);
  pass.setCustomValidity(start.value && pass.value && b <= a ? `${label}: passing year must be after the start year (${a}).` : "");
  checkOrder(form);
}

/** 10th → 12th → UG → PG → PhD: each level starts no earlier than the previous level's passing year and is passed after it. */
function checkOrder(form: HTMLFormElement | null) {
  if (!form) return;
  const el = (i: number, k: string) => form.elements.namedItem(`edu.${i}.${k}`) as HTMLInputElement | null;
  const label = (i: number) => (i === 1 ? (form.elements.namedItem("edu.1.level") as HTMLSelectElement | null)?.value || "12th / PUC" : EDU_ROWS[i].label);
  let last = -1;
  EDU_ROWS.forEach((_, i) => {
    const start = el(i, "start"), pass = el(i, "year");
    if (!start || !pass) return;
    // Keep the start-vs-pass message for this row; only clear what this check set.
    if (start.dataset.order) { start.setCustomValidity(""); delete start.dataset.order; }
    if (pass.dataset.order) { pass.setCustomValidity(""); delete pass.dataset.order; }
    if (!start.value && !pass.value) return;
    if (last >= 0) {
      const prevPass = Number(el(last, "year")?.value || 0);
      if (prevPass && start.value && Number(start.value) < prevPass) {
        start.setCustomValidity(`${label(i)} start year can't be before the ${label(last)} passing year (${prevPass}). Check that the years are not swapped.`);
        start.dataset.order = "1";
      } else if (prevPass && pass.value && Number(pass.value) <= prevPass && !pass.validationMessage) {
        pass.setCustomValidity(`${label(i)} passing year must be after the ${label(last)} passing year (${prevPass}).`);
        pass.dataset.order = "1";
      }
    }
    last = i;
  });
}

/** Dropdown of fixed choices plus "Others", which opens a box to type a value that is not listed (boards, degrees). */
const OTHERS = "__others";
function OtherSelect({ name, value, choices, label, placeholder, required, exact }: { name: string; value?: string | null; choices: readonly string[]; label: string; placeholder: string; required?: boolean; exact?: boolean }) {
  // "B.E" or "mtech" picks the listed "B.E." / "M.Tech"; anything else opens as Others with the saved text.
  // exact: only the same text matches (blood groups: "A+" and "A-" must stay apart).
  const norm = (v: string) => (exact ? v.trim().toUpperCase() : v.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const match = value ? choices.find((c) => norm(c) === norm(value)) : "";
  const listed = !value || match !== undefined;
  const [pick, setPick] = useState(listed ? match ?? "" : OTHERS);
  return (
    <div className="flex flex-col gap-1">
      <select name={pick === OTHERS ? undefined : name} value={pick} onChange={(e) => setPick(e.target.value)} aria-label={label} required={required} className="input">
        <option value="">Select</option>
        {choices.map((b) => <option key={b} value={b}>{b}</option>)}
        <option value={OTHERS}>Others</option>
      </select>
      {pick === OTHERS && <input name={name} defaultValue={listed ? "" : value ?? ""} placeholder={placeholder} aria-label={`${label} (other)`} maxLength={80} required className="input" />}
    </div>
  );
}

/** Branch: ECE, CSE, EEE, or "Others" with the branch typed in. Controlled, so the BGV rows can use it. */
function BranchSelect({ name, value, onChange, label, required, choices = BRANCHES }: { name: string; value: string; onChange: (v: string) => void; label: string; required?: boolean; choices?: string[] }) {
  const [other, setOther] = useState(Boolean(value) && !choices.includes(value));
  return (
    <div className="flex flex-col gap-1">
      <select name={other ? undefined : name} value={other ? OTHERS : value} aria-label={label} required={required} className="input"
        onChange={(e) => { const v = e.target.value; setOther(v === OTHERS); onChange(v === OTHERS ? "" : v); }}>
        <option value="">Select</option>
        {choices.map((b) => <option key={b} value={b}>{b}</option>)}
        <option value={OTHERS}>Others</option>
      </select>
      {other && <input name={name} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Type the branch" aria-label={`${label} (other)`} maxLength={60} required className="input" />}
    </div>
  );
}

/** Which tab a save error from the server is about, from how it starts. */
function tabOfError(msg: string): string | null {
  if (/^Same (mobile number|email|LinkedIn profile) used twice/i.test(msg))
    return /Corporate referral/.test(msg) && !/^Same [^:]*: (Mobile|Alternate|WhatsApp|Email|LinkedIn profile|Father|Mother|Spouse|Emergency)/.test(msg) ? "professional"
      : /Academic reference/.test(msg) && !/^Same [^:]*: (Mobile|Alternate|WhatsApp|Email|LinkedIn profile|Father|Mother|Spouse|Emergency)/.test(msg) ? "education" : "personal";
  if (/^(LinkedIn profile:|PG \/ hostel:)/.test(msg)) return "personal";
  if (/^Previous training/i.test(msg)) return "training";
  if (/^Career gap/i.test(msg)) return "education";
  if (/^(Employment|Corporate referral|Career objective)/i.test(msg)) return "professional";
  if (/education|passing year|start year|score|reference|^(10th|12th|SSLC|PUC|Diploma|UG|PG|PhD|B\.|M\.)/i.test(msg)) return "education";
  if (/family|^Full name/i.test(msg)) return "personal";
  return null;
}

/**
 * Save All with a required field left empty: instead of jumping to another tab, list what is missing, tab by tab,
 * with a button to open each tab. (The browser still points at a missing field on the open tab.)
 */
function MissingNotice({ go }: { go: (tab: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [missing, setMissing] = useState<{ tab: string; fields: string[] }[]>([]);
  // Which tab is open: the details show under their own tab only; other tabs get a short "N to fix" button.
  const [openTab, setOpenTab] = useState<string | null>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const read = () => {
      const panel = Array.from(form.querySelectorAll<HTMLElement>("[data-tab],[data-record-tab]")).find((p) => !p.closest("[hidden]") && p.offsetParent !== null);
      setOpenTab(panel ? (panel.dataset.recordTab ?? panel.dataset.tab ?? "").replace(/-tab$/, "") : null);
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(form, { subtree: true, attributes: true, attributeFilter: ["hidden", "class", "style"] });
    return () => mo.disconnect();
  }, []);
  const isOpen = (tab: string) => !tab || openTab === null || tab === openTab;
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    let batch: Map<string, Set<string>> | null = null;
    const nameOf = (el: HTMLInputElement) => {
      const t = (el.labels?.[0]?.textContent || el.getAttribute("aria-label") || el.name || "A field").replace(/\*/g, "").trim();
      return el.validity.customError && el.validationMessage ? `${t} (${el.validationMessage})` : t;
    };
    const onInvalid = (e: Event) => {
      const el = e.target as HTMLInputElement;
      const panel = el.closest<HTMLElement>("[data-record-tab],[data-tab]");
      const tab = (panel?.dataset.recordTab ?? panel?.dataset.tab ?? "").replace(/-tab$/, "");
      if (!batch) {
        batch = new Map();
        // Every empty field fires "invalid" in one go; show them together once they have all arrived.
        window.setTimeout(() => { const b = batch!; batch = null; setMissing([...b].map(([t, f]) => ({ tab: t, fields: [...f] }))); }, 0);
      }
      if (!batch.has(tab)) batch.set(tab, new Set());
      batch.get(tab)!.add(nameOf(el));
    };
    const clear = () => setMissing([]);
    form.addEventListener("invalid", onInvalid, true);
    form.addEventListener("submit", clear);
    return () => { form.removeEventListener("invalid", onInvalid, true); form.removeEventListener("submit", clear); };
  }, []);
  return (
    <div ref={ref} data-missing-notice>
      {missing.length > 0 && (
        <div role="alert" className="rounded-[9px] border border-red-200 bg-red-50 p-3 text-[13px] text-red-800">
          <b>Please fill these before saving:</b>
          {missing.filter((m) => isOpen(m.tab)).map((m) => (
            <ul key={m.tab} className="mt-1 list-disc space-y-0.5 pl-5">
              {m.fields.map((f) => <li key={f}>{f}</li>)}
            </ul>
          ))}
          {missing.some((m) => !isOpen(m.tab)) && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
              <span>{missing.some((m) => isOpen(m.tab)) ? "Also on other tabs:" : "On other tabs:"}</span>
              {missing.filter((m) => !isOpen(m.tab)).map((m) => (
                <button key={m.tab} type="button" onClick={() => go(m.tab)} className="rounded border border-red-300 bg-white px-2 py-0.5 font-medium hover:bg-red-100">
                  {PROFILE_TAB_LABEL[m.tab] ?? m.tab} — {m.fields.length} to fix →
                </button>
              ))}
            </div>
          )}
        </div>
      )}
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
/** 10th, 12th / PUC and UG are always there; only PG and PhD can be added or removed. */
const OPTIONAL_ROWS: EduKey[] = ["M.Tech / PG", "PhD"];
const ADD_LABEL: Record<string, string> = { "12th / Diploma": "12th / PUC / Diploma", "B.Tech / B.E": "UG", "M.Tech / PG": "PG", PhD: "PhD" };
/** Degree / stream suggestions per row (10th, 12th / PUC / Diploma, UG, PG, PhD), as in ERP 360. */
/** Degree / stream choices per education row (10th has none); anything else is typed in under "Others". */
const STREAMS = [[], ["Science (PCM)", "Science (PCB)", "Commerce", "Arts", "Diploma"], ["B.E.", "B.Tech", "B.Sc", "BCA", "B.Com", "BA"], ["M.E.", "M.Tech", "MS", "M.Sc", "MCA", "MBA", "MA"], ["PhD"]];
const LEVEL_OF: Record<string, string> = { "B.Tech / B.E": "UG", "M.Tech / PG": "PG", PhD: "PhD" };
const REFS_PER_LEVEL = 2;

/** Profile sections that "Pending Details → Complete Now" can show. */
const PENDING_SECTIONS = ["personal", "family", "address", "education", "bgv", "college-info", "professional", "corporate-hr", "corporate"];
/** A section with a field still to fill (an empty box that isn't optional, read-only or switched off). */
function hasBlank(sec: HTMLElement) {
  const fields = sec.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]):not([type=submit]), select, textarea',
  );
  return Array.from(fields).some((el) =>
    !el.disabled && !(el as HTMLInputElement).readOnly && !el.hasAttribute("data-optional") && !el.closest("[hidden]") && !(el.value ?? "").trim());
}

export function ProfileForm({
  mode,
  directory,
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
  planCount = "",
  pendingMode = false,
  fullHref,
}: {
  directory?: ReturnType<typeof import("@/app/workspace/options").profileOptions>;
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
  /** Installments per fee part in the student's schedule, used when the saved plan is an old text value. */
  planCount?: string;
  /** "Complete Now": every tab on one page, showing only the sections that still have something to fill. */
  pendingMode?: boolean;
  /** Where "Show the full profile" goes from the pending view. */
  fullHref?: string;
}) {
  void cancelHref;
  const staff = mode === "staff";
  const choices = directory?.choices ?? {};
  const studentLabels: Record<string,string> = {personal:"Personal Details",family:"Family Details",address:"Address & ID",education:"Education Details",professional:"Professional Details",training:"Training"};
  const copyPrimary = (from:string,to:string,checked:boolean,form:HTMLFormElement|null) => {
    const source = form?.elements.namedItem(from) as HTMLInputElement|null;
    const target = form?.elements.namedItem(to) as HTMLInputElement|null;
    if(!source||!target)return;
    target.readOnly=checked;
    if(checked)target.value=source.value;
  };
  const tabs = useRecordTabs();
  const formRef = useRef<HTMLFormElement>(null);
  const pendingView = pendingMode || tabs?.active === "pending";
  // Pending view: hide the profile sections with nothing left to fill (checked once when the view opens, so a section
  // doesn't vanish while it is being filled in).
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    for (const sec of Array.from(form.querySelectorAll<HTMLElement>("section[id]"))) {
      const keep = !pendingView || (PENDING_SECTIONS.includes(sec.id) && hasBlank(sec));
      sec.style.display = keep ? "" : "none";
    }
  }, [pendingView]);
  // A slow or failed save shows a message on the form instead of the error page, so nothing typed is lost.
  // The form posts to the server action (works without JavaScript). With JavaScript, onSubmit sends it instead,
  // without React's form reset, and a slow or failed save shows a message here rather than the error page.
  const [served, run, posting] = useActionState(action, null);
  const [local, setLocal] = useState<Result>(null);
  const [sending, setSending] = useState(false);
  const state = local ?? served;
  const pending = posting || sending;
  const keep = (e: React.FormEvent<HTMLFormElement>) => submitKeeping(e, async (fd) => {
    setSending(true);
    try { setLocal(await action(state, fd)); } catch (err) { if (isNextSignal(err)) throw err; setLocal({ ok: false, message: SAVE_FAILED }); } finally { setSending(false); }
  });
  const x = s.extra ?? {};
  const pr = s.professional ?? {};
  const [sameAddress, setSameAddress] = useState(x.current_same ?? true);
  const [pgStay, setPgStay] = useState(x.pg?.stay ?? "");
  // Fixed at admission (see the Course & batch section).
  const category = s.category ?? "normal";
  const [gender, setGender] = useState(s.gender ?? "");
  const [marital, setMarital] = useState(s.marital_status ?? "");
  const [working, setWorking] = useState(staff ? pr.working_status || (category === "corporate" ? "Experienced" : "Fresher") : category === "corporate" ? "Experienced" : "Fresher");
  const [courseId, setCourseId] = useState(s.course_id ?? "");
  const course = courses.find((c) => c.id === courseId);
  const [months, setMonths] = useState(String(x.validity_months ?? course?.duration_months ?? ""));
  const comp = String(x.complementary_months ?? 0);
  const [joined, setJoined] = useState(s.admission_date);
  // Training expiry = joining date + validity months (+ complementary months). It is worked out, never typed;
  // a renewal ("Renew +N months") moves it on, and it is recalculated when the joining date or validity changes.
  const renewed = Number(x.renewed_months ?? 0);
  const calcExpiry = (m: string, j?: string | null) => (Number(m) > 0 && j ? addMonths(j, Number(m) + Number(comp || 0) + renewed) : "");
  // Always the formula, so the expiry matches the validity the office set (an old stored date that disagrees is shown below).
  const [validUntil, setValidUntil] = useState(calcExpiry(months, s.admission_date) || s.validity_end || "");
  const recompute = (m = months, j = joined) => {
    const v = calcExpiry(m, j);
    if (v) setValidUntil(v);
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
  const boards = useMemo(() => [...new Set<string>([...SCHOOL_BOARDS, ...options.board])], [options.board]);
  const removeEdu = (k: EduKey) => {
    if (hasData(k) && !window.confirm("Remove this qualification?")) return;
    setShown((v) => v.filter((z) => z !== k));
  };
  const rollKey: EduKey = shown.includes("M.Tech / PG") ? "M.Tech / PG" : "B.Tech / B.E";
  type HrRow = { company?: string; role?: string; name?: string; phone?: string; email?: string; linkedin?: string };
  const [hrRows, setHrRows] = useState<HrRow[]>(() => x.corporate_hr?.length ? x.corporate_hr : [{}]);
  // Companies from the employment history; each gets its own HR contact row.
  const empCompanies = [...new Set(empRows.map((r) => (r.company ?? "").trim()).filter(Boolean))];
  const syncHr = (rows: EmploymentRow[]) => {
    const list = [...new Set(rows.map((r) => (r.company ?? "").trim()).filter(Boolean))];
    setHrRows((hr) => {
      const blank = (h: HrRow) => !h.name && !h.phone && !h.email && !h.linkedin;
      // Keep rows with details or a listed company; an empty row whose company was renamed is reused.
      const next = hr.filter((h) => !blank(h) || (h.company && list.includes(h.company)));
      const spare = hr.filter((h) => blank(h) && !(h.company && list.includes(h.company)));
      for (const c of list) if (!next.some((h) => h.company === c)) next.push({ ...(spare.shift() ?? {}), company: c });
      return next.length ? next : [{}];
    });
  };
  const refLevels = EDU_ROWS.map((r) => r.key).filter((k) => LEVEL_OF[k] && shown.includes(k)).map((k) => ({ level: LEVEL_OF[k], key: k }));
  // Two references per degree: UG always, PG and PhD once they are added under Education. Saved references
  // fill the slots of their level (no level = UG); a level never holds more than two.
  const [bgv, setBgv] = useState<Record<string, AcademicRefRow>>(() => {
    const out: Record<string, AcademicRefRow> = {};
    const used: Record<string, number> = {};
    for (const r of x.academic_refs ?? []) {
      const lv = r.level && Object.values(LEVEL_OF).includes(r.level) ? r.level : "UG";
      const n = used[lv] ?? 0;
      if (n >= REFS_PER_LEVEL) continue;
      out[`${lv}.${n}`] = { ...r, level: lv };
      used[lv] = n + 1;
    }
    return out;
  });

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
        <td><input name={nm} required defaultValue={fam[key].name} onChange={(e) => setFam((f) => ({ ...f, [key]: { ...f[key], name: e.target.value } }))} aria-label={`${label} name`} className="input" /></td>
        <td><input name={oc} required defaultValue={occ ?? ""} list="occupation-list" aria-label={`${label} occupation`} className="input" /></td>
        <td><input name={ph} required type="tel" defaultValue={fam[key].phone} onChange={(e) => setFam((f) => ({ ...f, [key]: { ...f[key], phone: e.target.value } }))} aria-label={`${label} mobile`} className="input" /></td>
        <td><input name={`famemail.${key}`} required type="email" defaultValue={x.family_email?.[key] ?? ""} aria-label={`${label} email`} className="input" /></td>
        <td className="text-center"><input type="radio" name="emergency_pick" checked={pick === key} onChange={() => setPick(key)} aria-label={`${label} emergency contact`} className="size-4" /></td>
      </tr>
    );
  };

  const addrRow = (pre: "address" | "current", label: string, a: Address | undefined, mirror: boolean) => {
    const v = (k: keyof Address) => (mirror ? perm[k] ?? "" : undefined);
    const need = (k: keyof Address) => k !== "district";
    const input = (k: keyof Address, aria: string, cls = "") => mirror
      ? <td className={cls}><input value={v(k)} readOnly tabIndex={-1} aria-label={`${label} ${aria}`} className="input" /></td>
      : <td className={cls}><input name={`${pre}.${k}`} defaultValue={a?.[k] ?? (k === "country" ? "India" : "")} onChange={pre === "address" ? (e) => setPerm((p) => ({ ...p, [k]: e.target.value })) : undefined} required={need(k)} aria-label={`${label} ${aria}`} className="input" /></td>;
    return (
      <tr key={pre}>
        <th scope="row" className="!bg-white">{label}</th>
        {input("line", "address", "min-w-56")}
        {input("city", "city")}
        {input("district", "district")}
        {input("country", "country", "w-28")}
        <td className="min-w-36">
          {mirror ? <input value={perm.state ?? ""} readOnly tabIndex={-1} aria-label={`${label} state`} className="input" /> : (
            <select name={`${pre}.state`} required defaultValue={a?.state ?? ""} onChange={pre === "address" ? (e) => setPerm((p) => ({ ...p, state: e.target.value })) : undefined} aria-label={`${label} state`} className="input">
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
            <PhoneField label="Mobile" name="phone" ccName="extra.phone_cc" value={s.phone} cc={x.phone_cc} required />
            <PhoneField label="Alternate mobile" name="alt_phone" ccName="extra.alt_cc" value={s.alt_phone} cc={x.alt_cc} required />
            <WhatsAppField same={x.whatsapp_same !== false} number={x.whatsapp} cc={x.whatsapp_cc} />
            <F label="Full name" name="full_name" value={s.full_name} required />
            <F label="Email" name="email" type="email" value={s.email} required />
            <F label="Alternate email" name="alt_email" type="email" value={s.alt_email} />
            {["phone","email"].map(key=><label key={key} className="flex items-center gap-2"><input type="checkbox" onChange={e=>{
              const form=e.currentTarget.form;
              copyPrimary(key,"alt_"+key,e.currentTarget.checked,form);
              if(key==="phone")copyPrimary("extra.phone_cc","extra.alt_cc",e.currentTarget.checked,form);
            }}/> Alternate {key==="phone"?"mobile":"email"} same as primary</label>)}
            <F label="Date of birth" name="dob" type="date" value={s.dob} required />
            <S label="Gender" name="gender" value={s.gender} options={withCurrent(choices.Gender||["Female","Male","Other","Prefer not to say"],s.gender)} onChange={setGender} required />
            <S label="Marital status" name="marital_status" value={s.marital_status} options={withCurrent(choices["Marital status"]||["Married","Single","Other"],s.marital_status)} onChange={setMarital} required />
            <div>
              <span className="label">Blood group<span className="text-red-600"> *</span></span>
              <OtherSelect name="blood_group" value={s.blood_group} choices={choices["Blood group"]?.filter(v=>v!=="Others")||BLOOD_GROUPS} label="Blood group" placeholder="Type the blood group" required exact />
            </div>
            <F label="Native place" name="native_place" value={s.native_place} required />
            <F label="District" name="extra.native_district" value={x.native_district} required />
            <S label="State" name="extra.native_state" value={x.native_state} options={withCurrent(states, x.native_state)} required />
            <S label="Nationality" name="nationality" value={s.nationality ?? "Indian"} options={withCurrent(choices.Nationality||["Indian","Other"],s.nationality)} required />
            <F label="Languages known" name="languages" value={s.languages?.join(", ")} placeholder="English, Hindi, Kannada" required />
            <F label="LinkedIn profile" name="linkedin" value={s.linkedin} placeholder="https://www.linkedin.com/in/… or NA" wide required />
          </Grid>
          <p className="mt-2 text-[12px] text-[#475569]">Age: {age !== null && age >= 0 ? `${age} years` : "—"}</p>
          {/* Saved details the ERP 360 form does not show; kept as they are. */}

          {x.alt_whatsapp && <input type="hidden" name="extra.alt_whatsapp" value="on" />}
        </Section>

      </div>
    ) },
    {id:"family",content:(
      <div className="space-y-4">
        <Section id="family" title="Family & emergency contact">
          <input type="hidden" name="famemail.present" value="1" />
          <datalist id="occupation-list">{OCCUPATIONS.map((o) => <option key={o} value={o} />)}</datalist>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[48rem]">
              <thead><tr>{["Relationship", "Name *", "Occupation *", "Mobile *", "Email *", "Emergency"].map((h) => <th key={h}>{h.endsWith(" *") ? <>{h.slice(0, -2)}<span className="text-red-600"> *</span></> : h}</th>)}</tr></thead>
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
                <F label="Emergency name" name="emergency.name" value={em.name} required />
                <F label="Emergency mobile" name="emergency.phone" value={em.phone} required />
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

      </div>
    ) },
    {id:"address",content:(
      <div className="space-y-4">
        <Section id="address" title="Address & identity">
          <label className="mb-2 flex items-center gap-2 text-[13px] text-[#23354b]">
            <input type="checkbox" name="extra.current_same" checked={sameAddress} onChange={(e) => setSameAddress(e.target.checked)} className="size-4" /> Current address same as permanent
          </label>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[52rem]">
              <thead><tr>{["Address type", "Address *", "City *", "District", "Country *", "State *", "PIN *"].map((h) => <th key={h}>{h.endsWith(" *") ? <>{h.slice(0, -2)}<span className="text-red-600"> *</span></> : h}</th>)}</tr></thead>
              <tbody>
                {addrRow("address", "Permanent", s.address, false)}
                {addrRow("current", "Current", x.current_address, sameAddress)}
              </tbody>
            </table>
          </div>
          {/* Where the student stays now, if it is a PG / hostel / rented room: the owner's numbers for emergencies. */}
          <div className="mt-4">
            <SUB>PG / hostel / rented room</SUB>
            <Grid cols={4}>
              <S label="Staying in a PG, hostel or rented room?" name="pg.stay" value={pgStay} options={["Yes", "No"]} onChange={setPgStay} required />
            </Grid>
            {pgStay === "Yes" && (
              <div className="mt-3">
                <Grid cols={4}>
                  <F label="PG / hostel name" name="pg.name" value={x.pg?.name} required />
                  <F label="Owner / landlord name" name="pg.owner" value={x.pg?.owner} required />
                  <PhoneField label="Owner's mobile" name="pg.phone" ccName="pg.phone_cc" value={x.pg?.phone} cc={x.pg?.phone_cc} required />
                  <PhoneField label="Owner's alternate mobile" name="pg.alt" ccName="pg.alt_cc" value={x.pg?.alt} cc={x.pg?.alt_cc} />
                  <PhoneField label="Owner's WhatsApp number" name="pg.whatsapp" ccName="pg.whatsapp_cc" value={x.pg?.whatsapp} cc={x.pg?.whatsapp_cc} required />
                </Grid>
                <p className="mt-1 text-[11px] text-muted">Used only to reach the owner in an emergency. The WhatsApp number may be the same as the owner&apos;s mobile.</p>
              </div>
            )}
          </div>
        </Section>
        {slots.personal}
      </div>
    ) },

    { id: "education", content: (
      <div className="space-y-4">
        <Section id="education" title="Complete education">
          <input type="hidden" name="edu.present" value="1" />
          <datalist id="profile-institutes">{directory?.institutes.map((c,i)=><option key={i} value={c.Institute}/>)}</datalist>
          <datalist id="edu-list-university">{[...new Set(["VTU", "Bangalore University", ...options.university])].map((o) => <option key={o} value={o} />)}</datalist>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[70rem]">
              <thead>
                <tr>{["Level", "Institute *", "Board / University *", "Start year *", "Passing year *", "Score *", "Out of *", "Location *", "State *", "Degree / Stream *", "Branch *", ...(category === "college" ? ["Roll No.", "Semester"] : []), ""].map((h, i) => <th key={i}>{h.endsWith(" *") ? <>{h.slice(0, -2)}<span className="text-red-600"> *</span></> : h}</th>)}</tr>
              </thead>
              <tbody>
                {EDU_ROWS.map((r, i) => {
                  if (!shown.includes(r.key)) return null;
                  const e = edu(r.key);
                  const cell = (label: string, name: string, value?: string | number | null, type = "text", placeholder?: string, w = "", required = false) => (
                    <td className={w}><input name={name} type={type} defaultValue={value ?? ""} placeholder={placeholder} required={required} aria-label={`${r.label} ${label}`} className="input" /></td>
                  );
                  // Years: 1900 to this year, and the passing year must come after the start year.
                  const yearCell = (label: string, name: string, value?: number | null) => (
                    <td className="w-24">
                      <input name={name} type="number" inputMode="numeric" min={YEAR_MIN} max={YEAR_MAX} step={1} defaultValue={value ?? ""} placeholder="YYYY"
                        onChange={(ev) => checkYears(ev.currentTarget.form, i, r.label)} required aria-label={`${r.label} ${label}`} className="input" />
                    </td>
                  );
                  const loc = e?.location ?? "";
                  return (
                    <tr key={r.key}>
                      <th scope="row" className="!bg-white text-[12px] font-semibold">
                        {i === 1 ? (
                          <select name="edu.1.level" style={{ minWidth: "6.5rem" }} defaultValue={e && (SECONDARY_LEVELS as readonly string[]).includes(e.level) ? e.level : "PUC"} aria-label="12th / PUC / Diploma level" className="input">
                            {SECONDARY_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                          </select>
                        ) : r.label}
                      </th>
                      <td className="min-w-40"><input name={`edu.${i}.institution`} list="profile-institutes" required defaultValue={e?.institution ?? ""} onChange={(ev) => {
                        const v=ev.currentTarget.value;
                        setEduInst((m) => ({ ...m, [r.key]: v }));
                        const record=directory?.institutes.find(c=>c.Institute===v);
                        if(!record)return;
                        for(const [key,value] of Object.entries({location:record.Location,state:record.State,board:record["Board / University"]})){
                          const field=ev.currentTarget.form?.elements.namedItem(`edu.${i}.${key}`);
                          if((field instanceof HTMLInputElement||field instanceof HTMLSelectElement)&&!field.value&&value&&field.type!=="hidden"){
                            field.value=value;
                            field.dispatchEvent(new Event("change",{bubbles:true}));
                          }
                        }
                      }} aria-label={`${r.label} institute`} className="input" /></td>
                      <td className="min-w-44">
                        {r.list === "board" ? (
                          <OtherSelect name={`edu.${i}.board`} value={e?.board} choices={boards} label={`${r.label} board`} placeholder="Type the board name" required />
                        ) : (
                          <input name={`edu.${i}.board`} required defaultValue={e?.board ?? ""} list={`edu-list-${r.list}`} aria-label={`${r.label} board / university`} className="input" />
                        )}
                      </td>
                      {yearCell("start year", `edu.${i}.start`, e?.start_year)}
                      {yearCell("year of passing", `edu.${i}.year`, e?.year_of_passing)}
                      {cell("score", `edu.${i}.score`, e?.score, "text", "e.g. 8.2 or 85", "w-24", true)}
                      <td className="min-w-36">
                        <select name={`edu.${i}.scale`} required defaultValue={x.edu_scale?.[r.key] ?? guessScale(e?.score)} aria-label={`${r.label} score out of`} className="input">
                          <option value="">Select</option>
                          {EDU_SCALES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </td>
                      {cell("location", `edu.${i}.location`, loc, "text", undefined, "min-w-28", true)}
                      <td className="min-w-32">
                        <select name={`edu.${i}.state`} required defaultValue={e?.state ?? e?.location ?? ""} aria-label={`${r.label} state`} className="input">
                          <option value="">—</option>
                          {withCurrent(states, e?.state).map((st) => <option key={st} value={st}>{st}</option>)}
                        </select>
                      </td>
                      <td className="min-w-36">{i === 0 ? <span className="px-1.5 text-muted">—</span> : <OtherSelect name={`edu.${i}.stream`} value={e?.stream} choices={STREAMS[i]} label={`${r.label} degree / stream`} placeholder="Type the degree" required />}</td>
                      <td className="min-w-28">
                        {i === 0 ? <span className="px-1.5 text-muted">—</span> : <BranchSelect name={`edu.${i}.branch`} value={eduBranch[r.key] ?? ""} onChange={(v) => setEduBranch((m) => ({ ...m, [r.key]: v }))} label={`${r.label} branch`} required={i >= 2} choices={BRANCH_CHOICES[i] ?? BRANCHES} />}
                        <Keep name={`edu.${i}.end`} value={e?.end_year} />
                      </td>
                      {/* College students: Roll No. and current semester on the highest of UG / PG (their current course). */}
                      {category === "college" && (r.key === rollKey ? (
                        <>
                          {cell("Roll No.", "ci.roll_no", x.college_info?.roll_no, "text", undefined, "w-32")}
                          <td className="w-20"><select name="ci.semester" defaultValue={x.college_info?.semester ?? ""} aria-label="Current semester" className="input"><option value="">—</option>{[...new Set(["1", "2", "3", "4", x.college_info?.semester ?? ""])].filter(Boolean).map((n) => <option key={n} value={n}>{n}</option>)}</select></td>
                        </>
                      ) : <><td className="text-center text-muted">NA</td><td className="text-center text-muted">NA</td></>)}
                      <td className="w-10 text-center">{!OPTIONAL_ROWS.includes(r.key) ? null : <button type="button" onClick={() => removeEdu(r.key)} aria-label={`Remove ${r.label}`} className={MINUS}>−</button>}</td>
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
          <input type="hidden" name="bgv.present" value="1" />
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[52rem]">
              <thead><tr>{["Level", "Faculty name *", "Designation / Relationship *", "College name *", "Department *", "Mobile number *", "Official email ID *"].map((h) => <th key={h}>{h.replace(" *", "")}{h.endsWith("*") && <span className="text-red-600"> *</span>}</th>)}</tr></thead>
              <tbody>
                {refLevels.flatMap(({ level, key }) => Array.from({ length: REFS_PER_LEVEL }, (_, n) => ({ level, key, n }))).map(({ level, key, n }, i) => {
                  const slot = `${level}.${n}`;
                  const r = bgv[slot] ?? {};
                  // College and department start from that degree's Education row until typed over.
                  const val = (c: keyof AcademicRefRow) => r[c] ?? (c === "college" ? eduInst[key] : c === "department" ? eduBranch[key] : "") ?? "";
                  const set = (c: keyof AcademicRefRow, v: string) => setBgv((b) => ({ ...b, [slot]: { ...b[slot], [c]: v } }));
                  // Every reference (two per degree) is required in full: faculty, designation, college, department, mobile, email.
                  // Each reference needs its own mobile and email (names may repeat): flag a repeat as it is typed.
                  const norm = (c: keyof AcademicRefRow, v?: string) => (c === "phone" ? (v ?? "").replace(/\D/g, "").slice(-10) : (v ?? "").trim().toLowerCase());
                  const twin = (c: "phone" | "email") => {
                    const mine = norm(c, r[c]);
                    if (!mine || mine.length < (c === "phone" ? 10 : 3) || /^n\/?a$/.test(mine)) return null;
                    const other = Object.entries(bgv).find(([k, o]) => k !== slot && norm(c, o[c]) === mine);
                    return other ? other[0].replace(".", " – ").replace(/(\d)$/, (d) => String(Number(d) + 1)) : null;
                  };
                  const cell = (c: keyof AcademicRefRow, label: string, type = "text", list?: string) => {
                    const dup = c === "phone" || c === "email" ? twin(c) : null;
                    return (
                      <td><input name={`bgv.${i}.${c}`} type={type} value={val(c)} onChange={(e) => set(c, e.target.value)} list={list} aria-label={`${level} reference ${n + 1} ${label}`} required
                        {...(c === "phone" ? { pattern: "[+0-9 ()-]{10,16}", title: "Mobile number with at least 10 digits", inputMode: "tel" as const } : {})}
                        className={`input ${!val(c) || dup ? "border-red-400" : ""}`} />
                        {dup && <span className="mt-0.5 block text-[11px] text-red-600">Same as {dup} — each reference needs a different {c === "phone" ? "mobile" : "email"}</span>}
                      </td>
                    );
                  };
                  return (
                    <tr key={slot}>
                      <td className="w-28 px-2 font-semibold text-[#23354b]">{level} – {n + 1}<input type="hidden" name={`bgv.${i}.level`} value={level} /></td>
                      {cell("faculty", "faculty name")}
                      {cell("designation", "designation", "text", "bgv-designation-list")}
                      {cell("college", "college name", "text", "bgv-college-list")}
                      {cell("department", "department", "text", "bgv-department-list")}
                      {cell("phone", "mobile number", "tel")}
                      {cell("email", "official email", "email")}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <datalist id="bgv-designation-list">{DESIGNATIONS.map((o) => <option key={o} value={o} />)}</datalist>
            <datalist id="bgv-college-list">{refLevels.map((l) => eduInst[l.key]).filter(Boolean).map((o) => <option key={o} value={o} />)}</datalist>
            <datalist id="bgv-department-list">{BRANCHES.map((o) => <option key={o} value={o} />)}</datalist>
            <p className="mt-2 text-[11px] text-muted">Two references for each degree: UG always, PG and PhD when added under Education. Every field is required for each reference.</p>
          </div>
        </Section>

        {category === "college" && (
          <Section id="college-info" title="College details">
            <Grid cols={4}>
              <F label="Department" name="ci.department" value={x.college_info?.department} required />
              <F label="HOD name" name="ci.hod" value={x.college_info?.hod} required />
              <F label="TPO name" name="ci.tpo" value={x.college_info?.tpo} required />
              <F label="Faculty coordinator" name="ci.faculty" value={x.college_info?.faculty} required />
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
        {/* Career gaps: freshers and experienced students alike (e.g. a year off before the first job). */}
        <Section id="career-gaps" title="Career gaps">
          <input type="hidden" name="gaps.present" value="1" />
          <RowsGrid<CareerGapRow & Record<string, string | undefined>>
            prefix="gap"
            present={false}
            max={5}
            rows={gapRows as (CareerGapRow & Record<string, string | undefined>)[]}
            requireAll
            onChange={setGapRows}
            minWidth="min-w-[36rem]"
            note="Add any break of a few months or more in your studies or career, with the reason. Leave it empty if there was none."
            cols={[
              { key: "from", label: "Start date", type: "month", w: "w-40" },
              { key: "to", label: "End date", type: "month", w: "w-40" },
              { key: "reason", label: "Reason" },
            ]}
          />
        </Section>
        {slots.education}
      </div>
    ) },

    { id: "professional", content: (
      <div className="space-y-4">
        <Section id="professional" title="Professional">
          <Grid cols={4}>
            {staff ? (
              <S label="Employment status" name="pro.working_status" value={working} blank={false} options={withCurrent(["Fresher", "Experienced"], pr.working_status)}
                onChange={(v) => { setWorking(v); if (v === "Experienced" && !empRows.length) setEmpRows([{}]); }} />
            ) : (
              // Students can't change it: corporate students are experienced, college and normal students are freshers.
              <div>
                <span className="label">Employment status</span>
                <input type="hidden" name="pro.working_status" value={working} />
                <p className="input bg-slate-50 text-[#23354b]">{working} <span className="text-[11px] text-muted">({category === "corporate" ? "corporate student" : "set by the institute"})</span></p>
              </div>
            )}
          </Grid>
          <div hidden={working === "Fresher"} className="mt-4">
            <SUB>Employment history</SUB>
            <input type="hidden" name="emp.present" value="1" />
            <RowsGrid<EmploymentRow & Record<string, string | undefined>>
              prefix="emp"
              present={false}
              max={8}
              rows={empRows as (EmploymentRow & Record<string, string | undefined>)[]}
              onChange={(rows) => { setEmpRows(rows); syncHr(rows); }}
              minWidth="min-w-[84rem]"
              requireAll={working !== "Fresher"}
              note={working !== "Fresher" ? "Add every job. All fields are required (type NA if one doesn't apply); leave End date blank for your current job. Annual CTC in Indian rupees, lakhs per annum (convert a foreign salary to ₹ LPA). Relevant months are worked out from the dates." : undefined}
              cols={[
                { key: "company", label: "Company" },
                { key: "designation", label: "Designation" },
                { key: "department", label: "Department" },
                { key: "domain", label: "Domain" },
                { key: "employee_id", label: "Employee ID" },
                { key: "location", label: "Location" },
                { key: "from", label: "Start date", type: "month", w: "w-36" },
                { key: "to", label: "End date", type: "month", w: "w-36", optional: true },
                { key: "ctc", label: "Annual CTC (₹ LPA)", placeholder: "e.g. 6.5", w: "w-32" },
                { key: "relevant_months", label: "Relevant months", w: "w-28", optional: true, compute: (r) => (r.from ? String(monthsBetween(r.from, r.to)) : "") },
                { key: "reason", label: "Reason for leaving" },
              ]}
            />
          </div>
          {/* Career objective: every student, fresher or experienced. */}
          <div className="mt-4">
            <TextAreaField id="career_objective" label="Career objective" name="career_objective" value={x.career_objective ?? ""} rows={3} maxLength={500} required
              placeholder="e.g. To build a career in ASIC design verification, working on SoC-level verification with SystemVerilog and UVM." />
            <p className="mt-1 text-[11px] text-muted">2–3 lines about the role you are aiming for (up to 500 characters). Shown on your profile and counted in profile completion.</p>
          </div>
          {/* Saved details the ERP 360 form does not show; kept as they are. */}
          <Keep name="pro.relevant_exp" value={pr.relevant_exp} />
          <Keep name="pro.current_ctc" value={pr.current_ctc} />
          <Keep name="pro.notice_period" value={pr.notice_period} />
          <Keep name="pro.expected_ctc" value={pr.expected_ctc} />
          <Keep name="pro.preferred_location" value={pr.preferred_location} />
          <Keep name="pro.interview_mode" value={pr.interview_mode} />
          {pr.relocate && <input type="hidden" name="pro.relocate" value="on" />}
        </Section>
        {/* Company referrals (HR / recruiter / manager) for every experienced student, one row per company worked at. */}
        {(
          <div hidden={working === "Fresher"}>
          <Section id="corporate-hr" title="Company referrals — HR / Recruiter / Manager">
            <RowsGrid<HrRow>
              prefix="chr"
              max={8}
              rows={empCompanies.map((c) => hrRows.find((h) => h.company === c) ?? { company: c })}
              onChange={setHrRows}
              locked
              empty="Add your employment history above: a referral row appears for each company."
              note="One referral contact (HR, recruiter or manager) from each company in your employment history."
              minWidth="min-w-[60rem]"
              cols={[
                { key: "company", label: "Company", fixed: true, w: "w-48" },
                { key: "role", label: "Role", list: ["HR", "Senior Recruiter", "Junior Recruiter", "Manager", "Technical Manager"], placeholder: "Pick or type (Others)", w: "w-48" },
                { key: "name", label: "Name" },
                { key: "phone", label: "Mobile", type: "tel" },
                { key: "email", label: "Email", type: "email" },
                { key: "linkedin", label: "LinkedIn Profile", placeholder: "Profile URL or NA" },
              ]}
              requireAll={working !== "Fresher"}
            />
          </Section>
          </div>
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
              required
              canRemove={canRemove}
              placeholder="New course name"
              onChange={(v) => { setCourseId(v); const m = String(courses.find((c) => c.id === v)?.duration_months ?? ""); if (m) { setMonths(m); recompute(m); } }}
            />
            <div>
              <label className="label" htmlFor="admission_date">Joining date<span className="text-red-600"> *</span></label>
              <input id="admission_date" name="admission_date" type="date" required max={todayISO()} value={joined} onChange={(e) => { setJoined(e.target.value); recompute(months, e.target.value); }} className="input" />
            </div>
            <MasterSelect name="validity_months" category="validity_months" label="Validity months" options={options.validity_months} defaultValue={months} required canRemove={canRemove} onChange={(v) => { setMonths(v); recompute(v); }} />
            <div>
              <label className="label" htmlFor="validity_end">Training expiry</label>
              <input id="validity_end" name="validity_end" type="date" value={validUntil} readOnly tabIndex={-1} title="Worked out from the joining date and validity" className="input cursor-not-allowed bg-slate-50" />
              <p className="mt-1 text-[11px] text-muted">Joining date + validity{Number(comp) > 0 ? ` + ${comp} complementary month(s)` : ""}{renewed > 0 ? ` + ${renewed} renewed month(s)` : ""}</p>
              {s.validity_end && validUntil && s.validity_end !== validUntil && <p className="mt-1 text-[11px] text-amber-700">Saved expiry was {s.validity_end} — saving sets it to {validUntil}.</p>}
            </div>
            <F label="Remarks" name="extra.admission_remarks" value={x.admission_remarks} />
            <div>
              <label className="label" htmlFor="payment_plan">Number of installments<span className="text-red-600"> *</span></label>
              <Counter id="payment_plan" name="payment_plan" label="Installments" defaultValue={Number(s.payment_plan) > 0 ? Number(s.payment_plan) : Number(planCount) || 1} unit={(n) => (n === 1 ? "installment" : "installments")} required />
            </div>
          </Grid>
          <div className="mt-4">
            <SUB>Course & batch</SUB>
            <Grid cols={4}>
              {/* Decided at admission and fixed afterwards (it drives fees, college and company links). */}
              <div>
                <span className="label">Student category</span>
                <input type="hidden" name="category" value={category} />
                <div className="input bg-slate-50 text-muted" title="Set at admission; it can't be changed later">{{ normal: "Normal Student", college: "College Student", corporate: "Corporate Student" }[category] ?? category} <span className="text-[11px]">(set at admission)</span></div>
              </div>
              {category === "college" && <QuickSelect label="College" name="college_id" value={s.college_id} kind="college" required canRemove={canRemove} placeholder="New college name" options={colleges.map((c) => [c.id, `${c.name}${c.city ? ` — ${c.city}` : ""}`] as [string, string])} />}
              {category === "corporate" && <S label="Company (sponsor)" name="client_id" value={s.client_id} options={clients.map((c) => [c.id, c.name])} required />}
              {category === "corporate" && <MasterSelect name="extra.company_designation" category="designation" label="Employee designation" options={options.designation} defaultValue={x.company_designation} canRemove={canRemove} allowOther />}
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
              <F label="Employee ID" name="co.employee_id" value={x.corporate?.employee_id} required />
              <TextAreaField id="co.tech_knowledge" label="Technical knowledge & major projects done" name="co.tech_knowledge" value={x.corporate?.tech_knowledge} required rows={2} maxLength={2000} />
              <F label="Department" name="co.department" value={x.corporate?.department} required />
              <F label="HR name" name="co.hr_name" value={x.corporate?.hr_name} required />
              <F label="HR contact" name="co.hr_contact" value={x.corporate?.hr_contact} required />
              <F label="Reporting manager" name="co.manager_name" value={x.corporate?.manager_name} required />
              <F label="Manager contact" name="co.manager_contact" value={x.corporate?.manager_contact} required />
              <F label="Corporate billing (office only)" name="co.billing" value={x.corporate?.billing} wide />
            </Grid>
          </Section>
        )}
        {slots.admission}
      </div>
    ) }] : []),

    { id: "training", content: (
      <div className="space-y-4">
        {slots.training}
        <Section id="prev-training" title="Previous training (before MasterVLSI)">
          <RowsGrid<PrevTrainingRow>
            prefix="ptr"
            max={6}
            rows={ptrRows}
            onChange={setPtrRows}
            minWidth="min-w-[70rem]"
            requireAll
            note="Every field is required for each row you add (type NA if it doesn't apply). Dates can be left blank if not applicable."
            cols={[
              { key: "trained", label: "Previously trained", options: ["Yes", "No"], w: "w-28" },
              { key: "institute", label: "Institute" },
              { key: "course", label: "Course" },
              { key: "faculty", label: "Faculty" },
              { key: "location", label: "Location" },
              { key: "from", label: "Start date", type: "date", w: "w-36", optional: true },
              { key: "to", label: "End date", type: "date", w: "w-36", optional: true },
              { key: "fee", label: "Fee paid", w: "w-28" },
              { key: "mode", label: "Mode", options: ["Online", "Offline", "Hybrid"], w: "w-28" },
              { key: "reason", label: "Reason" },
            ]}
          />
        </Section>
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

  if(staff||pendingView||tabs){
    const parts=panels.splice(0,3);
    panels.unshift({id:"personal",content:<>{parts.map(part=><div key={part.id}>{part.content}</div>)}</>});
  }
  // A save refused by the server (e.g. overlapping job dates) is shown in the tab it is about, not only beside Save All.
  const errTab = state && !state.ok ? tabOfError(state.message) : null;
  const errBox = (id: string) => errTab === id && state && !state.ok
    ? <div role="alert" className="mb-3 rounded-[9px] border border-red-200 bg-red-50 p-3 text-[13px] text-red-800">{state.message}</div>
    : null;
  const goTab = (id: string) => (tabs ? tabs.setActive(id) : (location.hash = `${id}-tab`));
  const pendingOn = pendingView;
  // Pending view: the profile tabs only (corporate details sit on Admission).
  const inPending = (id: string) => ["personal", "education", "professional"].includes(id) || (id === "admission" && s.category === "corporate");
  const pendingIntro = pendingOn ? (
    <div className="rounded-[9px] border border-[#e8a27a] bg-[#fff7f2] p-3 text-[13px] text-[#7c3a12]">
      <b>Pending details:</b> only the sections that still have something to fill are shown below. Fill them and press <b>Save All</b>.
      {fullHref && <> <a href={fullHref} className="font-medium underline">Show the full profile</a></>}
    </div>
  ) : null;
  const saveBar = (
    <div className="form-actions sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-[9px] border border-[#dce4ed] bg-white/95 p-3 backdrop-blur">
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save All"}</button>
      {state && !state.ok && (errTab && PROFILE_TAB_LABEL[errTab]
        ? <span role="alert" className="text-sm text-red-600"><b>Not saved:</b> {state.message} <button type="button" onClick={() => goTab(errTab)} className="font-medium underline">Open {PROFILE_TAB_LABEL[errTab]} →</button></span>
        : <span role="alert" className="text-sm text-red-600">{state.message}</span>)}
      {state?.ok && <span role="status" className="text-sm text-emerald-700">{state.message}</span>}
    </div>
  );

  // On the student record page the header's tab strip picks the part shown; elsewhere (student portal) the form has its own tabs.
  if (tabs) {
    const ids = panels.map((p) => p.id);
    return (
      <form ref={formRef} action={run} onSubmit={keep} data-keep-na hidden={!ids.includes(tabs.active) && !pendingOn} className="mb-4 space-y-4">
        {pendingIntro}
        {panels.map((p) => <div key={p.id} data-record-tab={pendingOn && !inPending(p.id) ? undefined : p.id} hidden={pendingOn ? !inPending(p.id) : tabs.active !== p.id}>{errBox(p.id)}{p.content}</div>)}
        <MissingNotice go={(id) => { tabs.setActive(id); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
        {saveBar}
      </form>
    );
  }
  if (pendingOn) return (
    <form ref={formRef} action={run} onSubmit={keep} data-keep-na className="space-y-4">
      {pendingIntro}
      {panels.map((p) => <div key={p.id} data-record-tab={inPending(p.id) ? p.id : undefined} hidden={!inPending(p.id)}>{errBox(p.id)}{p.content}</div>)}
      <MissingNotice go={() => window.scrollTo({ top: 0, behavior: "smooth" })} />
      {saveBar}
    </form>
  );
  return (
    <form action={run} onSubmit={keep} data-keep-na className="space-y-5" onInput={event=>{
      const input=event.target;
      if(!(input instanceof HTMLInputElement))return;
      const pair:Record<string,string>={phone:"alt_phone",email:"alt_email","extra.phone_cc":"extra.alt_cc"};
      const alt=pair[input.name];
      if(!alt)return;
      const field=input.form?.elements.namedItem(alt);
      if(field instanceof HTMLInputElement&&field.readOnly)field.value=input.value;
    }}>
      <FormTabs tabs={panels.map((p) => ({ id: `${p.id}-tab`, label: (!staff && studentLabels[p.id]) || PROFILE_TAB_LABEL[p.id], content: <>{errBox(p.id)}{p.content}</> }))} />
      <MissingNotice go={(id) => { location.hash = `${id}-tab`; window.scrollTo({ top: 0, behavior: "smooth" }); }} />
      {saveBar}
    </form>
  );
}
