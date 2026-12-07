import Link from "@/components/link";
import { FormActions, FormGrid, FormGroup, FormSection, SelectField, TextField } from "@/components/form-sections";
import { Flash } from "@/components/student360";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, ModuleTabs, PageHeader, Stat } from "@/components/ui";
import { fmtDate, inr, istDateTime, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { getStore, isSuperAdmin, requireStaff } from "@/lib/session";
import { STAGE_LABEL, STAGE_TONE, stageOf } from "@/lib/fees";
import { createStudent360Repo } from "@/lib/student360";
import { REQUEST_TONE, requestKindLabel, type Installment } from "@/lib/types";
import { ZoomApprovals } from "./zoom-tab";
import { decidePaymentAction, decideRequestAction, saveInterviewAction, setInterviewStatusAction } from "./actions";
import { reversePaymentAction } from "../fee-actions";

export const metadata = { title: "Student desk" };

const TABS = [
  ["payments", "Payment verification"],
  ["requests", "Requests & certificates"],
  ["interviews", "Interviews"],
  ["zoom", "Zoom approvals"],
] as const;
const IV_TONE = { scheduled: "blue", attended: "green", missed: "red", cancelled: "slate" } as const;

export default async function StudentDesk({ searchParams }: PageProps<"/student-desk">) {
  const sp = await searchParams;
  const me = await requireStaff();
  const superAdmin = isSuperAdmin(me);
  const tab = TABS.some(([k]) => k === sp.tab) ? (sp.tab as string) : "payments";
  const db = await getStore();
  const r360 = createStudent360Repo(db);
  const repo = await getRepo();
  const [students, subs, requests, interviews] = await Promise.all([repo.students({ status: "all" }), r360.submissions(), r360.requests(), r360.interviews()]);
  const name = new Map(students.map((s) => [s.id, s]));
  const who = (id: string) => {
    const s = name.get(id);
    return s ? <Link href={`/students/${id}`} className="font-medium text-navy hover:underline">{s.full_name}<div className="font-mono text-[11px] font-normal text-muted">{s.enrollment_no}</div></Link> : <span className="text-muted">—</span>;
  };
  const plain = (id: string) => { const s = name.get(id); return s ? `${s.full_name} ${s.enrollment_no}` : ""; };
  const pendingSubs = subs.filter((x) => x.status === "pending");
  const decided = subs.filter((x) => x.status !== "pending").sort((a, b) => String(b.decided_at ?? "").localeCompare(String(a.decided_at ?? ""))).slice(0, 15);
  const openReq = requests.filter((r) => r.status === "open" || r.status === "in_progress");
  const instIds = [...new Set(pendingSubs.map((x) => x.installment_id).filter(Boolean))] as string[];
  const insts = instIds.length ? await db.select<Installment>("installments", { in: { id: instIds } }) : [];
  const now = todayISO();
  const upcoming = interviews.filter((i) => i.status === "scheduled");
  const explained = interviews.filter((i) => i.status === "missed").sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at));
  const count: Record<string, number> = { payments: pendingSubs.length, requests: openReq.length, interviews: upcoming.length };

  return (
    <>
      <PageHeader
        title="Student Desk & Approvals 360°"
        subtitle="Verify student payments, act on requests and certificates, and schedule interviews. Students see each update in their portal."
        tabs={<ModuleTabs label="Desk sections" items={TABS.map(([k, l]) => ({ href: `/student-desk?tab=${k}`, label: <>{l}{count[k] !== undefined && <span className="ml-1 rounded-full bg-black/15 px-1.5 text-[11px]">{count[k]}</span>}</>, active: k === tab }))} />}
      />
      <Flash sp={sp} />
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Payments to verify" value={pendingSubs.length} tone="amber" hint={`${pendingSubs.filter((x) => stageOf(x) === "staff_approved").length} awaiting super admin`} />
        <Stat label="Amount to verify" value={inr(pendingSubs.reduce((a, x) => a + Number(x.amount), 0))} tone="blue" />
        <Stat label="Open requests" value={openReq.length} tone="amber" />
        <Stat label="Certificate requests" value={openReq.filter((r) => r.kind === "certificate").length} />
        <Stat label="Upcoming interviews" value={upcoming.length} tone="green" />
        <Stat label="Missed, not explained" value={explained.filter((i) => !i.explanation).length} tone="red" />
      </div>

      {tab === "zoom" && <ZoomApprovals db={db} sp={sp} />}

      {tab === "payments" && (
        <>
          <p className="mb-3 rounded-[9px] border border-[#dce4ed] bg-white px-3 py-2 text-xs text-muted">
            Two layers: staff (or admin) approve first, then a super admin gives the final approval — a super admin may also approve on their own.
            The paid amount, balance and receipt change only at the final approval. A super admin can reverse an approved payment to recheck it.
          </p>
          <Card title={`Waiting for verification (${pendingSubs.length})`} bodyClass="p-0 overflow-x-auto">
            <div className="p-3">
              <DataGrid
                fileName="payments-to-verify"
                minWidth="min-w-[68rem]"
                empty="Nothing waiting. All payments verified."
                footer={<>Pending {inr(pendingSubs.reduce((a, x) => a + Number(x.amount), 0))}</>}
                columns={[
                  { key: "s", label: "Student" }, { key: "i", label: "Installment" }, { key: "a", label: "Amount", align: "right" }, { key: "m", label: "Mode · reference" },
                  { key: "p", label: "Paid on" }, { key: "pr", label: "Screenshot" }, { key: "st", label: "Stage" }, { key: "d", label: "Office decision" },
                ]}
                rows={pendingSubs.map((x) => {
                  const inst = insts.find((i) => i.id === x.installment_id);
                  const stage = stageOf(x);
                  const waitingForSuper = stage === "staff_approved" && !superAdmin;
                  return {
                    key: x.id,
                    values: [plain(x.student_id), inst ? `#${inst.seq} due ${inst.due_date}` : "", Number(x.amount), `${x.mode}${x.reference ? ` · ${x.reference}` : ""} ${x.note ?? ""}`, x.paid_on, x.document_id ? "View" : "", STAGE_LABEL[stage], ""],
                    cells: [
                      who(x.student_id),
                      <span key="i" className="text-xs">{inst ? <>#{inst.seq} · due {fmtDate(inst.due_date)}<div className="text-muted">balance {inr(Number(inst.amount) - Number(inst.paid_amount))}</div></> : "—"}</span>,
                      <span key="a" className="font-medium">{inr(Number(x.amount))}</span>,
                      <span key="m" className="text-xs">{x.mode}{x.reference ? ` · ${x.reference}` : ""}{x.note && <div className="text-muted">{x.note}</div>}</span>,
                      <span key="p" className="whitespace-nowrap">{fmtDate(x.paid_on)}</span>,
                      x.document_id ? <a key="pr" href={`/api/documents/${x.document_id}`} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand underline">View</a> : <span key="pr" className="text-xs text-muted">—</span>,
                      <span key="st" className="text-xs">
                        <Badge tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage]}</Badge>
                        {stage === "staff_approved" && <div className="text-muted">by {x.decided_by} · {fmtDate(x.decided_at)}</div>}
                        {x.office_note && <div className="max-w-56 text-muted">{x.office_note}</div>}
                      </span>,
                      <form key="d" className="flex flex-wrap items-center gap-1">
                        <input name="office_note" placeholder="Note (optional)" aria-label="Office note" className="input w-36 py-1 text-xs" />
                        {waitingForSuper ? (
                          <span className="text-[11px] text-muted">Waiting for super admin</span>
                        ) : (
                          <button formAction={decidePaymentAction.bind(null, x.id, true)} className="btn bg-emerald-600 px-2 py-1 text-xs text-white">{superAdmin ? "Approve (final)" : "Approve (staff)"}</button>
                        )}
                        <button formAction={decidePaymentAction.bind(null, x.id, false)} className="btn border border-red-200 px-2 py-1 text-xs text-red-700">Reject</button>
                      </form>,
                    ],
                  };
                })}
              />
            </div>
          </Card>
          <Card title="Recently decided" className="mt-5" bodyClass="p-0 overflow-x-auto">
            <div className="p-3">
              <DataGrid
                fileName="payments-decided"
                minWidth="min-w-[60rem]"
                empty="Nothing decided yet."
                columns={[
                  { key: "s", label: "Student" }, { key: "a", label: "Amount", align: "right" }, { key: "r", label: "Reference" }, { key: "pr", label: "Screenshot" },
                  { key: "d", label: "Decision" }, { key: "b", label: "By" }, { key: "w", label: "When" }, { key: "x", label: superAdmin ? "Receipt · reverse" : "Receipt" },
                ]}
                rows={decided.map((x) => ({
                  key: x.id,
                  values: [plain(x.student_id), Number(x.amount), `${x.mode} ${x.reference ?? ""}`, x.document_id ? "View" : "", `${x.status} ${x.office_note ?? ""}`, x.decided_by, x.decided_at?.slice(0, 10), ""],
                  cells: [
                    who(x.student_id),
                    inr(Number(x.amount)),
                    <span key="r" className="text-xs">{x.mode}{x.reference ? ` · ${x.reference}` : ""}</span>,
                    x.document_id ? <a key="pr" href={`/api/documents/${x.document_id}`} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand underline">View</a> : <span key="pr" className="text-xs text-muted">—</span>,
                    <span key="d"><Badge tone={x.status === "approved" ? "green" : "red"}>{x.status}</Badge>{x.office_note && <div className="max-w-64 text-[11px] text-muted">{x.office_note}</div>}</span>,
                    <span key="b" className="text-xs">{x.decided_by}</span>,
                    <span key="w" className="text-xs">{fmtDate(x.decided_at)}</span>,
                    <span key="x" className="block text-xs">
                      {x.payment_id && <Link href={`/fees/receipt/${x.payment_id}`} className="font-medium text-brand underline">Receipt</Link>}
                      {superAdmin && x.status === "approved" && x.payment_id && (
                        <form action={reversePaymentAction.bind(null, x.payment_id)} className="mt-1 flex flex-wrap items-center gap-1">
                          <input type="hidden" name="back" value="/student-desk?tab=payments" />
                          <input name="reason" required minLength={3} placeholder="Reason to reverse" aria-label="Reason to reverse" className="input w-36 py-1 text-xs" />
                          <button className="btn border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800">Reverse</button>
                        </form>
                      )}
                    </span>,
                  ],
                }))}
              />
            </div>
          </Card>
        </>
      )}

      {tab === "requests" && (
        <Card title={`Open requests (${openReq.length})`} bodyClass="p-0 overflow-x-auto">
          <div className="p-3">
            <DataGrid
              fileName="student-requests"
              minWidth="min-w-[60rem]"
              empty="No requests yet."
              columns={[{ key: "s", label: "Student" }, { key: "r", label: "Raised" }, { key: "t", label: "Type" }, { key: "q", label: "Request" }, { key: "st", label: "Status" }, { key: "a", label: "Respond" }]}
              rows={[...openReq, ...requests.filter((r) => !openReq.includes(r)).slice(0, 10)].map((r) => ({
                key: r.id,
                values: [plain(r.student_id), r.created_at?.slice(0, 10), requestKindLabel(r.kind), `${r.subject} ${r.details ?? ""}`, `${r.status.replace("_", " ")} ${r.decided_by ?? ""}`, ""],
                cells: [
                  who(r.student_id),
                  <span key="r" className="whitespace-nowrap">{fmtDate(r.created_at)}</span>,
                  <span key="t" className="text-xs">{requestKindLabel(r.kind)}</span>,
                  <span key="q"><div className="font-medium">{r.subject}</div>{r.details && <div className="max-w-xs text-[11px] text-muted">{r.details}</div>}</span>,
                  <span key="st"><Badge tone={REQUEST_TONE[r.status]}>{r.status.replace("_", " ")}</Badge>{r.decided_by && <div className="text-[11px] text-muted">{r.decided_by}</div>}</span>,
                  <span key="a" className="block">
                    <form action={decideRequestAction.bind(null, r.id)} className="flex flex-wrap items-center gap-1">
                      <select name="status" defaultValue={r.status === "open" ? (r.kind === "certificate" || r.kind === "validity_extension" ? "approved" : "closed") : r.status} aria-label="Status" className="input w-auto py-1 text-xs">
                        <option value="in_progress">In progress</option>
                        <option value="approved">Approve</option>
                        <option value="rejected">Reject</option>
                        <option value="closed">Close</option>
                      </select>
                      <input name="response" defaultValue={r.response ?? ""} placeholder="Reply to student" aria-label="Reply" className="input w-44 py-1 text-xs" />
                      <button className="btn-navy px-2 py-1 text-xs">Save</button>
                    </form>
                    {r.kind === "validity_extension" && r.status !== "approved" && <div className="mt-1 text-[11px] text-muted">Approving extends validity by {String(r.data?.months ?? 3)} months and restores access.</div>}
                    {r.kind === "certificate" && <Link href={`/documents?subject=student:${r.student_id}`} className="mt-1 inline-block text-[11px] text-brand underline">Issue the certificate →</Link>}
                  </span>,
                ],
              }))}
            />
          </div>
        </Card>
      )}

      {tab === "interviews" && (
        <div className="grid gap-5 xl:grid-cols-[1fr_1.6fr]">
          <FormSection title="Schedule an interview" className="self-start">
            <form action={saveInterviewAction}>
              <FormGroup title="Interview" first>
                <FormGrid cols={2}>
                  <SelectField id="student_id" label="Student" name="student_id" required blank="Choose a student…" wide options={students.filter((s) => s.status === "active").map((s) => [s.id, `${s.full_name} · ${s.enrollment_no}`] as const)} />
                  <TextField id="company" label="Company" name="company" required />
                  <TextField id="role" label="Role" name="role" />
                  <TextField id="round" label="Round" name="round" placeholder="e.g. Technical round 1" />
                  <SelectField id="mode" label="Mode" name="mode" options={["Online", "Offline", "Telephonic"]} />
                </FormGrid>
              </FormGroup>
              <FormGroup title="Schedule & venue">
                <FormGrid cols={2}>
                  <TextField id="date" label="Date" name="date" type="date" required min={now} />
                  <TextField id="time" label="Time (IST)" name="time" type="time" value="10:00" />
                  <TextField id="location" label="Venue / meeting link" name="location" wide />
                  <TextField id="call_letter_url" label="Call letter link (https://)" name="call_letter_url" type="url" wide />
                </FormGrid>
              </FormGroup>
              <FormActions><button className="btn-primary">Schedule interview</button></FormActions>
            </form>
          </FormSection>
          <div className="space-y-5">
            <Card title={`Upcoming & open (${upcoming.length})`} bodyClass="p-0 overflow-x-auto">
              <div className="p-3">
                <DataGrid
                  fileName="interviews-upcoming"
                  empty="No interviews scheduled."
                  columns={[{ key: "s", label: "Student" }, { key: "i", label: "Interview" }, { key: "u", label: "Update" }]}
                  rows={upcoming.map((i) => ({
                    key: i.id,
                    values: [plain(i.student_id), `${i.company}${i.round ? ` · ${i.round}` : ""} ${i.scheduled_at?.slice(0, 10)} ${i.mode ?? ""}`, ""],
                    cells: [
                      who(i.student_id),
                      <span key="i"><div className="font-medium">{i.company}{i.round ? ` · ${i.round}` : ""}</div><div className="text-[11px] text-muted">{istDateTime(i.scheduled_at)}{i.mode ? ` · ${i.mode}` : ""}</div></span>,
                      <form key="u" action={setInterviewStatusAction.bind(null, i.id)} className="flex flex-wrap items-center gap-1">
                        <select name="status" aria-label="Status" className="input w-auto py-1 text-xs"><option value="attended">Attended</option><option value="missed">Missed</option><option value="cancelled">Cancelled</option></select>
                        <input name="outcome" placeholder="Outcome" aria-label="Outcome" className="input w-32 py-1 text-xs" />
                        <button className="btn-navy px-2 py-1 text-xs">Save</button>
                      </form>,
                    ],
                  }))}
                />
              </div>
            </Card>
            <Card title={`Missed interviews & explanations (${explained.length})`} bodyClass="p-0 overflow-x-auto">
              <div className="p-3">
                <DataGrid
                  fileName="interviews-missed"
                  empty="No missed interviews."
                  columns={[{ key: "s", label: "Student" }, { key: "i", label: "Interview" }, { key: "e", label: "Explanation" }]}
                  rows={explained.map((i) => ({
                    key: i.id,
                    values: [plain(i.student_id), `${i.company} ${i.scheduled_at?.slice(0, 10)}`, i.explanation ?? "Waiting for student"],
                    cells: [
                      who(i.student_id),
                      <span key="i"><div className="font-medium">{i.company}</div><div className="text-[11px] text-muted">{istDateTime(i.scheduled_at)}</div></span>,
                      <span key="e" className="text-xs">{i.explanation ? <>{i.explanation}<div className="text-muted">{fmtDate(i.explained_at)}</div></> : <Badge tone="red">Waiting for student</Badge>}</span>,
                    ],
                  }))}
                />
              </div>
            </Card>
            <Card title="Recent interview results" bodyClass="p-0 overflow-x-auto">
              <div className="p-3">
                <DataGrid
                  fileName="interview-results"
                  empty="No results yet."
                  columns={[{ key: "s", label: "Student" }, { key: "c", label: "Company" }, { key: "st", label: "Status" }, { key: "o", label: "Outcome" }]}
                  rows={interviews.filter((i) => i.status === "attended" || i.status === "cancelled").slice(-8).reverse().map((i) => ({
                    key: i.id,
                    values: [plain(i.student_id), i.company, i.status, i.outcome],
                    cells: [who(i.student_id), i.company, <Badge key="st" tone={IV_TONE[i.status]}>{i.status}</Badge>, <span key="o" className="text-xs">{i.outcome ?? "—"}</span>],
                  }))}
                />
              </div>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
