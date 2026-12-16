import Link from "@/components/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { PhotoUpload, UploadForm } from "@/components/documents-card";
import { FormActions, FormGrid, FormGroup, RecordHeader, SelectField, TextField } from "@/components/form-sections";
import { ProfileForm } from "@/components/profile-form";
import { ProfilePhoto } from "@/components/profile-photo";
import { RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Badge, PageHeader, StatusBadge } from "@/components/ui";
import { referenceNotes } from "@/lib/reference-check";
import { SOCIAL_LINKS, socialDone } from "@/lib/social";
import { nowMs } from "@/lib/calendar";
import { daysBetween, fmtDate, inr, istDateTime, planLabel, titleCase, todayISO } from "@/lib/format";
import { studentWa } from "@/lib/messaging";
import { waDigits, withCc } from "@/lib/phone";
import { createProfileRepo } from "@/lib/profile";
import { createRewardsRepo } from "@/lib/rewards";
import { getRepo } from "@/lib/server";
import { getSession, getStore } from "@/lib/session";
import { loadStudent360 } from "@/lib/student360";
import {
  APPLICATION_STATUSES, DOC_KINDS, docFileName, EDU_ALIASES, EDU_ROWS, latestPhoto, RESUME_DOMAINS,
  type Assessment, type Branch, type Channel, type Client, type College, type CourseModule, type ModuleProgress, currentDocs } from "@/lib/types";
import { KIND_LABEL } from "@/lib/types-rewards";
import { careerGapRows, employmentRows, experienceOf, formatExperience, monthsBetween } from "@/lib/types-profile";
import { requestKindLabel } from "@/lib/types-student360";
import { addNoteAction, removeApplicationAction, saveApplicationAction, saveProfileAction, uploadCatalogueAction, verifyProfileAction } from "../profile-actions";
import { loadCatalogue } from "@/lib/catalogue";
import { deleteDocumentAction, renewAction, setStatusAction, stageDocumentAction, toggleChannelAction, uploadDocumentAction, verifyDocumentAction } from "../../actions";
import { enterPaymentAction, reversePaymentAction } from "../../fee-actions";
import { ENTRY_MODES, finalPaymentId, STAGE_LABEL, STAGE_TONE, stageOf } from "@/lib/fees";
import { PortalLoginButton } from "./portal-login";
import { RulesPanel } from "./rules-panel";
import { placedAt } from "@/lib/placement-freeze";
import { placementSettings } from "@/lib/student-rules";
import { ResumeForm } from "@/app/portal/resumes/resume-form";
import { PendingDetails } from "@/components/pending-details";
import { officePending, staffPendingHref } from "@/lib/pending";
import { addStudentResumeAction, setStudentDefaultResumeAction, tagResumeAction } from "../resume-actions";

/** The student record, laid out like ERP 360's Student Management: one tab per part of the student. */
export const STUDENT_TABS = [
  { id: "overview", label: "Overview" },
  { id: "personal", label: "Personal Information" },
  { id: "education", label: "Education" },
  { id: "professional", label: "Professional" },
  { id: "admission", label: "Admission" },
  { id: "training", label: "Training" },
  { id: "attendance", label: "Attendance" },
  { id: "finance", label: "Finance" },
  { id: "placement", label: "Placement" },
  { id: "resumes", label: "Resumes & certificates" },
  { id: "rewards", label: "Earnings & Rewards" },
  { id: "access", label: "Access Management" },
  { id: "requests", label: "Requests & Support" },
  { id: "history", label: "History" },
  // Opened by "Pending Details → Complete Now": every missing profile detail on one page.
  { id: "pending", label: "Pending Details", hidden: true },
];

const CHANNELS: Record<Channel, string> = {
  zoom: "Zoom (live class)",
  teamviewer: "TeamViewer (recorded)",
  biometric: "Biometric (offline)",
  placement: "Placement applications",
  portal: "Training portal & materials",
};

const dash = <span className="text-slate-300">—</span>;
const v = (x: ReactNode) => (x === null || x === undefined || x === "" ? dash : x);

