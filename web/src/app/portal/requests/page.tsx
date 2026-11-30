import { Flash } from "@/components/student360";
import { FormActions, FormGrid, FormGroup, FormSection, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { Badge, Card, PageHeader } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { requireStudent } from "@/lib/session";
import { getStudent360 } from "@/lib/student360";
import { CERTIFICATE_TYPES, REQUEST_KINDS, REQUEST_TONE, requestKindLabel } from "@/lib/types";
import { submitCollegeContactAction, submitRequestAction } from "../actions-360";

export const metadata = { title: "Requests & support" };

export default async function PortalRequests({ searchParams }: PageProps<"/portal/requests">) {
  const sp = await searchParams;
  const s = await requireStudent();
  const d = await getStudent360(s.studentId);
  if (!d) return <p>Profile not found.</p>;
  const kind = typeof sp.kind === "string" && REQUEST_KINDS.some(([k]) => k === sp.kind) ? sp.kind : "support";

  return (
    <>
      <PageHeader title="Requests & Support" subtitle="Certificate applications, validity extensions, support tickets and feedback — tracked until the office closes them." />
      <Flash sp={sp} />
      <div className="grid gap-5 lg:grid-cols-[1fr_1.4fr]">
        <FormSection title="New request" className="self-start">
          <nav className="mb-3 flex flex-wrap gap-1 rounded-[9px] bg-[#182a40] p-1.5" aria-label="Request type">
            {REQUEST_KINDS.map(([k, l]) => (
              <a key={k} href={`/portal/requests?kind=${k}`} aria-current={k === kind ? "page" : undefined} className={`rounded-[6px] px-2.5 py-1 text-[12px] whitespace-nowrap ${k === kind ? "bg-[#e1ebf5] font-medium text-[#20354b]" : "text-white hover:bg-white/10"}`}>{l}</a>
            ))}
          </nav>
          <form action={submitRequestAction}>
            <input type="hidden" name="kind" value={kind} />
            <FormGrid cols={1}>
              {kind === "certificate" && (
                <SelectField label="Certificate" name="cert_type" id="cert_type">{CERTIFICATE_TYPES.map((c) => <option key={c}>{c}</option>)}</SelectField>
              )}
              {kind === "validity_extension" ? (
                <SelectField label="Extend by" name="months" id="months" hint={`Current validity: ${fmtDate(d.p.student.validity_end)}. Approved extensions restore your training access.`}>
                  {[1, 2, 3, 6].map((m) => <option key={m} value={m}>{m} month{m > 1 ? "s" : ""}</option>)}
                </SelectField>
              ) : (
                <TextField label="Subject" name="subject" id="subject" required={kind !== "certificate"} placeholder={kind === "certificate" ? "Optional" : "Short summary"} />
              )}
              <TextAreaField label="Details" name="details" id="details" rows={4} />
            </FormGrid>
            <FormActions>
              <button className="btn-primary">Send {requestKindLabel(kind).toLowerCase()}</button>
            </FormActions>
          </form>
        </FormSection>
        <Card title={`Request tracker (${d.requests.length})`} bodyClass="p-0 overflow-x-auto">
          <table className="table">
            <thead><tr><th>Raised</th><th>Type</th><th>Subject</th><th>Status</th><th>Office response</th></tr></thead>
            <tbody>
              {d.requests.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{fmtDate(r.created_at)}</td>
                  <td className="text-xs">{requestKindLabel(r.kind)}</td>
                  <td className="font-medium">{r.subject}</td>
                  <td><Badge tone={REQUEST_TONE[r.status]}>{r.status.replace("_", " ")}</Badge></td>
                  <td className="text-xs">{r.response ?? "—"}</td>
                </tr>
              ))}
              {!d.requests.length && <tr><td colSpan={5} className="text-center text-muted">No requests yet.</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>
      <FormSection title="Share your college's TPO / HOD contact" className="mt-5">
        <form action={submitCollegeContactAction}>
          <FormGroup title="College" first>
            <FormGrid cols={3}>
              <TextField label="College" name="college_name" id="college_name" required wide />
              <TextField label="City" name="city" id="c_city" />
            </FormGrid>
          </FormGroup>
          <FormGroup title="Contact person">
            <FormGrid cols={4}>
              <TextField label="Contact person" name="contact_name" id="contact_name" required />
              <SelectField label="Designation" name="designation" id="designation" options={["TPO", "HOD", "Principal", "Faculty"]} />
              <TextField label="Mobile" name="phone" id="c_phone" type="tel" required />
              <TextField label="Department" name="department" id="department" placeholder="e.g. ECE" />
            </FormGrid>
          </FormGroup>
          <FormActions><button className="btn-primary">Share contact</button></FormActions>
        </form>
      </FormSection>
    </>
  );
}
