import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, PageHeader, Progress, Stat, StatusBadge } from "@/components/ui";
import { inr } from "@/lib/format";
import { getRepo } from "@/lib/server";
import type { Branch, Client, College, StudentStatus } from "@/lib/types";
import { fmtDate } from "@/lib/format";
import { setEnquiryStatusAction } from "../module-actions";

export const metadata = { title: "Students" };

const STATUSES: (StudentStatus | "all")[] = ["all", "active", "on_hold", "expired", "completed"];

export default async function StudentsPage({ searchParams }: PageProps<"/students">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = (typeof sp.status === "string" ? sp.status : "all") as StudentStatus | "all";
  const batch = typeof sp.batch === "string" ? sp.batch : "";
  const repo = await getRepo();
  const category = typeof sp.category === "string" ? sp.category : "";
  const branch = typeof sp.branch === "string" ? sp.branch : "";
  const [all, batches, enquiries, branches, colleges, clients] = await Promise.all([
    repo.students({ q, status, batch: batch || undefined }), repo.batches(), repo.enquiries(),
    repo.list<Branch>("branches"), repo.list<College>("colleges"), repo.list<Client>("clients"),
  ]);
  const fees = typeof sp.fees === "string" ? sp.fees : "";
  const mode = typeof sp.mode === "string" ? sp.mode : "";
  const att = typeof sp.att === "string" ? sp.att : "";
  const course = typeof sp.course === "string" ? sp.course : "";
  const courseNames = [...new Set(all.map((s) => s.course_name).filter((c): c is string => Boolean(c)))].sort();
  const students = all.filter((s) =>
    (!category || (s.category ?? "normal") === category) && (!branch || s.branch_id === branch) &&
    // Full payment done = nothing left to pay.
    (!fees || (fees === "paid" ? Number(s.balance) <= 0 : Number(s.balance) > 0)) &&
    (!mode || (s.training_mode ?? "").toLowerCase() === mode) &&
    (!att || (att === "above" ? Number(s.attendance_pct) >= 70 : Number(s.attendance_pct) < 70)) &&
    (!course || s.course_name === course));
  const filtering = Boolean(q || status !== "all" || batch || category || branch || fees || mode || att || course);
  const orgName = new Map([...colleges.map((c) => [c.id, c.name] as const), ...clients.map((c) => [c.id, c.name] as const)]);
  const openEnquiries = enquiries.filter((e) => e.status === "new" || e.status === "contacted");

  return (
    <>
      <PageHeader
        title="Student Management 360°"
        subtitle={`${students.length} students`}
        actions={<><Link href="/leads" className="btn-soft">Lead pipeline</Link><Link href="/apply" target="_blank" className="btn-ghost">Public admission form ↗</Link><Link href="/students/new" className="btn-primary">+ New admission</Link></>}
      />
      {openEnquiries.length > 0 && (
        <Card title={<>Website admission enquiries <Badge tone="amber">{openEnquiries.length}</Badge></>} className="mb-5" bodyClass="p-0 overflow-x-auto">
          <div className="p-3">
            <DataGrid
              fileName="website-enquiries"
              minWidth="min-w-[60rem]"
              empty="No open enquiries."
              columns={[
                { key: "received", label: "Received" }, { key: "name", label: "Name" }, { key: "contact", label: "Contact" },
                { key: "course", label: "Course" }, { key: "message", label: "Message" }, { key: "status", label: "Status" }, { key: "act", label: "Actions" },
              ]}
              rows={openEnquiries.map((e) => ({
                key: e.id,
                values: [e.created_at?.slice(0, 10), `${e.full_name} ${e.city ?? ""}`, `${e.phone ?? ""} ${e.email ?? ""}`, e.course_code, e.message, e.status, ""],
                cells: [
                  <span key="r" className="whitespace-nowrap">{fmtDate(e.created_at)}<div className="text-[11px] text-muted">{e.source}</div></span>,
                  <span key="n" className="font-medium">{e.full_name}<div className="text-[11px] font-normal text-muted">{e.city}</div></span>,
                  <span key="c" className="text-xs">{e.phone}<div>{e.email}</div></span>,
                  e.course_code ?? "—",
                  <span key="m" className="block max-w-64 text-xs text-muted">{e.message ?? "—"}</span>,
                  <Badge key="s" tone={e.status === "new" ? "blue" : "amber"}>{e.status}</Badge>,
                  <span key="a" className="whitespace-nowrap text-xs">
                    <Link href={`/students/new?enquiry=${e.id}`} className="font-medium text-brand hover:underline">Admit</Link>
                    {e.status === "new" && <>{" · "}<form action={setEnquiryStatusAction.bind(null, e.id, "contacted")} className="inline"><button className="hover:text-brand">Contacted</button></form></>}
                    {" · "}<form action={setEnquiryStatusAction.bind(null, e.id, "closed")} className="inline"><button className="text-muted hover:text-brand">Close</button></form>
                  </span>,
                ],
              }))}
            />
          </div>
        </Card>
      )}
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="All students" value={students.length} />
        <Stat label="Active" value={students.filter((s) => s.status === "active").length} tone="green" />
        <Stat label="On hold" value={students.filter((s) => s.status === "on_hold").length} tone="amber" />
        <Stat label="Expired" value={students.filter((s) => s.status === "expired" || (s.days_left ?? 1) < 0).length} tone="red" />
        <Stat label="Expiring in 30 days" value={students.filter((s) => s.days_left !== null && s.days_left >= 0 && s.days_left <= 30).length} tone="amber" />
        <Stat label="Pending fees" value={inr(students.reduce((t, s) => t + Number(s.balance), 0))} tone="blue" />
      </div>
      <Card bodyClass="p-0">
        <form className="flex flex-wrap gap-2 border-b border-line p-3">
          <input name="q" defaultValue={q} placeholder="Search name, enrollment no, email, phone" className="input max-w-xs" />
          <select name="status" defaultValue={status} className="input w-auto">
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s === "all" ? "All statuses" : s.replace("_", " ")}</option>
            ))}
          </select>
          <select name="batch" defaultValue={batch} className="input w-auto">
            <option value="">All batches</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select name="category" defaultValue={category} aria-label="Category" className="input w-auto">
            <option value="">All categories</option><option value="normal">Normal (retail)</option><option value="college">College / TPO</option><option value="corporate">Corporate</option>
          </select>
          <select name="branch" defaultValue={branch} aria-label="Branch" className="input w-auto">
            <option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select name="course" defaultValue={course} aria-label="Course" className="input w-auto max-w-64">
            <option value="">All courses</option>{courseNames.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select name="mode" defaultValue={mode} aria-label="Mode" className="input w-auto">
            <option value="">All modes</option><option value="online">Online</option><option value="offline">Offline</option><option value="hybrid">Hybrid</option>
          </select>
          <select name="att" defaultValue={att} aria-label="Attendance" className="input w-auto">
            <option value="">Any attendance</option><option value="above">70% and above</option><option value="below">Below 70%</option>
          </select>
          <select name="fees" defaultValue={fees} aria-label="Fees" className="input w-auto">
            <option value="">Any fee status</option><option value="paid">Full payment done</option><option value="due">Full payment not done</option>
          </select>
          <button className="btn-navy">Filter</button>
          {filtering && <Link href="/students" className="btn-ghost">Clear</Link>}
        </form>
        <div className="flex flex-wrap items-baseline gap-2 border-b border-line bg-slate-50 px-3 py-2 text-[13px]" role="status">
          <b className="text-lg tabular-nums text-navy">{students.length}</b>
          <span>{students.length === 1 ? "student matches" : "students match"} {filtering ? "these filters" : "(all students)"}</span>
        </div>
        <div className="p-3">
          <DataGrid
            fileName="students"
            minWidth="min-w-[72rem]"
            empty="No students match."
            footer={<>Paid {inr(students.reduce((t, s) => t + Number(s.paid), 0))} · Pending {inr(students.reduce((t, s) => t + Number(s.balance), 0))}</>}
            columns={[
              { key: "student", label: "Student" }, { key: "enrol", label: "Enrollment no." }, { key: "mobile", label: "Mobile" },
              { key: "type", label: "Type" }, { key: "org", label: "College / company" }, { key: "course", label: "Course" },
              { key: "batch", label: "Batch" }, { key: "mode", label: "Mode" }, { key: "att", label: "Attendance %", align: "right" },
              { key: "paid", label: "Paid", align: "right" }, { key: "pending", label: "Pending", align: "right" },
              { key: "validity", label: "Validity" }, { key: "status", label: "Status" }, { key: "report", label: "Report" },
            ]}
            rows={students.map((s) => {
              const type = s.category === "college" ? "College" : s.category === "corporate" ? "Corporate" : "Normal";
              const org = orgName.get(s.college_id ?? s.client_id ?? "") ?? "";
              const validity = s.days_left === null ? "" : s.days_left < 0 ? "Expired" : `${s.days_left} days`;
              return {
                key: s.id,
                values: [s.full_name, s.enrollment_no, s.phone, type, org, s.course_name, s.batch_name, s.training_mode, s.attendance_pct, s.paid, s.balance, validity, s.status, ""],
                cells: [
                  <Link key="n" href={`/students/${s.id}`} className="font-medium text-navy hover:text-brand">{s.full_name}</Link>,
                  <span key="e" className="font-mono text-[11px]">{s.enrollment_no}</span>,
                  s.phone,
                  <Badge key="t" tone={s.category === "college" ? "blue" : s.category === "corporate" ? "green" : "amber"}>{type}</Badge>,
                  org,
                  <span key="c" className="block max-w-56 truncate">{s.course_name}</span>,
                  s.batch_name,
                  <span key="m" className="capitalize">{s.training_mode}</span>,
                  <span key="a" className="block min-w-24"><span className="text-xs tabular-nums">{s.attendance_pct}%</span><Progress value={s.attendance_pct} /></span>,
                  inr(s.paid),
                  s.balance > 0 ? <span key="p" className="text-brand">Due {inr(s.balance)}</span> : <span key="p" className="text-emerald-600">Fully paid</span>,
                  s.days_left === null ? "—" : s.days_left < 0 ? <Badge key="v" tone="red">Expired</Badge> : <Badge key="v" tone={s.days_left <= 7 ? "red" : s.days_left <= 30 ? "amber" : "slate"}>{s.days_left} days</Badge>,
                  <StatusBadge key="s" status={s.status} />,
                  <Link key="r" href={`/students/${s.id}/report`} className="text-xs font-medium text-navy underline hover:text-brand" title={`Download ${s.full_name}'s report`}>Download</Link>,
                ],
              };
            })}
          />
        </div>
      </Card>
    </>
  );
}