/** "Field | Details | Field | Details" table, as on the ERP 360 overview. */
function FieldTable({ rows }: { rows: [string, ReactNode][] }) {
  const pairs: [string, ReactNode][][] = [];
  for (let i = 0; i < rows.length; i += 2) pairs.push(rows.slice(i, i + 2));
  return (
    <div className="overflow-x-auto">
      <table className="grid-edit min-w-[40rem] text-[13px]">
        <thead><tr><th className="w-[18%]">Field</th><th>Details</th><th className="w-[18%]">Field</th><th>Details</th></tr></thead>
        <tbody>
          {pairs.map((p, i) => (
            <tr key={i}>
              {p.map(([k, val]) => [<td key={`${k}-k`} className="px-2 py-1.5 text-[#475569]">{k}</td>, <td key={`${k}-v`} className="px-2 py-1.5 text-[#17243b]">{v(val)}</td>])}
              {p.length === 1 && <><td className="px-2 py-1.5">{dash}</td><td className="px-2 py-1.5">{dash}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One overview block with its "Open / edit" jump to the tab. */
function Block({ title, to, children }: { title: string; to?: string; children: ReactNode }) {
  return (
    <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
      <header className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold text-[#23354b]">{title}</h3>
        {to && <TabLink to={to}>Open / edit</TabLink>}
      </header>
      {children}
    </section>
  );
}

/** A plain register table (Excel-style), with an empty-state row. */
function Register({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="grid-edit min-w-[40rem] text-[13px]">
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="px-2 py-1.5">{v(c)}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={head.length} className="px-2 py-2 text-muted">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="rounded-[9px] border border-[#dce4ed] bg-white p-4 shadow-sm">
    <h2 className="mb-3 text-[15px] font-bold text-[#23354b]">{title}</h2>
    {children}
  </section>
);

export async function StudentRecord({ id, sp, initial }: { id: string; sp: Record<string, string | string[] | undefined>; initial?: string }) {
  const [repo, store] = await Promise.all([getRepo(), getStore()]);
  const prof = createProfileRepo(store);
  // Everything is read in one go: reads that need the student start as soon as the profile arrives,
  // and the 360° summary reuses that profile instead of reading it again.
  const profileP = repo.profile(id);
  const now = nowMs();
  const [p, applications, notes, contacts, branches, courses, batches, colleges, clients, options, me, notifications, rewards, goodies, mods, prog, tests, d360, staffList, catalogue, leadRows] = await Promise.all([
    profileP,
    prof.applications(id),
    prof.notes(id),
    profileP.then((x) => (x?.student.category === "college" && x.student.college_id ? prof.collegeContacts(x.student.college_id) : [])),
    repo.list<Branch>("branches", { order: { column: "name" } }),
    repo.courses(),
    repo.batches(),
    repo.list<College>("colleges"),
    repo.list<Client>("clients"),
    prof.options(),
    getSession(),
    repo.studentNotifications(id).catch(() => []),
    createRewardsRepo(store).activities(id).catch(() => []),
    createRewardsRepo(store).goodies(id).catch(() => []),
    profileP.then((x) => repo.list<CourseModule>("course_modules", { eq: { course_id: x?.student.course_id ?? "" }, order: { column: "seq" } })).catch(() => [] as CourseModule[]),
    repo.list<ModuleProgress>("module_progress", { eq: { student_id: id } }).catch(() => [] as ModuleProgress[]),
    repo.list<Assessment>("assessments", { eq: { student_id: id }, order: { column: "taken_on", ascending: false } }).catch(() => [] as Assessment[]),
    profileP.then((x) => (x ? loadStudent360(store, id, now, x) : null)).catch(() => null),
    repo.staff().catch(() => []),
    profileP.then((x) => loadCatalogue(x?.student.course_id)).catch(() => null),
    store.select<{ id: string; lead_no?: string | null; full_name: string; student_id?: string | null; archived?: boolean }>("leads", { order: { column: "created_at", ascending: false } }).catch(() => [] as { id: string; lead_no?: string | null; full_name: string; student_id?: string | null; archived?: boolean }[]),
  ]);
  if (!p) notFound();
  const s = p.student;
  const x = s.extra ?? {};
  const pr = s.professional ?? {};
  const ref = (c: string) => p.access.find((a) => a.channel === c)?.external_ref ?? null;
  const photo = latestPhoto(p.documents);
  const left = s.validity_end ? daysBetween(todayISO(), s.validity_end) : null;
  const canRemove = me?.role === "super_admin" || me?.role === "admin";
  const placementRules = await placementSettings();
  // Office verification of academic references against every other student's records.
  const refNotes = x.academic_refs?.length ? await referenceNotes(store, s.id, x.academic_refs).catch(() => []) : [];
  const edu = (key: string) => p.education.find((e) => e.level === key || EDU_ALIASES[e.level] === key);
  const emp = employmentRows(x, pr.company);
  const gaps = careerGapRows(x);
  const validity = x.validity_months ?? p.course?.duration_months ?? null;
  // Resume library (name · domain · version) and resume files uploaded without those details.
  const resumes = d360?.resumes ?? [];
  const untagged = currentDocs(p.documents).filter((d) => d.kind === "resume" && !resumes.some((r) => r.document_id === d.id));
  const access = [...p.access].sort((a, b) => Object.keys(CHANNELS).indexOf(a.channel) - Object.keys(CHANNELS).indexOf(b.channel));
  const offers = applications.filter((a) => a.status === "selected" || a.status === "placed");
  const waOther = x.whatsapp_same === false && Boolean(x.whatsapp);
  const wa = (on?: boolean) => (on ? <span className="ml-1 text-[11px] text-emerald-700">(WhatsApp)</span> : null);
  const vendorOf = (allocationId: string) => p.allocations.find((a) => a.id === allocationId)?.vendor?.name;

  // Attendance: one row per day, IN / OUT per source.
  const days = [...new Set(p.attendance.recent.map((r) => r.session_date))].sort().reverse();
  const at = (d: string, src: string) => p.attendance.recent.filter((r) => r.session_date === d && r.source === src);
  const inOut = (d: string, src: string) => {
    const rs = at(d, src);
    if (!rs.length) return null;
    const t = (iso?: string | null) => (iso ? istDateTime(iso).split(" ").pop() : "—");
    return rs.map((r) => `${t(r.check_in)} / ${t(r.check_out)}`).join(", ");
  };
  const srcHours = (src?: string) => Math.round(p.attendance.recent.filter((r) => !src || r.source === src).reduce((a, r) => a + Number(r.duration_minutes || 0), 0) / 6) / 10;
  const hours = (d: string) => Math.round(p.attendance.recent.filter((r) => r.session_date === d).reduce((a, r) => a + Number(r.duration_minutes || 0), 0) / 6) / 10;

  const headerActions = (
    <>
      {left !== null && (
        <Badge tone={left < 0 ? "red" : left <= 30 ? "amber" : "slate"}>
          {left < 0 ? `Expired ${fmtDate(s.validity_end)}` : `Valid till ${fmtDate(s.validity_end)} (${left}d)`}
        </Badge>
      )}
      {s.profile_verified_by ? <Badge tone="green">Profile verified by {s.profile_verified_by}</Badge> : <Badge tone="amber">Profile not verified</Badge>}
      {socialDone(x) ? <Badge tone="green">Social media followed</Badge> : <Badge tone="red">{`Social media: ${SOCIAL_LINKS.filter((l) => x.social?.done?.[l.key]).length}/${SOCIAL_LINKS.length} pages followed — not done`}</Badge>}
      {s.status === "active" ? (
        <form action={setStatusAction.bind(null, s.id, "on_hold", "Put on hold by admin")}>
          <button className="btn border border-amber-300 bg-amber-50 py-1 text-xs text-amber-800 hover:bg-amber-100">Put on hold</button>
        </form>
      ) : (
        <form action={setStatusAction.bind(null, s.id, "active", "Re-activated by admin")}>
          <button className="btn border border-emerald-300 bg-emerald-50 py-1 text-xs text-emerald-800 hover:bg-emerald-100">Activate</button>
        </form>
      )}
      <form action={renewAction.bind(null, s.id, 6)}><button className="btn-ghost py-1 text-xs">Renew +6 months</button></form>
      {!s.profile_verified_by && (
        <form action={verifyProfileAction.bind(null, s.id)}><button className="btn border border-emerald-300 bg-emerald-50 py-1 text-xs text-emerald-800 hover:bg-emerald-100">Mark profile verified</button></form>
      )}
      <a href={`/students/${s.id}/report`} className="btn-ghost py-1 text-xs">Download report</a>
      <PortalLoginButton key={s.id} studentId={s.id} userId={s.user_id ?? null} email={s.email ?? ""} />
      <a href={`/documents?subject=student:${s.id}`} className="btn-ghost py-1 text-xs">Issue letter</a>
    </>
  );

  const installments = (
    <Register
      head={["Installment", "Due date", "Amount", "Paid", "Vendor", "Sub-vendor", "Status"]}
      // A fee split between vendors / accounts has one schedule per part, so each part has its own #1, #2…
      rows={p.installments.map((i) => [new Set(p.installments.map((x) => x.allocation_id)).size > 1 ? `#${i.seq} · ${vendorOf(i.allocation_id)}` : `#${i.seq}`, fmtDate(i.due_date), inr(i.amount), inr(i.paid_amount), vendorOf(i.allocation_id), i.sub_vendor?.name ?? "Direct", <StatusBadge key="st" status={i.status} />])}
      empty="No installment plan yet. Set the course and payment plan in Admission."
    />
  );

  return (
    <RecordTabs tabs={STUDENT_TABS} initial={initial}>
      <PageHeader
        title="Student Management 360°"
        subtitle={`${s.full_name} · ${s.enrollment_no}${p.course ? ` · ${p.course.name}` : ""}${p.batch ? ` · ${p.batch.name}` : ""}`}
        actions={<><Link href="/students" className="btn-ghost">All Students</Link><Link href="/students/new" className="btn-save">+ New admission</Link></>}
        tabs={<RecordTabStrip label="Student sections" />}
      />
      <RecordHeader
        name={s.full_name}
        code={s.enrollment_no}
        photoEdit={
          <PhotoUpload action={uploadDocumentAction.bind(null, s.id)} stage={stageDocumentAction.bind(null, s.id)}>
            <ProfilePhoto src={photo ? `/api/documents/${photo.id}` : null} name={s.full_name} className="size-full" />
          </PhotoUpload>
        }
        completion={d360?.completion.pct}
        status={<StatusBadge status={s.status} />}
      >
        {d360 && (
          <PendingDetails
            name={s.full_name}
            pct={d360.completion.pct}
            items={[...d360.completion.missing.map((m) => ({ section: m.section, label: m.label, href: staffPendingHref(s.id, m) })), ...officePending(s.id, s, { zoom: ref("zoom"), teamviewer: ref("teamviewer"), biometric: ref("biometric") }, p.installments.length)]}
            completeHref={`/students/${s.id}?tab=pending`}
          />
        )}
        {headerActions}
      </RecordHeader>
      {sp.saved && <div role="status" className="mb-3 rounded-[9px] border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{sp.saved === "master" ? "Master data saved." : sp.saved === "1" || sp.saved === "profile" ? "Profile saved." : String(sp.saved)}</div>}
      {typeof sp.error === "string" && <div role="alert" className="mb-3 rounded-[9px] border border-red-200 bg-red-50 p-3 text-sm text-red-800">{sp.error}</div>}

      {/* The editable parts (Personal Information, Education, Professional, Admission, Training, Placement, Access) are one form. */}
      <ProfileForm
        mode="staff"
        fullHref={`/students/${s.id}?tab=personal`}
        action={saveProfileAction.bind(null, id)}
        student={s}
        education={p.education}
        refs={{ zoom: ref("zoom"), teamviewer: ref("teamviewer"), biometric: ref("biometric") }}
        options={options}
        canRemove={canRemove}
        courses={courses}
        batches={batches}
        branches={branches}
        colleges={colleges}
        clients={clients}
        contacts={contacts}
        staffOptions={staffList.filter((m) => m.active !== false || m.id === s.counsellor_id).map((m) => [m.id, m.full_name] as [string, string])}
        leadId={leadRows.find((l) => l.student_id === id)?.id ?? null}
        leadOptions={leadRows.filter((l) => l.student_id === id || (!l.student_id && !l.archived)).map((l) => [l.id, `${l.lead_no ?? "Lead"} · ${l.full_name}`] as [string, string])}
        cancelHref={`/students/${id}`}
        planCount={String(Math.max(0, ...p.installments.map((i) => i.seq)) || "")}
        slots={{
          admission: <Panel title="Automatic installment schedule">{installments}</Panel>,
          training: (
            <>
              <Panel title={`Recorded video learning progress — ${(() => { const t = mods.reduce((a, m) => a + Number(m.total_videos || 0), 0); const d = mods.reduce((a, m) => a + Math.min(Number(m.total_videos || 0), Number(prog.find((r) => r.module_id === m.id)?.videos_done ?? 0)), 0); return t ? Math.round((100 * d) / t) : 0; })()}% completed`}>
                {/* Part of the profile form: Completed and the student's start / end dates save with "Save All". */}
                <input type="hidden" name="lp.present" value="1" />
                <div className="overflow-x-auto">
                  <table className="grid-edit min-w-[60rem] text-[13px]">
                    <thead><tr>{["Topic", "Recording from", "Recording to", "Total videos", "Completed", "Progress", "Student start", "Student end"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                    <tbody>
                      {mods.map((m) => {
                        const done = Number(prog.find((r) => r.module_id === m.id)?.videos_done ?? 0);
                        const cat = catalogue?.topics.find((t) => t.topic.trim().toLowerCase() === m.name.trim().toLowerCase());
                        const dates = x.learning_dates?.[m.id];
                        const pct = m.total_videos ? Math.round((100 * Math.min(done, m.total_videos)) / m.total_videos) : 0;
                        return (
                          <tr key={m.id}>
                            <td className="px-2 py-1.5 font-medium">{m.name}</td>
                            <td className="px-2 py-1.5 text-xs">{cat?.from ?? "—"}</td>
                            <td className="px-2 py-1.5 text-xs">{cat?.to ?? "—"}</td>
                            <td className="px-2 py-1.5 tabular-nums">{m.total_videos}</td>
                            <td className="w-24"><input name={`lp.${m.id}.done`} type="number" min={0} max={m.total_videos || undefined} defaultValue={done} aria-label={`${m.name} completed`} className="input" /></td>
                            <td className="px-2 py-1.5"><div className="flex items-center gap-1.5"><div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-[#c65d25]" style={{ width: `${pct}%` }} /></div><span className="tabular-nums text-xs">{pct}%</span></div></td>
                            <td className="w-36"><input name={`lp.${m.id}.start`} type="date" defaultValue={dates?.start ?? ""} aria-label={`${m.name} student start`} className="input" /></td>
                            <td className="w-36"><input name={`lp.${m.id}.end`} type="date" defaultValue={dates?.end ?? ""} aria-label={`${m.name} student end`} className="input" /></td>
                          </tr>
                        );
                      })}
                      {!mods.length && <tr><td colSpan={8} className="px-2 py-2 text-muted">No topics yet — upload the office video catalogue below.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <p className="mt-1 text-[11px] text-muted">{catalogue ? `Catalogue: ${catalogue.videos} videos in ${catalogue.topics.length} topics, uploaded ${fmtDate(catalogue.uploaded_at)}.` : "No catalogue uploaded for this course yet."} Progress = videos completed ÷ total videos. Upload the catalogue with the student&apos;s Completed column below to fill it automatically.</p>
              </Panel>
              <Panel title="Mock tests & assessments">
                <Register head={["Test", "Date", "Marks obtained", "Total marks"]} rows={tests.map((t) => [t.title, fmtDate(t.taken_on), t.marks, t.max_marks])} empty="No mock tests recorded." />
              </Panel>
            </>
          ),
        }}
      />

      <TabPanel id="personal" className="mb-4">
        {/* The same three documents the student sees on their Personal Information tab. */}
        <Panel title="Photo, ID proof & address proof">
          <Register
            head={["Document", "File", "Uploaded", "Verified", ""]}
            rows={currentDocs(p.documents).filter((d) => ["photo", "id_proof", "address_proof"].includes(d.kind)).map((d) => [
              DOC_KINDS[d.kind] ?? d.kind,
              <a key="f" href={`/api/documents/${d.id}`} target="_blank" className="font-medium text-navy hover:text-brand">{docFileName(d.storage_path)}</a>,
              fmtDate(d.uploaded_at),
              d.verified ? "Verified" : "Pending",
              <form key="v" action={verifyDocumentAction.bind(null, d.id, !d.verified)}><button className="text-[11px] text-muted underline hover:text-brand">{d.verified ? "Unverify" : "Verify"}</button></form>,
            ])}
            empty="No photo, ID proof or address proof uploaded yet."
          />
          <UploadForm action={uploadDocumentAction.bind(null, s.id)} stage={stageDocumentAction.bind(null, s.id)} kinds={["photo", "id_proof", "address_proof"]} />
        </Panel>
      </TabPanel>

      <TabPanel id="training" className="mb-4">
        <Panel title="Office video catalogue">
          {s.course_id ? (
            <form action={uploadCatalogueAction.bind(null, s.course_id, s.id)} className="max-w-3xl text-[13px]">
              <label className="label" htmlFor="catalogue">Excel-exported CSV (Topic, Title, Date, Completed, Completed on) for {p.course?.name ?? "this course"}</label>
              <div className="flex flex-wrap items-stretch gap-3">
                <input id="catalogue" name="catalogue" type="file" accept=".csv,text/csv" required className="peer min-w-56 flex-1" />
                <button className="btn-primary px-6 peer-invalid:pointer-events-none peer-invalid:opacity-40">Upload catalogue</button>
              </div>
              <p className="mt-1.5 text-[11px] text-muted">One row per video. Uploading replaces the course catalogue. Fill <b>Completed</b> (Yes / No) and <b>Completed on</b> for this student and their completed videos, progress % and start / end dates per topic fill in automatically. <a download="video-catalogue-sample.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent("Topic,Title,Date,Completed,Completed on\nVerilog,Introduction,01/07/2026,Yes,05/07/2026\nVerilog,Data types,02/07/2026,No,\n")}`} className="underline hover:text-brand">Download a sample file</a></p>
            </form>
          ) : <p className="text-[13px] text-muted">Set the student&apos;s course in Admission first.</p>}
        </Panel>
      </TabPanel>

      <TabPanel id="overview" className="space-y-3">
        <h2 className="text-[16px] font-bold text-[#23354b]">Complete student overview</h2>
        <RulesPanel s={s} course={p.course} fee={p.fee} placed={placedAt(s, applications)} settings={placementRules} superAdmin={me?.role === "super_admin"} />
        <div className="grid gap-3 lg:grid-cols-3">
          <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
            <h3 className="text-[15px] font-bold text-[#23354b]">Student reminders ({d360?.actions.length ?? 0})</h3>
            <ul className="mt-1 space-y-1 text-[13px]">
              {d360?.actions.map((a) => <li key={a.key} className={a.tone === "red" ? "text-red-700" : a.tone === "amber" ? "text-amber-800" : "text-sky-800"} title={a.detail}>{a.title}</li>)}
              {!d360?.actions.length && <li className="text-emerald-700">Nothing pending</li>}
            </ul>
          </section>
          <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
            <h3 className="text-[15px] font-bold text-[#23354b]">Notifications ({notifications.length})</h3>
            <ul className="mt-1 space-y-1 text-[13px]">
              {notifications.slice(0, 5).map((n) => <li key={n.id}>{titleCase(n.kind)} · {n.channel} <span className="text-muted">{fmtDate(n.sent_at ?? n.created_at)}</span></li>)}
              {!notifications.length && <li className="text-muted">No recorded notifications.</li>}
            </ul>
          </section>
          <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
            <h3 className="text-[15px] font-bold text-[#23354b]">Profile completion · {d360?.completion.pct ?? 0}%</h3>
            <div className="my-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-[#c65d25]" style={{ width: `${d360?.completion.pct ?? 0}%` }} /></div>
            {d360 && d360.completion.missing.length > 0 ? (
              <p className="text-[13px]"><b>Missing information ({d360.completion.missing.length})</b><br />{d360.completion.missing.map((m) => m.label).join(", ")}</p>
            ) : <p className="text-[13px] text-emerald-700">Nothing missing</p>}
          </section>
        </div>
        <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
          <h3 className="mb-2 text-[15px] font-bold text-[#23354b]">Send to this student</h3>
          <div className="flex flex-wrap gap-2 text-[13px]">
            {s.phone && <a href={`tel:${withCc(s.phone, x.phone_cc).replace(/\s/g, "")}`} className="btn-ghost py-1 text-xs">Call {withCc(s.phone, x.phone_cc)}</a>}
            {studentWa(s) && <a href={`https://wa.me/${studentWa(s)}`} target="_blank" rel="noreferrer" className="btn-ghost py-1 text-xs">WhatsApp message</a>}
            {s.email && <a href={`mailto:${s.email}`} className="btn-ghost py-1 text-xs">Email {s.email}</a>}
            <Link href="/communication" className="btn-ghost py-1 text-xs">Reminder / broadcast (Communication)</Link>
          </div>
        </section>

        {/* Parents / spouse: reach them when the student can't be reached or needs a nudge. */}
        {(() => {
          const fe = x.family_email ?? {};
          const people = [
            { rel: "Father", name: s.family?.father_name, phone: s.family?.father_phone, email: fe.father },
            { rel: "Mother", name: s.family?.mother_name, phone: s.family?.mother_phone, email: fe.mother },
            { rel: s.gender === "Female" ? "Husband" : "Spouse", name: s.spouse?.name, phone: s.spouse?.phone, email: fe.spouse },
          ].filter((g) => g.name || g.phone || g.email);
          const pending = (d360?.actions ?? []).map((a) => a.title);
          const note = (who?: string | null) =>
            `Dear ${who || "Parent"}, greetings from MasterVLSI. This is a reminder regarding ${s.full_name} (${s.enrollment_no})` +
            (pending.length ? `: ${pending.join("; ")}.` : ".") + " Please contact the institute office if you have any questions.";
          return (
            <section className="rounded-[9px] border border-[#dce4ed] bg-white p-3 shadow-sm">
              <h3 className="mb-2 text-[15px] font-bold text-[#23354b]">Inform student&apos;s guardian</h3>
              <div className="overflow-x-auto">
                <table className="grid-edit min-w-[44rem] text-[13px]">
                  <thead><tr>{["Guardian", "Relation", "Mobile", "Contact"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {people.map((g) => {
                      const wa = waDigits(g.phone);
                      return (
                        <tr key={g.rel}>
                          <td className="px-2 py-1.5 font-medium">{g.name || "—"}</td>
                          <td className="px-2 py-1.5">{g.rel}</td>
                          <td className="px-2 py-1.5">{g.phone ? withCc(g.phone) : "—"}</td>
                          <td className="px-2 py-1.5">
                            <span className="flex flex-wrap gap-1.5">
                              {g.phone && <a href={`tel:${withCc(g.phone).replace(/\s/g, "")}`} className="btn-ghost py-0.5 text-xs">Call</a>}
                              {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="btn-ghost py-0.5 text-xs">WhatsApp</a>}
                              {g.email && <a href={`mailto:${g.email}`} className="btn-ghost py-0.5 text-xs">Email</a>}
                              {wa && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(note(g.name))}`} target="_blank" rel="noreferrer" className="btn-ghost py-0.5 text-xs">Reminder (WhatsApp)</a>}
                              {g.email && <a href={`mailto:${g.email}?subject=${encodeURIComponent(`Reminder regarding ${s.full_name} — MasterVLSI`)}&body=${encodeURIComponent(note(g.name))}`} className="btn-ghost py-0.5 text-xs">Reminder (email)</a>}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {!people.length && <tr><td colSpan={4} className="px-2 py-2 text-muted">No parent or spouse details yet (Personal Information tab).</td></tr>}
                  </tbody>
                </table>
              </div>
              <p className="mt-1 text-[11px] text-muted">The reminder opens a ready-to-send message listing this student&apos;s pending items; check it before sending.</p>
            </section>
          );
        })()}

        <Block title="Personal information" to="personal">
          <FieldTable rows={[
            ["Full name", s.full_name], ["Mobile", withCc(s.phone, x.phone_cc)],
            ["Email", s.email], ["WhatsApp", waOther ? withCc(x.whatsapp, x.whatsapp_cc) : s.phone ? <>{withCc(s.phone, x.phone_cc)}<span className="ml-1 text-[11px] text-emerald-700">(same as mobile)</span></> : null],
            ["Gender", s.gender],
            ["Marital status", s.marital_status], ["Date of birth", fmtDate(s.dob)],
            ["Blood group", s.blood_group], ["Nationality", s.nationality],
            ["Languages", s.languages?.join(", ")], ["Native place", s.native_place],
            ["District", x.native_district], ["State", x.native_state],
            ["Alternate mobile", s.alt_phone ? <>{withCc(s.alt_phone, x.alt_cc)}{wa(x.alt_whatsapp)}</> : null], ["LinkedIn", s.linkedin],
          ]} />
        </Block>
        <Block title="Family & emergency contact" to="personal">
          <Register
            head={["Relationship", "Name", "Occupation", "Mobile", "Email"]}
            rows={[
              ["Father", s.family?.father_name, s.family?.father_occupation, s.family?.father_phone, x.family_email?.father],
              ["Mother", s.family?.mother_name, s.family?.mother_occupation, s.family?.mother_phone, x.family_email?.mother],
              ...(s.spouse?.name ? [["Husband", s.spouse.name, s.spouse.occupation, s.spouse.phone, x.family_email?.spouse]] : []),
            ]}
            empty=""
          />
          <p className="mt-2 text-[13px]">Emergency contact: <b>{s.emergency?.name ? `${s.emergency.name}${s.emergency.relation ? ` (${s.emergency.relation})` : ""} · ${s.emergency.phone ?? ""}` : "Not selected"}</b></p>
        </Block>
        <Block title="Address & identity" to="personal">
          <Register
            head={["Address type", "Address", "City", "District", "Country", "State", "PIN"]}
            rows={[s.address, x.current_same === false ? x.current_address : s.address].map((a, i) => [i ? "Current" : "Permanent", a?.line, a?.city, a?.district, a?.country || "India", a?.state, a?.pincode])}
            empty=""
          />
        </Block>
        <Block title="Education" to="education">
          <Register
            head={["Level", "Institute", "Board / University", "Start year", "Passing year", "Percentage / CGPA", "Location", "State", "Degree / Stream", "Branch", ...(s.category === "college" ? ["Roll No."] : [])]}
            rows={EDU_ROWS.filter((r, i) => i < 3 || edu(r.key)).map((r) => {
              const e = edu(r.key);
              const label = r.key === "12th / Diploma" ? (e && ["12th", "PUC", "Diploma"].includes(e.level) ? e.level : "12th / PUC") : r.label;
              return [label, e?.institution, e?.board, e?.start_year, e?.year_of_passing, e?.score, e?.location && e.location !== e.state ? e.location : null, e?.state, e?.stream, x.edu_branch?.[r.key], ...(s.category === "college" ? [r.key === "B.Tech / B.E" ? x.college_info?.roll_no : null] : [])];
            })}
            empty=""
          />
          {(x.academic_refs?.length ?? 0) > 0 && (
            <div className="mt-2"><Register head={["Level", "Faculty name", "Designation", "College", "Mobile", "Email", "Reference check"]} rows={x.academic_refs!.map((r, i) => [r.level, r.faculty, r.designation, r.college, r.phone, r.email,
              refNotes[i]?.length ? <span key="c" className="flex flex-col gap-1">{refNotes[i].map((n, k) => <Badge key={k} tone={n.tone}>{n.text}</Badge>)}</span> : <span key="c" className="text-xs text-muted">No match with other records</span>])} empty="" /></div>
          )}
          {s.category === "college" && contacts.length > 0 && (
            <div className="mt-2"><Register head={["College contact", "Name", "Mobile", "Email"]} rows={contacts.map((c) => [c.designation, c.name, c.phone, c.email])} empty="" /></div>
          )}
        </Block>
        <Block title="Admission & course" to="admission">
          <FieldTable rows={[
            ["Course", p.course?.name], ["Batch", p.batch?.name],
            ["Joining date", fmtDate(s.admission_date)], ["Training expiry", fmtDate(s.validity_end)],
            ["Validity", validity ? `${validity}${x.complementary_months ? ` + ${x.complementary_months}` : ""} months` : null], ["Training mode", titleCase(s.training_mode)],
            ["Category", s.category === "college" ? "College student (via TPO)" : s.category === "corporate" ? "Corporate student" : "Normal student (retail)"], ["Branch", branches.find((b) => b.id === s.branch_id)?.name],
            ["Lead source", s.lead_source], ["Referred by", s.referred_by],
            ...(s.category === "corporate" ? [["Company designation", x.company_designation], ["Employee ID", x.corporate?.employee_id], ["Technical knowledge & projects", x.corporate?.tech_knowledge]] as [string, ReactNode][] : []),
            ...(x.admission_remarks ? [["Remarks", x.admission_remarks]] as [string, ReactNode][] : []),
          ]} />
        </Block>
        <Block title="Finance summary" to="finance">
          <FieldTable rows={[["Agreed fee", inr(p.fee.total)], ["Verified payments", inr(p.fee.paid)], ["Outstanding", inr(p.fee.balance)], ["Next due", fmtDate(p.fee.next_due)]]} />
        </Block>
        <Block title="Payment history" to="finance">
          <Register head={["Date", "Amount", "Mode", "Reference"]} rows={p.payments.map((pay) => [fmtDate(pay.paid_at), inr(pay.amount), pay.mode, pay.reference])} empty="No records available." />
        </Block>
        <Block title="Learning progress" to="training">
          <Register head={["Topic", "Total", "Completed"]} rows={mods.map((m) => [m.name, m.total_videos, prog.find((r) => r.module_id === m.id)?.videos_done ?? 0])} empty="No records available." />
        </Block>
        <Block title="Placement & interviews" to="placement">
          <FieldTable rows={[
            ["Placement eligibility", s.placement_eligible ? "Eligible" : "Not yet eligible"], ["Placement consent", s.placement_consent ? "Given" : "Not given"],
            ["Status after MasterVLSI", x.placement?.status], ["Company", x.placement?.company],
            ["Designation", x.placement?.designation], ["Package", x.placement?.package],
            ["Date of joining", fmtDate(x.placement?.doj)], ["HR POC", [x.placement?.hr_name, x.placement?.hr_email].filter(Boolean).join(" · ")],
          ]} />
          <div className="mt-2">
            <Register head={["Company", "Role", "Applied", "Rounds", "Status", "Package"]} rows={applications.map((a) => [a.company, a.role, fmtDate(a.applied_on), a.rounds, APPLICATION_STATUSES.find(([k]) => k === a.status)?.[1] ?? a.status, a.package])} empty="No applications or interviews yet." />
          </div>
        </Block>
        <Block title="Professional" to="professional">
          <FieldTable rows={[
            ["Employment status", pr.working_status], ["Total experience", experienceOf(pr)],
            ["Current CTC", pr.current_ctc], ["Expected CTC", pr.expected_ctc],
            ["Notice period", pr.notice_period], ["Preferred location", pr.preferred_location],
          ]} />
          {emp.length > 0 && (
            <div className="mt-2"><Register head={["Company", "Designation", "From – To", "Experience", "Location"]} rows={emp.map((r) => [r.company, r.designation, r.from || r.to ? `${r.from ?? "?"} – ${r.to ?? "?"}` : null, r.from ? formatExperience(monthsBetween(r.from, r.to)) : null, r.location])} empty="" /></div>
          )}
          {gaps.length > 0 && <p className="mt-2 text-[13px]">Career gaps: {gaps.map((g) => `${g.from ?? "?"} – ${g.to ?? "?"}${g.reason ? ` (${g.reason})` : ""}`).join("; ")}</p>}
          {x.career_objective && <p className="mt-1 text-[13px]">Career objective: {x.career_objective}</p>}
        </Block>
        <Block title="Attendance" to="attendance">
          <p className="text-[13px]">Attendance (30 days): <b>{p.attendance.pct}%</b> · Zoom {p.attendance.bySource.zoom} · TeamViewer {p.attendance.bySource.teamviewer} · Biometric {p.attendance.bySource.biometric}</p>
        </Block>
        <Block title="Certificates" to="resumes">
          <Register head={["Letter / certificate", "Serial no.", "Issued"]} rows={p.letters.map((l) => [titleCase(l.template), l.serial_no, fmtDate(l.issued_at)])} empty="No saved records." />
        </Block>
        <Block title="Earnings & Rewards" to="rewards">
          <Register head={["Date", "Activity", "Amount", "Status"]} rows={rewards.slice(0, 5).map((r) => [fmtDate(r.created_at), KIND_LABEL[r.kind] ?? r.kind, r.reward_amount ? inr(r.reward_amount) : r.gift, titleCase(r.status)])} empty="No saved records." />
        </Block>
        <Block title="Access Management" to="access">
          <Register head={["Access type", "Account / System ID", "Status"]} rows={access.map((a) => [CHANNELS[a.channel], a.external_ref, a.enabled ? "Active" : "Blocked"])} empty="No records available." />
          <p className="mt-1 text-[12px] text-muted">Zoom email: {ref("zoom") ?? "—"} · Biometric ID: {ref("biometric") ?? "—"} · TeamViewer ID: {ref("teamviewer") ?? "—"}</p>
        </Block>
        <Block title="Requests & Support" to="requests">
          <Register head={["Date", "Type", "Request", "Status"]} rows={(d360?.requests ?? []).slice(0, 5).map((r) => [fmtDate(r.created_at), requestKindLabel(r.kind), r.subject, titleCase(r.status)])} empty="No saved records." />
        </Block>
      </TabPanel>

      <TabPanel id="attendance" className="space-y-3">
        <Panel title={`Attendance · ${p.attendance.pct}% in the last 30 days`}>
          <p className="mb-2 text-[13px] text-[#475569]">
            {(["biometric", "zoom", "teamviewer"] as const).map((src) => `${CHANNELS[src]}: ${srcHours(src)} known h`).join(" · ")} · <b>Total known recorded {srcHours()} h</b>
          </p>
          <Register
            head={["Date", "Biometric IN / OUT", "Zoom IN / OUT", "TeamViewer IN / OUT", "Known hours"]}
            rows={days.map((d) => [fmtDate(d), inOut(d, "biometric"), inOut(d, "zoom"), inOut(d, "teamviewer"), hours(d)])}
            empty="No attendance recorded yet."
          />
          <p className="mt-2 text-[12px] text-muted">A missing logout is an unknown duration, not zero attendance. <a href={`/students/${s.id}/report#attendance`} className="text-brand underline">Full attendance report (90 days)</a></p>
        </Panel>
      </TabPanel>

      <TabPanel id="finance" className="space-y-3">
        <Panel title="Fee agreement">
          <FieldTable rows={[["Agreed fee", inr(p.fee.total)], ["Verified payments", inr(p.fee.paid)], ["Outstanding", inr(p.fee.balance)], ["Next due", fmtDate(p.fee.next_due)], ["Payment plan", planLabel(s.payment_plan)]]} />
        </Panel>
        <Panel title="Installments & payment history">
          <p className="mb-2 text-[13px]">Agreed {inr(p.fee.total)} · Verified {inr(p.fee.paid)} · Outstanding {inr(p.fee.balance)}</p>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[48rem] text-[13px]">
              <thead><tr>{["Installment", "Due date", "Amount", "Paid", "Vendor", "Sub-vendor", "Status", "Office verification"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {p.installments.map((i) => (
                  <tr key={i.id}>
                    <td className="px-2 py-1.5">#{i.seq}</td>
                    <td className="px-2 py-1.5">{fmtDate(i.due_date)}</td>
                    <td className="px-2 py-1.5 tabular-nums">{inr(i.amount)}</td>
                    <td className="px-2 py-1.5 tabular-nums">{inr(i.paid_amount)}</td>
                    <td className="px-2 py-1.5">{v(vendorOf(i.allocation_id))}</td>
                    <td className="px-2 py-1.5">{i.sub_vendor?.name ?? "Direct"}</td>
                    <td className="px-2 py-1.5"><StatusBadge status={i.status} /></td>
                    <td className="px-2 py-1.5">
                      {/* Opens "Record a payment" for this installment (mode, UTR and screenshot are entered there). */}
                      {i.status !== "paid" && (
                        <a href={`/students/${s.id}?tab=finance&pay=${i.id}#record-payment`} className="text-[12px] font-medium text-navy underline hover:text-brand" title={`Record the payment of ₹${Number(i.amount) - Number(i.paid_amount)} for this installment`}>
                          {me?.role === "super_admin" ? "Mark paid" : "Record payment"}
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
                {!p.installments.length && <tr><td colSpan={8} className="px-2 py-2 text-muted">No fee plan.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[12px] text-muted">Every payment needs a super admin&apos;s approval: staff entries wait for it; a super admin&apos;s entry is final. All payments: <Link href="/fees" className="text-brand underline">Fees Management</Link>.</p>
        </Panel>
        {/* Office entry of a payment (any installment, part payments, UTR and screenshot). */}
        <Panel title="Record a payment">
          <div id="record-payment" className="scroll-mt-24" />
          {typeof sp.fee === "string" && <div role="status" className="mb-3 rounded-[9px] border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{sp.fee}</div>}
          {typeof sp.fee_error === "string" && <div role="alert" className="mb-3 rounded-[9px] border border-red-200 bg-red-50 p-3 text-sm text-red-800">{sp.fee_error}</div>}
          {p.installments.some((i) => i.status !== "paid") ? (
            <form action={enterPaymentAction.bind(null, s.id)} encType="multipart/form-data">
              <FormGrid cols={3}>
                <SelectField id="pay-installment" label="Installment" name="installment_id" required value={typeof sp.pay === "string" ? sp.pay : undefined}>
                  {p.installments.filter((i) => i.status !== "paid").map((i) => <option key={i.id} value={i.id}>#{i.seq} · due {fmtDate(i.due_date)} · balance {inr(Number(i.amount) - Number(i.paid_amount))}</option>)}
                </SelectField>
                <TextField id="pay-amount" label="Amount ₹" name="amount" type="number" min={1} step="0.01" required value={(() => { const i = p.installments.find((x) => x.id === sp.pay && x.status !== "paid") ?? p.installments.find((x) => x.status !== "paid"); return i ? Number(i.amount) - Number(i.paid_amount) : ""; })()} />
                <SelectField id="pay-mode" label="Mode" name="mode" options={ENTRY_MODES} />
                <TextField id="pay-ref" label="UTR / reference" name="reference" maxLength={80} placeholder="Required unless cash" />
                <TextField id="pay-on" label="Paid on" name="paid_on" type="date" value={todayISO()} max={todayISO()} />
                <div><label className="label" htmlFor="pay-proof">Payment screenshot (optional)</label><input id="pay-proof" name="proof" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="input" /></div>
                <TextField id="pay-note" label="Note" name="pay_note" maxLength={300} wide="full" />
              </FormGrid>
              <FormActions note={me?.role === "super_admin" ? "Your entry is the final approval: the paid amount and receipt update at once." : "Saved with your staff approval; the balance and receipt change after a super admin's final approval."}>
                <button className="btn-primary">Record payment</button>
              </FormActions>
            </form>
          ) : <p className="text-[13px] text-muted">All installments are paid.</p>}
        </Panel>
        {/* Every submission: from the student portal (with their screenshot) or entered by the office, with its approval stage. */}
        <Panel title={`Payments submitted by the student or entered by the office (${(d360?.submissions ?? []).length})`}>
          <Register
            head={["Paid on", "Amount", "Mode · ref", "Screenshot", "Stage", ""]}
            rows={(d360?.submissions ?? []).map((x) => [
              fmtDate(x.paid_on), inr(Number(x.amount)), <span key="m">{x.mode}{x.reference ? ` · ${x.reference}` : ""}{x.note && <span className="block text-[11px] text-muted">{x.note}</span>}</span>,
              x.document_id ? <a key="v" href={`/api/documents/${x.document_id}`} target="_blank" rel="noreferrer" className="text-brand underline">View</a> : "—",
              <span key="s"><Badge tone={STAGE_TONE[stageOf(x)]}>{STAGE_LABEL[stageOf(x)]}</Badge>{x.office_note && <span className="block max-w-72 text-[11px] text-muted">{x.office_note}</span>}</span>,
              x.status === "pending" ? <Link key="a" href="/student-desk?tab=payments" className="text-xs font-medium text-brand underline">Verify →</Link> : null,
            ])}
            empty="Nothing submitted yet."
          />
        </Panel>
        <Panel title="Payments & receipts">
          <Register
            head={["Date", "Amount", "Mode", "Reference", "Screenshot", "Receipt", ...(me?.role === "super_admin" ? ["Reverse (super admin)"] : [])]}
            rows={p.payments.map((pay) => {
              const proof = d360?.submissions.find((x) => x.payment_id === pay.id)?.document_id;
              return [
                fmtDate(pay.paid_at), inr(pay.amount), pay.mode, pay.reference,
                proof ? <a key="v" href={`/api/documents/${proof}`} target="_blank" rel="noreferrer" className="text-brand underline">View</a> : "—",
                <Link key="r" href={`/fees/receipt/${pay.id}`} className="text-brand underline">{pay.id === finalPaymentId(p.fee, p.payments) ? "Tax invoice" : "Receipt"}</Link>,
                ...(me?.role === "super_admin" ? [
                  <form key="x" action={reversePaymentAction.bind(null, pay.id)} className="flex items-center gap-1">
                    <input type="hidden" name="back" value={`/students/${s.id}?tab=finance`} />
                    <input name="reason" required minLength={3} placeholder="Reason" aria-label="Reason to reverse" className="input w-32 py-1 text-xs" />
                    <button className="btn border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800">Reverse</button>
                  </form>,
                ] : []),
              ];
            })}
            empty="No payments yet."
          />
        </Panel>
      </TabPanel>

      <TabPanel id="placement" className="space-y-3">
        <Panel title="Placement drives & interviews">
          <p className="mb-2 text-[13px]">Placement eligibility: <Badge tone={s.placement_eligible ? "green" : "slate"}>{s.placement_eligible ? "Placement Eligible" : "Not yet eligible"}</Badge></p>
          <Register
            head={["Company", "Role", "Drive date", "Interest", "Stage"]}
            rows={p.responses.map((r) => [r.drive.company, r.drive.job_role, fmtDate(r.drive.drive_date), titleCase(r.response), r.stage])}
            empty="No drive responses yet."
          />
          {(d360?.interviews.length ?? 0) > 0 && (
            <div className="mt-2">
              <Register head={["Company", "Round", "Date & time", "Mode", "Status"]} rows={d360!.interviews.map((i) => [i.company, i.round, istDateTime(i.scheduled_at), i.mode, titleCase(String((i as { status?: string }).status ?? ""))])} empty="" />
            </div>
          )}
        </Panel>
        <Panel title="Applications, interviews & offers">
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[52rem] text-[13px]">
              <thead><tr>{["Company", "Role", "Applied", "Package", "HR", "Status / rounds", ""].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>
                {applications.map((a) => (
                  <tr key={a.id}>
                    <td className="px-2 py-1.5 font-medium">{a.company}</td>
                    <td className="px-2 py-1.5">{v(a.role)}</td>
                    <td className="px-2 py-1.5">{fmtDate(a.applied_on)}</td>
                    <td className="px-2 py-1.5">{v(a.package)}</td>
                    <td className="px-2 py-1.5">{v([a.hr_name, a.hr_email].filter(Boolean).join(" · "))}</td>
                    <td className="px-2 py-1.5">
                      <span className="mr-2">{APPLICATION_STATUSES.find(([k]) => k === a.status)?.[1] ?? a.status}</span>
                      <form action={saveApplicationAction.bind(null, s.id)} className="inline-flex items-center gap-1">
                        <input type="hidden" name="id" value={a.id} />
                        <input type="hidden" name="company" value={a.company} />
                        <input type="hidden" name="applied_on" value={a.applied_on} />
                        <select name="status" defaultValue={a.status} aria-label="Status" className="input w-auto py-1 text-xs">{APPLICATION_STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                        <input name="rounds" type="number" min={0} defaultValue={a.rounds} aria-label="Rounds" className="input w-14 py-1 text-xs" />
                        <input type="hidden" name="role" value={a.role ?? ""} />
                        <input type="hidden" name="package" value={a.package ?? ""} />
                        <input type="hidden" name="doj" value={a.doj ?? ""} />
                        <input type="hidden" name="hr_name" value={a.hr_name ?? ""} />
                        <input type="hidden" name="hr_email" value={a.hr_email ?? ""} />
                        <input type="hidden" name="job_location" value={a.job_location ?? ""} />
                        <button className="text-[11px] font-medium text-navy underline">Update</button>
                      </form>
                    </td>
                    <td className="px-2 py-1.5"><form action={removeApplicationAction.bind(null, s.id, a.id)}><button className="text-[11px] text-muted underline hover:text-red-600">Remove</button></form></td>
                  </tr>
                ))}
                {!applications.length && <tr><td colSpan={7} className="px-2 py-2 text-muted">No applications yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <form action={saveApplicationAction.bind(null, s.id)} className="mt-3 border-t border-[#dce4ed] pt-3">
            <FormGroup title="Add application / interview" first>
              <FormGrid cols={4}>
                <TextField label="Company" name="company" required />
                <TextField label="Role" name="role" />
                <TextField label="Applied on" name="applied_on" type="date" />
                <TextField label="Rounds" name="rounds" type="number" min={0} />
                <SelectField label="Status" name="status" options={APPLICATION_STATUSES.map(([k, l]) => [k, l] as const)} />
                <TextField label="Package (CTC)" name="package" placeholder="e.g. 12 LPA" />
                <TextField label="Date of joining" name="doj" type="date" />
                <TextField label="HR POC name" name="hr_name" />
                <TextField label="HR POC email" name="hr_email" type="email" />
                <TextField label="Job location" name="job_location" />
              </FormGrid>
            </FormGroup>
            <FormActions><button className="btn-primary">+ Add application / interview</button></FormActions>
          </form>
        </Panel>
        <Panel title="Offers & joining">
          <Register head={["Company", "Designation", "Package", "Joining date", "Status"]} rows={offers.map((a) => [a.company, a.role, a.package, fmtDate(a.doj), APPLICATION_STATUSES.find(([k]) => k === a.status)?.[1]])} empty="No offers yet." />
        </Panel>
        <Panel title="Multiple resumes">
          <Register head={["Resume title", "Domain", "Version", "Default"]} rows={(d360?.resumes ?? []).map((r) => [r.title, r.domain, r.version, r.is_default ? "Yes" : ""])} empty="No resumes yet. Students add them from their portal." />
        </Panel>
      </TabPanel>

      <TabPanel id="resumes" className="space-y-3">
        {/* Payment screenshots are checked and approved in Finance (each payment's "View"); photo, ID and address proof live
            on the Personal tab — so neither is listed here. */}
        <Panel title={`Resume library (${resumes.length})`}>
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[48rem] text-[13px]">
              <thead><tr>{["Resume", "Domain", "Version", "File", "Added", "Status", ""].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>
                {resumes.map((r) => {
                  const d = r.document_id ? p.documents.find((x) => x.id === r.document_id) : undefined;
                  return (
                    <tr key={r.id}>
                      <td className="px-2 py-1.5 font-medium text-navy">{r.title} {r.is_default && <Badge tone="green">Default</Badge>}</td>
                      <td className="px-2 py-1.5">{r.domain ?? "—"}</td>
                      <td className="px-2 py-1.5">{r.version}</td>
                      <td className="px-2 py-1.5 text-xs">{d ? <a href={`/api/documents/${d.id}`} target="_blank" className="text-brand underline">{docFileName(d.storage_path)}</a> : "—"}</td>
                      <td className="px-2 py-1.5 text-xs">{fmtDate(r.created_at)}</td>
                      <td className="px-2 py-1.5">{d ? <Badge tone={d.verified ? "green" : "amber"}>{d.verified ? "Verified" : "Pending"}</Badge> : null}</td>
                      <td className="px-2 py-1.5">
                        <span className="flex gap-2">
                          {d && <form action={verifyDocumentAction.bind(null, d.id, !d.verified)}><button className="text-[11px] text-muted underline hover:text-brand">{d.verified ? "Unverify" : "Verify"}</button></form>}
                          {!r.is_default && <form action={setStudentDefaultResumeAction.bind(null, s.id, r.id)}><button className="text-[11px] text-muted underline hover:text-brand">Make default</button></form>}
                          {d && <form action={deleteDocumentAction.bind(null, d.id)}><button className="text-[11px] text-muted underline hover:text-brand" title="Delete this file">Delete</button></form>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {!resumes.length && <tr><td colSpan={7} className="px-2 py-2 text-muted">No resumes yet.</td></tr>}
              </tbody>
            </table>
          </div>
          {untagged.length > 0 && (
            <div className="mt-3 rounded-[8px] border border-amber-200 bg-amber-50 p-3">
              <p className="mb-2 text-[12px] font-medium text-amber-900">Resume files without a domain / version ({untagged.length}) — add them to the library:</p>
              {untagged.map((d) => (
                <div key={d.id} className="mb-1.5 flex flex-wrap items-center gap-2 text-[12px]">
                <form action={tagResumeAction.bind(null, s.id, d.id)} data-free className="flex flex-wrap items-center gap-2">
                  <a href={`/api/documents/${d.id}`} target="_blank" className="min-w-[14rem] text-brand underline">{docFileName(d.storage_path)}</a>
                  <input name="title" defaultValue="Resume" aria-label="Resume name" className="input w-40 py-1" />
                  <select name="domain" aria-label="Domain" className="input w-36 py-1" defaultValue=""><option value="">Domain…</option>{RESUME_DOMAINS.filter((x) => x !== "Other").map((x) => <option key={x}>{x}</option>)}</select>
                  <input name="version" defaultValue="v1" aria-label="Version" className="input w-20 py-1" />
                  <button className="btn-ghost py-1 text-xs">Add to library</button>
                  <button formAction={deleteDocumentAction.bind(null, d.id)} className="text-[11px] text-muted underline hover:text-brand">Delete</button>
                </form>
                <Badge tone={d.verified ? "green" : "amber"}>{d.verified ? "Verified" : "Pending"}</Badge>
                <form action={verifyDocumentAction.bind(null, d.id, !d.verified)}><button className="text-[11px] text-muted underline hover:text-brand">{d.verified ? "Unverify" : "Verify"}</button></form>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 border-t border-[#dce4ed] pt-3">
            <FormGroup title="Add a resume" first>
              <ResumeForm action={addStudentResumeAction.bind(null, s.id)} domains={RESUME_DOMAINS} />
            </FormGroup>
            <p className="mt-2 text-[11px] text-muted">The same library the student sees under Resume Library in their portal. Photo, ID proof and address proof are under Personal Information.</p>
          </div>
        </Panel>
        <Panel title="Certificates & letters">
          <Register head={["Document type", "Serial no.", "Issued", "Final PDF"]} rows={p.letters.map((l) => [titleCase(l.template), l.serial_no, fmtDate(l.issued_at), <Link key="o" href={`/documents/${l.serial_no}`} className="text-brand underline">Open</Link>])} empty="No letters issued yet." />
          <p className="mt-2 text-[12px]"><a href={`/documents?subject=student:${s.id}`} className="text-brand underline">Apply / issue a letter or certificate</a></p>
        </Panel>
      </TabPanel>

      <TabPanel id="rewards" className="space-y-3">
        <Panel title="Earnings register">
          <Register
            head={["Date", "Activity", "Reference", "Amount", "Status", "Remarks"]}
            rows={rewards.map((r) => [fmtDate(r.created_at), KIND_LABEL[r.kind] ?? r.kind, r.details, r.reward_amount ? inr(r.reward_amount) : null, titleCase(r.status), r.gift])}
            empty="No earnings recorded."
          />
          <p className="mt-2 text-[12px]"><Link href="/ambassadors" className="text-brand underline">Approve activities in Brand Ambassadors</Link></p>
        </Panel>
        <Panel title="Goodies">
          <Register head={["Earned", "Reason", "Status", "Collected"]} rows={goodies.map((g) => [fmtDate(g.earned_at), g.reason, titleCase(g.status), fmtDate(g.collected_at)])} empty="No goodies earned yet." />
        </Panel>
      </TabPanel>

      <TabPanel id="access" className="space-y-3">
        <Panel title="Access register">
          <div className="overflow-x-auto">
            <table className="grid-edit min-w-[40rem] text-[13px]">
              <thead><tr>{["Access type", "Account / System ID", "Status", ""].map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>
                {access.map((a) => (
                  <tr key={a.channel}>
                    <td className="px-2 py-1.5">{CHANNELS[a.channel]}</td>
                    <td className="px-2 py-1.5">{v(a.external_ref)}</td>
                    <td className="px-2 py-1.5"><Badge tone={a.enabled ? "green" : "red"}>{a.enabled ? "Active" : "Blocked"}</Badge></td>
                    <td className="px-2 py-1.5"><form action={toggleChannelAction.bind(null, s.id, a.channel, !a.enabled)}><button className="text-xs text-muted underline hover:text-brand">{a.enabled ? "Block" : "Allow"}</button></form></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </TabPanel>

      <TabPanel id="requests" className="space-y-3">
        <Panel title="Requests register">
          <Register
            head={["Date", "Type", "Request", "Status", "Office response"]}
            rows={(d360?.requests ?? []).map((r) => [fmtDate(r.created_at), requestKindLabel(r.kind), r.subject, titleCase(r.status), r.response])}
            empty="No requests."
          />
          <p className="mt-2 text-[12px]"><Link href="/student-desk?tab=requests" className="text-brand underline">Answer requests in Student Desk & Approvals</Link></p>
        </Panel>
      </TabPanel>

      <TabPanel id="history" className="space-y-3">
        <Panel title="Activity timeline">
          <Register
            head={["Date", "Activity"]}
            rows={[
              ...p.events.map((e) => [fmtDate(e.created_at), `${titleCase(e.action)}${e.reason ? ` — ${e.reason}` : ""}`]),
              [fmtDate(s.admission_date), `Admitted${p.course ? ` to ${p.course.name}` : ""}`],
            ]}
            empty="No activity yet."
          />
        </Panel>
        <Panel title="Office interactions">
          <form action={addNoteAction.bind(null, s.id)} className="mb-3">
            <FormGrid cols={1}>
              <TextField label="Discussion / note" name="note" required minLength={2} placeholder="Counselling, follow-up, behaviour, placement remarks…" />
            </FormGrid>
            <FormActions><button className="btn-primary">Add note</button></FormActions>
          </form>
          <Register head={["Handled by", "Date", "Discussion"]} rows={notes.map((n) => [n.by_name ?? "Staff", fmtDate(n.created_at), n.note])} empty="No notes yet." />
        </Panel>
      </TabPanel>
    </RecordTabs>
  );
}
