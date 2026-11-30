import { Lock } from "lucide-react";
import { Flash } from "@/components/student360";
import { CheckField, FormActions, FormGrid, FormSection, RecordHeader, TextAreaField, TextField } from "@/components/form-sections";
import { FormTabs } from "@/components/form-tabs";
import { Badge, PageHeader } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { requireStudent } from "@/lib/session";
import { getStudent360, isAlumni } from "@/lib/student360";
import { ALUMNI_PARTICIPATION } from "@/lib/types";
import { saveAlumniAction } from "../actions-360";

export const metadata = { title: "Alumni profile" };

export default async function PortalAlumni({ searchParams }: PageProps<"/portal/alumni">) {
  const sp = await searchParams;
  const s = await requireStudent();
  const d = await getStudent360(s.studentId);
  if (!d) return <p>Profile not found.</p>;
  const st = d.p.student;
  if (!isAlumni(st))
    return (
      <>
        <PageHeader title="Alumni Profile" />
        <div className="flex items-center gap-3 rounded-[9px] border border-[#dce4ed] bg-white p-5 text-sm text-muted shadow-sm">
          <Lock size={18} /> The Alumni Profile opens after your training validity ends ({fmtDate(st.validity_end)}).
        </div>
      </>
    );
  const a = st.extra?.alumni ?? {};
  const placed = st.extra?.placement;
  const F = (name: string, label: string, value?: string, type = "text") => <TextField label={label} name={name} id={name} type={type} value={value} />;

  return (
    <>
      <PageHeader title="Alumni Profile" subtitle={`Your training validity ended on ${fmtDate(st.validity_end)}. Stay connected with MasterVLSI — your Student ID ${st.enrollment_no} stays the same.`} />
      {sp.first && !a.updated_at && <div role="status" className="mb-4 rounded-[5px] border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">Welcome to the MasterVLSI alumni network! Please take a minute to update your career details.</div>}
      <Flash sp={sp} />
      <RecordHeader name={st.full_name} code={st.enrollment_no} status={<Badge tone="green">Alumni</Badge>} />
      <form action={saveAlumniAction}>
        <FormTabs
          tabs={[
            { id: "alumni-career", label: "Career Information", content: (
              <FormSection title="Career information">
                <FormGrid cols={3}>
                  {F("company", "Current company", a.company ?? placed?.company)}
                  {F("designation", "Designation", a.designation ?? placed?.designation)}
                  {F("location", "Job location", a.location ?? placed?.location)}
                  {F("package", "Package (CTC)", a.package ?? placed?.package)}
                  {F("since", "Working here since", a.since ?? placed?.doj, "date")}
                  {F("linkedin", "LinkedIn", a.linkedin ?? st.linkedin ?? undefined, "url")}
                </FormGrid>
              </FormSection>
            ) },
            { id: "alumni-changes", label: "Company Changes", content: (
              <FormSection title="Company changes">
                <div className="overflow-x-auto">
                  <table className="grid-edit min-w-[32rem]">
                    <thead><tr><th className="w-10">#</th><th>Previous company</th><th>Designation</th><th>From</th></tr></thead>
                    <tbody>
                      {[0, 1, 2].map((i) => (
                        <tr key={i}>
                          <td className="px-2 text-center text-muted tabular-nums">{i + 1}</td>
                          <td><input name={`chg.${i}.company`} defaultValue={a.changes?.[i]?.company ?? ""} placeholder="Previous company" aria-label={`Previous company ${i + 1}`} className="input" /></td>
                          <td><input name={`chg.${i}.designation`} defaultValue={a.changes?.[i]?.designation ?? ""} placeholder="Designation" aria-label={`Designation ${i + 1}`} className="input" /></td>
                          <td><input name={`chg.${i}.from`} type="month" defaultValue={a.changes?.[i]?.from ?? ""} aria-label={`From ${i + 1}`} className="input" /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </FormSection>
            ) },
            { id: "alumni-hiring", label: "Hiring References", content: (
              <FormSection title="Hiring references">
                <FormGrid cols={1}>
                  <TextAreaField label="Openings at your company you can refer MasterVLSI students to" name="hiring" id="hiring" rows={4} value={a.hiring} />
                </FormGrid>
              </FormSection>
            ) },
            { id: "alumni-participation", label: "Alumni Participation", content: (
              <FormSection title="Alumni participation">
                <FormGrid cols={3}>
                  {ALUMNI_PARTICIPATION.map((p) => (
                    <CheckField key={p} label={p} name="participation" value={p} checked={a.participation?.includes(p)} inline />
                  ))}
                </FormGrid>
              </FormSection>
            ) },
          ]}
        />
        <FormActions className="rounded-[9px] border border-[#dce4ed] bg-white p-3" note={a.updated_at ? `Last updated ${fmtDate(a.updated_at)}` : undefined}>
          <button className="btn-primary">Save alumni profile</button>
        </FormActions>
      </form>
    </>
  );
}
