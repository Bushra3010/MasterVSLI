import { BookOpen, Building2, FileSignature, GitBranch, Plug, ScrollText, UserRound } from "lucide-react";
import { FormActions, FormGrid, FormGroup, RecordEditor, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { fmtDate } from "@/lib/format";
import { getRepo } from "@/lib/server";
import type { Branch, CompanyProfile, Consent, TermsDoc } from "@/lib/types";
import { DEFAULT_GENERAL_TERMS, DEFAULT_PLACEMENT_TERMS } from "@/lib/store/seed-crm";
import { deleteRowAction, saveCompanyProfileAction, saveRowAction, saveTermsAction } from "../crm-actions";
import Link from "@/components/link";
import { Badge, Card, PageHeader } from "@/components/ui";
import { Flash } from "@/components/student360";
import { BRANDING, brandingImages, type BrandingName } from "@/lib/branding";
import { getSession, isAdmin, isSuperAdmin } from "@/lib/session";
import { HOLD_PCT_CHOICES, placementSettings } from "@/lib/student-rules";
import { savePlacementSettingsAction } from "../students/rules-actions";
import { removeBrandingAction, uploadBrandingAction } from "./branding-actions";
import { Connections } from "./connections";
import { testResetEmailAction } from "./email-test-actions";

export const metadata = { title: "Settings" };

const COMPANIES = [["mastervlsi", "MasterVLSI"], ["enrich", "Enrich Silicon"]] as const;

const INTEGRATIONS: { name: string; use: string; env: string[]; hook?: string }[] = [
  { name: "Zoom", use: "Live-class attendance", env: ["ZOOM_WEBHOOK_SECRET"], hook: "/api/webhooks/zoom" },
  { name: "TeamViewer", use: "Recorded-class access & duration", env: ["TEAMVIEWER_API_KEY"], hook: "/api/webhooks/teamviewer" },
  { name: "Biometric device", use: "Offline classroom attendance", env: ["BIOMETRIC_API_KEY"], hook: "/api/webhooks/biometric" },
  { name: "Google Sheets", use: "Placement applicants, one sheet per drive", env: ["GOOGLE_SERVICE_ACCOUNT_JSON", "GOOGLE_SHEET_ID"] },
  { name: "Email (Resend)", use: "Expiry reminders and email broadcasts", env: ["RESEND_API_KEY", "NOTIFY_FROM"] },
  { name: "WhatsApp Cloud API", use: "WhatsApp broadcasts", env: ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID"] },
  { name: "Razorpay", use: "Online fee payments (UPI, GPay, PhonePe, card)", env: ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"], hook: "/api/webhooks/razorpay" },
  { name: "UPI (direct)", use: "UPI QR for fee payments, confirmed by staff", env: ["UPI_VPA"] },
  { name: "Website", use: "Admission enquiries from your website", env: ["WEBSITE_ORIGIN"], hook: "/api/public/admission · /apply" },
  { name: "SMS (Twilio or Fast2SMS)", use: "Fee reminders & alerts by SMS", env: ["TWILIO_SID", "TWILIO_TOKEN", "TWILIO_FROM"] },
  { name: "Daily cron", use: "Validity reminders & auto-expiry", env: ["CRON_SECRET"], hook: "/api/cron/expiry" },
  { name: "Supabase service role", use: "Student portal logins, webhooks", env: ["SUPABASE_SERVICE_ROLE_KEY"] },
];

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const sp = await searchParams;
  const has = (k: string) => Boolean(process.env[k]);
  const session = await getSession();
  const admin = isAdmin(session);
  const superAdmin = isSuperAdmin(session);
  const rule = await placementSettings();
  const brand = admin ? await brandingImages() : {};
  const repo = await getRepo();
  const [branches, terms, consents, students] = await Promise.all([
    repo.list<Branch>("branches", { order: { column: "name" } }),
    repo.list<TermsDoc>("terms", { order: { column: "version", ascending: false } }),
    repo.list<Consent>("consents", { order: { column: "accepted_at", ascending: false }, limit: 30 }),
    repo.students(),
  ]);
  const sname = new Map(students.map((x) => [x.id, `${x.full_name} (${x.enrollment_no})`]));
  const profiles = await repo.list<CompanyProfile>("company_profiles");
  const active = (k: "general" | "placement") => terms.find((t) => t.kind === k && t.active);
  return (
    <>
      <PageHeader title="Settings & Terms" subtitle="Integration status. Courses, vendors and staff now live in their own modules." />
      <Flash sp={sp} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        {[
          { href: "/courses", label: "Courses & batches", icon: BookOpen },
          { href: "/vendors", label: "Vendors & sub-vendors", icon: Building2 },
          { href: "/hr", label: "Staff & HR", icon: UserRound },
        ].map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="flex items-center gap-2 rounded-xl border border-line bg-white p-4 text-sm font-medium shadow-sm hover:border-navy">
            <Icon size={18} className="text-brand" /> {label} →
          </Link>
        ))}
      </div>
      {superAdmin && (
        <Card title="Placement fee rule (default for every student)" icon={<ScrollText size={15} />} className="mb-5" bodyClass="p-4">
          <form action={savePlacementSettingsAction} id="placement-rule">
            <FormGrid cols={3}>
              <TextField label="Placement opens at (% of course fee paid)" name="unlock_pct" type="number" min={0} max={100} value={rule.unlock_pct} required />
              <SelectField label="Then hold the profile if below" name="hold_pct" value={String(rule.hold_pct)} options={HOLD_PCT_CHOICES.map((p) => [String(p), `${p}%`] as const)} required />
              <TextField label="…this many days after placement opens" name="hold_days" type="number" min={1} max={365} value={rule.hold_days} required />
            </FormGrid>
            <p className="mt-2 text-[11px] text-muted">Until the fee paid reaches the opening %, the student can&apos;t see drives or join the placement group. After it opens, the profile goes on hold if the hold level isn&apos;t reached in time, and comes off hold by itself once it is. Each student&apos;s record can override this.{rule.updated_by ? ` Last changed by ${rule.updated_by}.` : ""}</p>
            <FormActions><button className="btn-primary">Save placement rule</button></FormActions>
          </form>
        </Card>
      )}
      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        <Card title="Branches / domains" icon={<GitBranch size={15} />}>
          {branches.map((b) => (
            <RecordEditor key={b.id} title={b.name} meta={[b.city, b.domain, b.company === "enrich" ? "Enrich Silicon" : "MasterVLSI"].filter(Boolean).join(" · ")}>
              <form action={saveRowAction.bind(null, "branches")}>
                <input type="hidden" name="id" value={b.id} />
                <FormGrid cols={2}>
                  <TextField label="Branch name" name="name" value={b.name} required />
                  <TextField label="City" name="city" value={b.city} />
                  <TextField label="Domain / specialisation" name="domain" value={b.domain} />
                  <SelectField label="Company" name="company" value={b.company} options={COMPANIES} />
                </FormGrid>
                <FormActions>
                  <button className="btn-primary">Save</button>
                  <button formAction={deleteRowAction.bind(null, "branches", b.id)} className="btn-ghost order-first mr-auto text-muted hover:text-brand">Delete</button>
                </FormActions>
              </form>
            </RecordEditor>
          ))}
          <form action={saveRowAction.bind(null, "branches")} className={branches.length ? "mt-4 border-t border-line pt-3" : undefined}>
            <FormGroup title="Add branch" first>
              <FormGrid cols={2}>
                <TextField label="Branch name" name="name" required placeholder="e.g. Pune" />
                <TextField label="City" name="city" />
                <TextField label="Domain" name="domain" />
                <SelectField label="Company" name="company" options={COMPANIES} />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">+ Add</button></FormActions>
          </form>
        </Card>
        <Card title="Consent records (latest)" icon={<ScrollText size={15} />} bodyClass="p-0 overflow-x-auto max-h-80">
          <table className="table">
            <thead><tr><th>Consent ID</th><th>Student</th><th>Terms</th><th>Accepted</th></tr></thead>
            <tbody>
              {consents.map((c) => <tr key={c.id}><td className="font-mono text-[11px]">{c.consent_no}</td><td>{sname.get(c.student_id)}</td><td className="capitalize">{c.kind} v{c.version}</td><td className="whitespace-nowrap text-xs">{new Date(c.accepted_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</td></tr>)}
              {!consents.length && <tr><td colSpan={4} className="text-center text-muted">No acceptances yet.</td></tr>}
            </tbody>
          </table>
        </Card>
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        {(["general", "placement"] as const).map((k) => {
          const t = active(k);
          return (
            <Card key={k} title={k === "general" ? "MasterVLSI Terms & Conditions" : "Placement Terms & Conditions (agreement)"} icon={<ScrollText size={15} />}>
              <form action={saveTermsAction.bind(null, k)}>
                <FormGrid cols={1}>
                  <TextField label="Title" name="title" value={t?.title ?? (k === "general" ? "MasterVLSI Terms & Conditions" : "MasterVLSI Placement Terms & Conditions")} placeholder="Title" />
                  <TextAreaField label="Terms" name="items" rows={12} className="font-mono text-xs" value={(t?.items ?? (k === "general" ? DEFAULT_GENERAL_TERMS : DEFAULT_PLACEMENT_TERMS)).map((i, n) => `${n + 1}. ${i.title}\n${i.body}`).join("\n\n")} hint={<>One term per block: first line = heading, next line(s) = text, blank line between terms. Saving publishes version {(t?.version ?? 0) + 1}; students must accept again.</>} />
                </FormGrid>
                <FormActions><button className="btn-primary">Publish</button></FormActions>
              </form>
              {t ? <p className="mt-2 text-[11px] text-muted">Live: version {t.version} · {t.items.length} terms · published {fmtDate(t.created_at)}</p> : <p className="mt-2 text-[11px] text-amber-700">Not published yet — the default wording is pre-filled. Review it and press Publish to switch this on for students.</p>}
            </Card>
          );
        })}
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        {(["mastervlsi", "enrich"] as const).map((k) => {
          const p = profiles.find((x) => x.company === k);
          return (
            <Card key={k} title={`${k === "enrich" ? "Enrich Silicon" : "MasterVLSI"} – legal & bank details (used on invoices)`} icon={<Building2 size={15} />}>
              <form action={saveCompanyProfileAction}>
                <input type="hidden" name="company" value={k} />
                <FormGroup title="Legal & contact" first>
                  <FormGrid cols={2}>
                    {([["legal_name", "Legal name"], ["gstin", "GSTIN"], ["pan", "PAN"], ["email", "Billing email"], ["phone", "Phone"]] as const).map(([f, l]) => (
                      <TextField key={f} label={l} name={f} value={(p?.[f] as string) ?? ""} />
                    ))}
                    <TextField label="Address" name="address" value={p?.address ?? ""} wide />
                  </FormGrid>
                </FormGroup>
                <FormGroup title="Bank details">
                  <FormGrid cols={2}>
                    {([["bank_name", "Bank"], ["bank_account", "Account no."], ["bank_ifsc", "IFSC"]] as const).map(([f, l]) => (
                      <TextField key={f} label={l} name={f} value={(p?.[f] as string) ?? ""} />
                    ))}
                  </FormGrid>
                </FormGroup>
                <FormActions><button className="btn-primary">Save</button></FormActions>
              </form>
            </Card>
          );
        })}
      </div>

      {admin && <Connections />}

      {admin && (
        <div id="branding" className="mb-5 scroll-mt-20">
          <Card title="Certificates & letters – seal and signature" icon={<FileSignature size={15} />}>
            <p className="mb-3 text-xs text-muted">Printed at the bottom of every certificate and letter, above “Authorised Signatory”. PNG or JPG, 1 MB or smaller — a transparent PNG looks best. The MasterVLSI seal prints by default; upload a seal only to replace it. With no signature, documents keep a blank signature line.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {(Object.keys(BRANDING) as BrandingName[]).map((n) => (
                <div key={n} className="rounded-xl border border-line p-3">
                  <div className="mb-2 text-sm font-medium">{BRANDING[n]}{n === "seal" && !brand[n] && <span className="ml-1 text-xs font-normal text-muted">(default)</span>}</div>
                  <div className="mb-3 grid h-32 place-items-center rounded-lg border border-dashed border-line bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#fff_0%_50%)] bg-[length:16px_16px]">
                    {brand[n] ? (
                      // eslint-disable-next-line @next/next/no-img-element -- uploaded image served by our own route
                      <img src={brand[n]} alt={`${BRANDING[n]} preview`} className="max-h-28 max-w-full object-contain" />
                    ) : n === "seal" ? (
                      // eslint-disable-next-line @next/next/no-img-element -- the default seal from /public
                      <img src="/certificate-logo.png" alt="MasterVLSI seal (default)" className="max-h-28 max-w-full object-contain" />
                    ) : (
                      <span className="text-xs text-muted">Not uploaded</span>
                    )}
                  </div>
                  <form action={uploadBrandingAction.bind(null, n)} className="flex flex-wrap items-center gap-2">
                    <input type="file" name="file" accept="image/png,image/jpeg" required className="min-w-0 flex-1 text-xs" aria-label={`${BRANDING[n]} image file`} />
                    <button className="btn-primary">{brand[n] ? "Replace" : "Upload"}</button>
                    {brand[n] && <button formAction={removeBrandingAction.bind(null, n)} formNoValidate className="btn-ghost text-muted hover:text-brand">Remove</button>}
                  </form>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      <Card title="Integrations" icon={<Plug size={15} />} bodyClass="p-0 overflow-x-auto">
        <table className="table">
          <thead><tr><th>Integration</th><th>Used for</th><th>Server secrets</th><th>Endpoint</th><th>Status</th></tr></thead>
          <tbody>
            {INTEGRATIONS.map((i) => {
              const ok = i.env.every(has);
              return (
                <tr key={i.name}>
                  <td className="font-medium">{i.name}</td>
                  <td className="text-sm text-muted">{i.use}</td>
                  <td className="font-mono text-[11px]">{i.env.map((e) => <div key={e} className={has(e) ? "text-emerald-700" : "text-muted"}>{e}</div>)}</td>
                  <td className="font-mono text-[11px]">{i.hook ?? "—"}</td>
                  <td>{ok ? <Badge tone="green">Configured</Badge> : <Badge tone="amber">Not set</Badge>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="border-t border-line px-4 py-2 text-xs text-muted">
          Secrets are added on the Cloudflare Worker (<code>wrangler secret put NAME</code>) and are never shown here.
        </p>
      </Card>
      {admin && (
        <Card title="Test the password-reset email" className="mt-4" bodyClass="p-4">
          <form id="email-test" action={testResetEmailAction} className="flex flex-wrap items-end gap-2">
            <div className="min-w-64 flex-1">
              <label className="label" htmlFor="test-email">Send a real reset link to</label>
              <input id="test-email" name="email" type="email" required className="input" placeholder="student@example.com" />
            </div>
            <button className="btn-primary">Send test</button>
          </form>
          <p className="mt-2 text-xs text-muted">
            Shows which channel sent the link, or the exact error. Without Resend, Supabase&apos;s built-in email only delivers to your Supabase team&apos;s own addresses and a few per hour.
          </p>
        </Card>
      )}
    </>
  );
}
