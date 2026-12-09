"use client";

import { ADMISSION_COMMISSION } from "@/lib/types-incentives";
import { useMemo, useState } from "react";
import { FormActions, FormGrid, FormGroup, FormSection, SelectField, TextField } from "@/components/form-sections";
import { PhoneField, WhatsAppField } from "@/components/whatsapp-field";
import { FormTabs, ShowOnFormTab } from "@/components/form-tabs";
import { QuickSelect } from "@/components/quick-select";
import { inr, todayISO } from "@/lib/format";
import type {
  Branch,
  Client,
  College, Batch, Course, Vendor } from "@/lib/types";
import { createStudentAction } from "../../actions";
import { CollegeLite, CorporateLite } from "./org-lite";
import { Counter } from "@/components/counter-field";
import { isNextSignal, submitKeeping } from "@/lib/keep-form";

export type AdmissionDefaults = {
  enquiry_id?: string; lead_id?: string; source?: string; full_name?: string; email?: string; phone?: string; city?: string; course_code?: string;
  /** From a lead's "Admission Conversion": category, joining date, fee and who handled it. */
  category?: "normal" | "college" | "corporate"; admission_date?: string; total_fee?: number; counsellor_id?: string;
};

export function AdmissionForm({ courses, batches, vendors, defaults = {}, branches = [], colleges = [], clients = [], kacha = false, canRemove = false, hrStaff = [], meStaffId }: {
  courses: Course[]; batches: Batch[]; vendors: Vendor[]; defaults?: AdmissionDefaults;
  branches?: Branch[]; colleges?: College[]; clients?: Client[]; kacha?: boolean; designations?: string[]; canRemove?: boolean; hrStaff?: { id: string; full_name: string }[]; meStaffId?: string;
}) {
  const [category, setCategory] = useState<"normal" | "college" | "corporate">(defaults.category ?? "normal");
  const [saveErr, setSaveErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [courseId, setCourseId] = useState(courses.find((c) => c.code === defaults.course_code)?.id ?? courses[0]?.id ?? "");
  const course = courses.find((c) => c.id === courseId);
  const [fee, setFee] = useState(defaults.total_fee || course?.fee || 0);
  const parents = vendors.filter((v) => !v.parent_id);
  const [alloc, setAlloc] = useState(() =>
    parents.slice(0, 2).map((v, i) => ({ vendor: v.id, sub: "", amount: i === 0 ? Math.round((fee * 2) / 3) : fee - Math.round((fee * 2) / 3), n: i === 0 ? 3 : 2 })),
  );
  const allocated = alloc.reduce((a, x) => a + Number(x.amount || 0), 0);
  const courseBatches = useMemo(() => batches.filter((b) => b.course_id === courseId), [batches, courseId]);

  function changeCourse(id: string) {
    setCourseId(id);
    const f = courses.find((c) => c.id === id)?.fee ?? 0;
    setFee(f);
    setAlloc((a) => a.map((x, i) => ({ ...x, amount: i === 0 ? Math.round((f * 2) / 3) : f - Math.round((f * 2) / 3) })));
  }

  const feeNote = (
    <span className={allocated === fee ? "text-sm text-emerald-700" : "text-sm text-brand"}>
      Allocated {inr(allocated)} of {inr(fee)} {allocated !== fee && "— allocations should add up to the total fee"}
    </span>
  );
  const setRow = (i: number, patch: Partial<(typeof alloc)[number]>) => setAlloc((s) => s.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  return (
    <form action={createStudentAction as (fd: FormData) => Promise<void>} onSubmit={(e) => submitKeeping(e, async (fd) => {
      setSaveErr(""); setSaving(true);
      try { const r = await createStudentAction(fd); if (r?.error) setSaveErr(r.error); } catch (err) {
        if (isNextSignal(err)) throw err;
        setSaveErr("The admission was not created — the server took too long or a detail is missing. Everything you typed is still here; please check it and press Create admission again.");
      } finally { setSaving(false); }
    })}>
      {defaults.enquiry_id && <input type="hidden" name="enquiry_id" value={defaults.enquiry_id} />}
      {defaults.lead_id && <input type="hidden" name="lead_id" value={defaults.lead_id} />}
      <FormTabs
        sequential
        tabs={[
          {
            id: "adm-category",
            label: "Student Category",
            content: (
              <div className="space-y-4">
                <FormSection title={<>Student category<span className="text-red-600"> *</span></>}>
                  <FormGroup title="Category" first>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {([["normal", "Normal student", "Retail / individual: direct admission, individual fee, regular batches"], ["college", "College student", "Through college / TPO: MoU & campus drives, batch-wise training"], ["corporate", "Corporate student", "Company-sponsored training: corporate batch, company-wise billing"]] as const).map(([k, t, d]) => (
                        <label key={k} className={`cursor-pointer rounded-[9px] border p-3 ${category === k ? "border-brand bg-brand-soft" : "border-[#dce4ed]"}`}>
                          <input type="radio" name="category" value={k} checked={category === k} onChange={() => setCategory(k)} className="mr-2" />
                          <span className="font-medium text-navy">{t}</span>
                          <div className="mt-1 text-xs text-muted">{d}</div>
                        </label>
                      ))}
                    </div>
                  </FormGroup>
                  <FormGroup title="Branch">
                    <FormGrid cols={3}>
                      <QuickSelect label="Branch / domain" name="branch_id" value={branches[0]?.id ?? ""} blank="—" kind="branch" placeholder="New branch name"
                        options={branches.filter((b) => b.company === "mastervlsi").map((b) => [b.id, `${b.name}${b.domain ? ` · ${b.domain}` : ""}`] as [string, string])} />
                    </FormGrid>
                  </FormGroup>
                </FormSection>
                {category !== "corporate" && <CollegeLite key={category} colleges={colleges} college={category === "college"} />}
                {category === "corporate" && <CorporateLite clients={clients} />}
              </div>
            ),
          },
          {
            id: "adm-personal",
            label: "Personal Information",
            content: (
              <FormSection title="Personal information">
                <FormGroup title="Basic information" first>
                  <FormGrid cols={4}>
                    <TextField label="Full name" name="full_name" required value={defaults.full_name} wide />
                    <SelectField label="Gender" name="gender" options={["Female", "Male", "Other"]} />
                    <TextField label="Date of birth" name="dob" type="date" />
                    <TextField label="Languages known" name="languages" placeholder="English, Hindi, Kannada" wide />
                  </FormGrid>
                </FormGroup>
              </FormSection>
            ),
          },
          {
            id: "adm-contact",
            label: "Contact Details",
            content: (
              <FormSection title="Contact details">
                <FormGroup title="Phone, email & location" first>
                  <FormGrid cols={5}>
                    <TextField label="Email" name="email" type="email" value={defaults.email} />
                    <TextField label={<span className="inline-flex h-[1lh] items-center gap-1.5 align-top"><LinkedInIcon />LinkedIn Profile</span>} name="linkedin" inputMode="url" placeholder="linkedin.com/in/…" />
                    <PhoneField label="Mobile" name="phone" ccName="extra.phone_cc" value={defaults.phone} />
                    <TextField label="City" name="city" value={defaults.city} />
                    <TextField label="State" name="state" />
                    <WhatsAppField className="col-span-full" />
                  </FormGrid>
                </FormGroup>
              </FormSection>
            ),
          },
          {
            id: "adm-course",
            label: "Course & Admission",
            content: (
              <FormSection title="Course & admission">
                <FormGroup title="Course" first>
                  <FormGrid cols={4}>
                    <QuickSelect className="sm:col-span-2" label="Course" required name="course_id" value={courseId} blank={false} kind="course" placeholder="New course name"
                      options={courses.map((c) => [c.id, category === "corporate" ? c.name : `${c.name} — ${inr(c.fee)}`] as [string, string])} onChange={changeCourse} />
                    <QuickSelect key={courseId} label="Batch" name="batch_id" blank="—" kind="batch" courseId={courseId || undefined} placeholder="New batch name" options={courseBatches.map((b) => [b.id, b.name] as [string, string])} canRemove={canRemove} />
                    <SelectField label="Training mode" name="training_mode" value="hybrid" options={[["online", "Online (Zoom + recordings)"], ["offline", "Offline (biometric)"], ["hybrid", "Hybrid"]]} />
                    <TextField label="Admission date" name="admission_date" type="date" value={defaults.admission_date || todayISO()} max={todayISO()} />
                    {/* Corporate students are billed company-wise: no fee or fee split on their admission. */}
                    {category === "corporate" ? <input type="hidden" name="total_fee" value="0" /> : (
                      <div>
                        <label className="label" htmlFor="adm-total-fee">Total fee (₹)</label>
                        <input id="adm-total-fee" name="total_fee" type="number" value={fee} onChange={(e) => setFee(Number(e.target.value))} className="input" />
                      </div>
                    )}
                  </FormGrid>
                  <p className="mt-2 text-xs text-muted">
                    Validity: {course ? `${course.duration_months} months compulsory${(course.validity_months ?? course.duration_months) > course.duration_months ? ` + ${(course.validity_months ?? course.duration_months) - course.duration_months} months complimentary (for good conduct; can be cancelled)` : ""}` : "—"} from admission. Expiry reminders go out 30, 15, 7 and 1 day before.
                  </p>
                </FormGroup>
                <FormGroup title="Source & counsellor">
                  <FormGrid cols={4}>
                    <QuickSelect label="Lead source" name="lead_source" value={defaults.source} blank={false} placeholder="New lead source" options={[...new Set([...(defaults.source ? [defaults.source] : []), "Website", "WhatsApp", "Google", "Instagram", "LinkedIn", "Referral", "Walk-in", "College / TPO"])].map((x) => [x, x] as [string, string])} canRemove={canRemove} />
                    <TextField label="Referred by" name="referred_by" data-optional="" placeholder="Optional" />
                    <QuickSelect label="Admitted by (HR / counsellor)" name="counsellor_id" value={defaults.counsellor_id ?? meStaffId ?? ""} blank="—" kind="staff" placeholder="Full name of the staff member" options={hrStaff.map((h) => [h.id, h.full_name] as [string, string])} canRemove={canRemove} />
                    {defaults.lead_id ? (
                      <p className="self-end text-[11px] text-muted">Commission for this lead is credited automatically to the HR it is assigned to (Lead → Interested → Visited → Admission).</p>
                    ) : (
                      <SelectField id="commission_type" label="HR commission" name="commission_type" value="admission_individual" options={ADMISSION_COMMISSION.map(([v, l]) => [v, l] as const)} />
                    )}
                  </FormGrid>
                </FormGroup>
              </FormSection>
            ),
          },
          ...(category === "corporate" ? [] : [{
            id: "adm-fees",
            label: "Fee Split",
            content: (
              <FormSection title="Fee split — vendors, sub-vendors & installments">
                <FormGroup title="Vendor allocations" first>
                  <div className="overflow-x-auto">
                    <table className="grid-edit min-w-[40rem]">
                      <thead>
                        <tr>
                          <th className="w-20">#</th>
                          <th>Vendor</th>
                          <th>Paid via sub-vendor</th>
                          <th className="w-36">Allocation (₹)</th>
                          {kacha && <th className="w-40">Account</th>}
                          <th className="w-28">Installments</th>
                        </tr>
                      </thead>
                      <tbody>
                        {alloc.map((a, i) => (
                          <tr key={i}>
                            <td className="px-2 font-medium text-[#23354b]">Vendor {i + 1}</td>
                            <td>
                              <select id={`alloc-vendor-${i}`} name={`alloc_vendor_${i}`} aria-label={`Vendor ${i + 1}`} value={a.vendor} onChange={(e) => setRow(i, { vendor: e.target.value, sub: "" })} className="input">
                                {parents.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                              </select>
                            </td>
                            <td>
                              <select id={`alloc-sub-${i}`} name={`alloc_sub_${i}`} data-optional="" aria-label={`Paid via sub-vendor ${i + 1}`} value={a.sub} onChange={(e) => setRow(i, { sub: e.target.value })} className="input">
                                <option value="">Direct</option>
                                {vendors.filter((v) => v.parent_id === a.vendor).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                              </select>
                            </td>
                            <td>
                              <input id={`alloc-amount-${i}`} name={`alloc_amount_${i}`} aria-label={`Allocation ${i + 1} (₹)`} type="number" value={a.amount} onChange={(e) => setRow(i, { amount: Number(e.target.value) })} className="input tabular-nums" />
                            </td>
                            {kacha && (
                              <td>
                                <select name={`alloc_account_${i}`} aria-label={`Account ${i + 1}`} defaultValue="paka" className="input">
                                  <option value="paka">Paka (institute)</option>
                                  <option value="kacha">Kacha (other)</option>
                                </select>
                              </td>
                            )}
                            <td>
                              <Counter id={`alloc-n-${i}`} name={`alloc_n_${i}`} label={`Installments ${i + 1}`} value={a.n} onChange={(n) => setRow(i, { n })} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-2">{feeNote}</p>
                </FormGroup>
              </FormSection>
            ),
          }]),
        ]}
      />
      <FormActions note={category === "corporate" ? <span className="text-sm text-muted">Corporate student — billed company-wise, no fee split.</span> : feeNote} className="sticky bottom-0 z-10 rounded-[9px] border border-[#dce4ed] bg-white/95 p-3 backdrop-blur">
        {/* Steps go in order: Create admission appears on the last step only. */}
        <ShowOnFormTab tab={category === "corporate" ? "adm-course" : "adm-fees"}>
          <button className="btn-primary" disabled={(category !== "corporate" && allocated !== fee) || saving}>{saving ? "Creating…" : "Create admission"}</button>
        </ShowOnFormTab>
        {saveErr && <p role="alert" className="text-[12px] text-brand">{saveErr}</p>}
      </FormActions>
    </form>
  );
}

/** LinkedIn's blue "in" mark, shown before the LinkedIn Profile label. */
function LinkedInIcon() {
  return (
    <svg viewBox="0 0 24 24" className="-my-1 size-4 shrink-0" aria-hidden>
      <rect width="24" height="24" rx="4" fill="#0A66C2" />
      <path fill="#fff" d="M7.1 9.6h2.6V18H7.1zM8.4 5.6a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM11.4 9.6h2.5v1.15h.04c.35-.66 1.2-1.36 2.47-1.36 2.64 0 3.13 1.74 3.13 4V18h-2.6v-4.1c0-.98-.02-2.24-1.37-2.24-1.37 0-1.58 1.07-1.58 2.17V18h-2.6z" />
    </svg>
  );
}
