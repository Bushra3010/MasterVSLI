import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, ModuleTabs, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { fmtDate, inr, todayISO } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { getSession, isSuperAdmin } from "@/lib/session";
import { Flash } from "@/components/student360";
import { finalPaymentId, STAGE_LABEL, STAGE_TONE, stageOf } from "@/lib/fees";
import type { PaymentSubmission } from "@/lib/types";
import { feeDues } from "@/lib/reminders";
import { ReminderForm } from "./reminder-form";
import { recordPaymentAction } from "../actions";
import { reversePaymentAction } from "../fee-actions";
import { cancelPaymentRequestAction, confirmPaymentRequestAction } from "../module-actions";

export const metadata = { title: "Fees management" };

export default async function FeesPage({ searchParams }: PageProps<"/fees">) {
  const sp = await searchParams;
  const filter = typeof sp.show === "string" ? sp.show : "due";
  const superAdmin = isSuperAdmin(await getSession());
  const account = sp.account === "kacha" && superAdmin ? "kacha" : "paka";
  const repo = await getRepo();
  const [{ vendors, allocations, installments, payments, students }, requests, dues, subs] = await Promise.all([
    repo.ledger(account), repo.paymentRequests(), feeDues(repo, "all"),
    repo.list<PaymentSubmission>("payment_submissions", { order: { column: "created_at", ascending: false } }).catch(() => [] as PaymentSubmission[]),
  ]);
  const openRequests = requests.filter((r) => r.status === "created");
  const student = new Map(students.map((s) => [s.id, s]));
  const vendor = new Map(vendors.map((v) => [v.id, v]));
  const allocVendor = new Map(allocations.map((a) => [a.id, a.vendor_id]));
  const today = todayISO();
  const instIds = new Set(installments.map((i) => i.id));
  const awaiting = subs.filter((x) => x.status === "pending" && (!x.installment_id || instIds.has(x.installment_id)));
  const proofOf = new Map(subs.filter((x) => x.payment_id && x.document_id).map((x) => [x.payment_id!, x.document_id!]));
  // The payment that cleared a student's balance is billed as the GST tax invoice; the others get payment receipts.
  const invoiceIds = new Set(
    [...new Set(payments.map((p) => p.student_id))].map((sid) => {
      const own = installments.filter((i) => i.student_id === sid);
      const balance = own.reduce((a, i) => a + Number(i.amount) - Number(i.paid_amount), 0);
      return own.length ? finalPaymentId({ balance }, payments.filter((p) => p.student_id === sid)) : null;
    }).filter(Boolean) as string[],
  );

  const total = installments.reduce((a, i) => a + Number(i.amount), 0);
  const paid = installments.reduce((a, i) => a + Number(i.paid_amount), 0);
  const overdue = installments.filter((i) => i.status !== "paid" && i.due_date < today);

  const tree = vendors
    .filter((v) => !v.parent_id)
    .map((v) => {
      const inst = installments.filter((i) => allocVendor.get(i.allocation_id) === v.id);
      const subs = vendors
        .filter((s) => s.parent_id === v.id)
        .map((s) => {
          const si = inst.filter((i) => i.sub_vendor_id === s.id);
          return { s, total: si.reduce((a, i) => a + Number(i.amount), 0), paid: si.reduce((a, i) => a + Number(i.paid_amount), 0), count: si.length };
        });
      return {
        v,
        allocated: allocations.filter((a) => a.vendor_id === v.id).reduce((a, x) => a + Number(x.amount), 0),
        paid: inst.reduce((a, i) => a + Number(i.paid_amount), 0),
        students: new Set(inst.map((i) => i.student_id)).size,
        subs,
      };
    });

  const shown = installments
    .filter((i) => (filter === "due" ? i.status !== "paid" : filter === "overdue" ? i.status !== "paid" && i.due_date < today : true))
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .slice(0, 300);

  return (
    <>
      <PageHeader
        title="Fees Management 360°"
        subtitle="Each student fee is split across vendors; vendor shares are collected in installments via sub-vendors."
        tabs={
          <ModuleTabs
            label="Fee accounts"
            items={[
              { href: "/fees?account=paka", label: "🏛 Paka (Institute account)", active: account === "paka" },
              ...(superAdmin ? [{ href: "/fees?account=kacha", label: "🔒 Kacha (Other accounts)", active: account === "kacha" }] : []),
            ]}
          />
        }
      />
      <Flash sp={sp} />
      <p className={`mb-4 rounded-[9px] border px-3 py-2 text-xs ${account === "kacha" ? "border-orange-200 bg-orange-50 text-orange-800" : "border-[#dce4ed] bg-white text-muted"}`}>
        {account === "kacha" ? "Vendor / sub-vendor / partner accounts: visible only to super admins." : superAdmin ? "Official MasterVLSI account (GST invoice / official receipt)." : "Official MasterVLSI account."}
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total billed" value={inr(total)} />
        <Stat label="Collected" value={inr(paid)} tone="green" />
        <Stat label="Outstanding" value={inr(total - paid)} tone="amber" />
        <Stat label="Overdue installments" value={overdue.length} tone="red" hint={inr(overdue.reduce((a, i) => a + Number(i.amount) - Number(i.paid_amount), 0))} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        {tree.map(({ v, allocated, paid, students: n, subs }) => (
          <Card key={v.id} title={v.name} actions={<span className="text-xs text-muted">{n} students</span>}>
            <div className="flex items-end justify-between">
              <div>
                <div className="text-xs text-muted">Allocated</div>
                <div className="text-xl font-semibold tabular-nums text-navy">{inr(allocated)}</div>
              </div>
              <div className="text-right">
                <div className="text-xs text-muted">Received</div>
                <div className="text-xl font-semibold tabular-nums text-emerald-600">{inr(paid)}</div>
              </div>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-emerald-500" style={{ width: `${allocated ? (100 * paid) / allocated : 0}%` }} />
            </div>
            {subs.length > 0 && (
              <div className="mt-4 overflow-x-auto rounded-[6px] border border-[#dce4ed]">
                <table className="table">
                  <thead><tr><th>Sub-vendor</th><th>Contact</th><th className="text-right">Collected / due</th><th className="text-right">Installments</th></tr></thead>
                  <tbody>
                    {subs.map(({ s, total, paid, count }) => (
                      <tr key={s.id}>
                        <td className="font-medium">{s.name}</td>
                        <td className="text-xs text-muted">{[s.contact_person, s.phone].filter(Boolean).join(" · ") || "No contact details"}</td>
                        <td className="text-right tabular-nums">{inr(paid)} <span className="text-muted">/ {inr(total)}</span></td>
                        <td className="text-right tabular-nums">{count} installments</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        ))}
      </div>

      <Card
        title="Installments"
        className="mt-5"
        bodyClass="p-3"
        actions={
          <nav aria-label="Installment filter" className="flex gap-1 rounded-[9px] border border-[#dce4ed] bg-[#eef3f8] p-1 text-[12px]">
            {["due", "overdue", "all"].map((f) => (
              <Link key={f} href={`/fees?show=${f}&account=${account}`} aria-current={filter === f ? "page" : undefined} className={`rounded-[6px] px-2.5 py-0.5 capitalize ${filter === f ? "bg-[#20354b] font-medium text-white" : "text-[#20354b] hover:bg-white"}`}>{f}</Link>
            ))}
          </nav>
        }
      >
        <DataGrid
          fileName={`installments-${filter}`}
          minWidth="min-w-[60rem]"
          empty="No installments here."
          footer={<>Amount {inr(shown.reduce((t, i) => t + Number(i.amount), 0))} · Received {inr(shown.reduce((t, i) => t + Number(i.paid_amount), 0))} · Balance {inr(shown.reduce((t, i) => t + Number(i.amount) - Number(i.paid_amount), 0))}</>}
          columns={[
            { key: "student", label: "Student" }, { key: "vendor", label: "Vendor → sub-vendor" }, { key: "seq", label: "#", align: "right" }, { key: "due", label: "Due" },
            { key: "amount", label: "Amount", align: "right" }, { key: "paid", label: "Paid", align: "right" }, { key: "status", label: "Status" }, { key: "pay", label: "Record payment" },
          ]}
          rows={shown.map((i) => {
            const s = student.get(i.student_id);
            const status = i.status !== "paid" && i.due_date < today ? "overdue" : i.status;
            const route = `${vendor.get(allocVendor.get(i.allocation_id) ?? "")?.name ?? ""} → ${vendor.get(i.sub_vendor_id ?? "")?.name ?? "Direct"}`;
            return {
              key: i.id,
              values: [s?.full_name, route, i.seq, i.due_date, Number(i.amount), Number(i.paid_amount), status, ""],
              cells: [
                <Link key="s" href={`/students/${i.student_id}`} className="font-medium hover:text-brand">{s?.full_name}</Link>,
                <span key="v" className="text-xs">{route}</span>,
                i.seq,
                <span key="d" className="whitespace-nowrap">{fmtDate(i.due_date)}</span>,
                inr(i.amount),
                inr(i.paid_amount),
                <StatusBadge key="st" status={status} />,
                i.status !== "paid" ? (
                  <form key="f" action={recordPaymentAction} className="flex items-center gap-1">
                    <input type="hidden" name="installment_id" value={i.id} />
                    <input name="amount" type="number" defaultValue={Number(i.amount) - Number(i.paid_amount)} aria-label="Amount received" className="input w-24 py-1" />
                    <select name="mode" aria-label="Payment mode" className="input w-auto py-1">
                      <option>UPI</option><option>Bank Transfer</option><option>Card</option><option>Cash</option><option>Cheque</option>
                    </select>
                    <input name="reference" placeholder="Txn ref" aria-label="Transaction reference" className="input w-28 py-1" />
                    <button className="btn-primary py-1">Save</button>
                  </form>
                ) : "",
              ],
            };
          })}
        />
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title={<>Fee reminders <Badge tone="red">{dues.filter((d) => d.overdue).length} overdue</Badge> <Badge tone="amber">{dues.filter((d) => !d.overdue).length} due soon</Badge></>} bodyClass="p-3">
          <DataGrid
            fileName="fee-reminders"
            empty="No overdue or upcoming installments."
            footer={<>Due {inr(dues.slice(0, 50).reduce((t, x) => t + x.amount, 0))}</>}
            columns={[{ key: "student", label: "Student" }, { key: "amount", label: "Amount", align: "right" }, { key: "due", label: "Due" }, { key: "status", label: "Status" }, { key: "remind", label: "Remind" }]}
            rows={dues.slice(0, 50).map((d) => ({
              key: d.student.id,
              values: [`${d.student.full_name} ${d.student.phone ?? ""}`, d.amount, d.due, d.overdue ? "overdue" : "due soon", ""],
              cells: [
                <span key="s"><Link href={`/students/${d.student.id}`} className="font-medium hover:text-brand">{d.student.full_name}</Link><span className="block text-[11px] text-muted">{d.student.phone}</span></span>,
                inr(d.amount),
                <span key="d" className="whitespace-nowrap">{fmtDate(d.due)}</span>,
                <Badge key="b" tone={d.overdue ? "red" : "amber"}>{d.overdue ? "overdue" : "due soon"}</Badge>,
                <ReminderForm key="r" studentId={d.student.id} compact />,
              ],
            }))}
          />
        </Card>
        <Card title="Bulk reminder">
          <ReminderForm />
          <p className="mt-2 text-[11px] text-muted">Reminders also go out automatically every morning (due in 3 days and overdue) when WhatsApp, SMS or email is set up in Settings.</p>
        </Card>
      </div>

      <Card title={<>Online payment requests <Badge tone="amber">{openRequests.length} awaiting</Badge></>} className="mt-5" bodyClass="p-0">
        <p className="border-b border-line px-4 py-2 text-xs text-muted">
          Students pay from their portal. Razorpay payments are confirmed automatically; UPI payments need the UTR from your bank statement.
        </p>
        <div className="p-3">
          <DataGrid
            fileName="online-payment-requests"
            empty="No online payments yet."
            footer={<>Awaiting {inr(openRequests.reduce((t, r) => t + Number(r.amount), 0))} · Paid {inr(requests.filter((r) => r.status === "paid").reduce((t, r) => t + Number(r.amount), 0))}</>}
            columns={[{ key: "start", label: "Started" }, { key: "student", label: "Student" }, { key: "amount", label: "Amount", align: "right" }, { key: "method", label: "Method" }, { key: "status", label: "Status" }, { key: "confirm", label: "Confirm" }]}
            rows={requests.slice(0, 100).map((r) => {
              const st = r.status === "created" ? "awaiting" : r.status;
              return {
                key: r.id,
                values: [r.created_at?.slice(0, 10), student.get(r.student_id)?.full_name, Number(r.amount), r.provider.toUpperCase(), `${st} ${r.paid_reference ?? ""}`, ""],
                cells: [
                  <span key="d" className="whitespace-nowrap">{fmtDate(r.created_at)}</span>,
                  student.get(r.student_id)?.full_name,
                  inr(r.amount),
                  <span key="m" className="uppercase">{r.provider}</span>,
                  <span key="s"><Badge tone={r.status === "paid" ? "green" : r.status === "cancelled" ? "slate" : "amber"}>{st}</Badge>{r.paid_reference && <span className="block font-mono text-[10px] text-muted">{r.paid_reference}</span>}</span>,
                  r.status === "created" && r.provider === "upi" ? (
                    <div key="c" className="flex items-center gap-1">
                      <form action={confirmPaymentRequestAction.bind(null, r.id)} className="flex items-center gap-1">
                        <input name="reference" required minLength={4} placeholder="UTR / txn no." aria-label="UPI transaction reference" className="input w-32 py-1" />
                        <button className="btn-primary py-1">Confirm</button>
                      </form>
                      <form action={cancelPaymentRequestAction.bind(null, r.id)}><button className="text-xs text-muted hover:text-brand">Cancel</button></form>
                    </div>
                  ) : r.status === "created" && r.provider === "razorpay" ? <span key="c" className="text-xs text-muted">Waiting for Razorpay</span> : "",
                ],
              };
            })}
          />
        </div>
      </Card>

      <Card title={<>Payments awaiting approval <Badge tone="amber">{awaiting.length}</Badge></>} className="mt-5" bodyClass="p-3" actions={<Link href="/student-desk?tab=payments" className="text-xs font-medium text-brand underline">Approve in Student Desk →</Link>}>
        <DataGrid
          fileName="fee-payments-awaiting"
          empty="Nothing waiting for approval."
          footer={<>Awaiting {inr(awaiting.reduce((t, x) => t + Number(x.amount), 0))}</>}
          columns={[{ key: "date", label: "Paid on" }, { key: "student", label: "Student" }, { key: "amount", label: "Amount", align: "right" }, { key: "mode", label: "Mode · reference" }, { key: "proof", label: "Screenshot" }, { key: "stage", label: "Stage" }]}
          rows={awaiting.map((x) => ({
            key: x.id,
            values: [x.paid_on, student.get(x.student_id)?.full_name, Number(x.amount), `${x.mode} ${x.reference ?? ""}`, x.document_id ? "View" : "", STAGE_LABEL[stageOf(x)]],
            cells: [
              <span key="d" className="whitespace-nowrap">{fmtDate(x.paid_on)}</span>,
              <Link key="s" href={`/students/${x.student_id}?tab=finance`} className="font-medium hover:text-brand">{student.get(x.student_id)?.full_name ?? "—"}</Link>,
              inr(x.amount),
              <span key="m" className="text-xs">{x.mode}{x.reference ? <span className="font-mono text-muted"> · {x.reference}</span> : ""}</span>,
              x.document_id ? <a key="p" href={`/api/documents/${x.document_id}`} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand underline">View</a> : <span key="p" className="text-xs text-muted">—</span>,
              <Badge key="st" tone={STAGE_TONE[stageOf(x)]}>{STAGE_LABEL[stageOf(x)]}</Badge>,
            ],
          }))}
        />
      </Card>

      <Card title="Recent payments" className="mt-5" bodyClass="p-3">
        <DataGrid
          fileName={`fee-payments-${account}`}
          empty="No payments yet."
          footer={<>Received {inr(payments.slice(0, 200).reduce((t, p) => t + Number(p.amount), 0))}</>}
          columns={[{ key: "date", label: "Date" }, { key: "student", label: "Student" }, { key: "amount", label: "Amount", align: "right" }, { key: "mode", label: "Mode" }, { key: "ref", label: "Reference" }, { key: "receipt", label: "" }]}
          rows={payments.slice(0, 200).map((p) => ({
            key: p.id,
            values: [p.paid_at?.slice(0, 10), student.get(p.student_id)?.full_name, Number(p.amount), p.mode, p.reference, ""],
            cells: [
              <span key="d" className="whitespace-nowrap">{fmtDate(p.paid_at)}</span>,
              student.get(p.student_id)?.full_name,
              inr(p.amount),
              p.mode,
              <span key="r" className="font-mono text-xs text-muted">{p.reference ?? "—"}</span>,
              <span key="l" className="block text-xs">
                <Link href={`/fees/receipt/${p.id}`} className="font-medium text-brand hover:underline">{invoiceIds.has(p.id) ? "Tax invoice" : "Receipt"}</Link>
                {proofOf.get(p.id) && <> · <a href={`/api/documents/${proofOf.get(p.id)}`} target="_blank" rel="noreferrer" className="text-brand underline">Screenshot</a></>}
                {superAdmin && (
                  <form action={reversePaymentAction.bind(null, p.id)} className="mt-1 flex items-center gap-1">
                    <input type="hidden" name="back" value={`/fees?account=${account}`} />
                    <input name="reason" required minLength={3} placeholder="Reason" aria-label="Reason to reverse" className="input w-28 py-1 text-xs" />
                    <button className="btn border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs text-amber-800">Reverse</button>
                  </form>
                )}
              </span>,
            ],
          }))}
        />
      </Card>
    </>
  );
}
