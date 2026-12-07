import Link from "@/components/link";
import { notFound } from "next/navigation";
import { DataGrid } from "@/components/data-grid";
import { FormActions, FormGrid, FormGroup, RecordEditor, RecordHeader, TextField } from "@/components/form-sections";
import { RecordForm, RecordTabs, RecordTabStrip, TabLink, TabPanel } from "@/components/record-tabs";
import { Badge, PageHeader } from "@/components/ui";
import { fmtDate, inr } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { isAdmin, requireStaff } from "@/lib/session";
import type { AuditRow, InstallmentStatus } from "@/lib/types";
import { saveVendorAction } from "../../actions";
import { AddForm, AuditRegister, Block, FieldTable, Panel, Register, SummaryCard } from "../../courses/record-parts";

const instTone = (s: InstallmentStatus) => (s === "paid" ? "green" : s === "partial" ? "blue" : s === "overdue" ? "red" : "amber");

/** A vendor (or sub-vendor), laid out like ERP 360's record pages. */
export async function VendorRecord({ id, initial }: { id: string; initial?: string }) {
  const session = await requireStaff();
  const repo = await getRepo();
  const [{ vendors, allocations, installments, payments, students }, entries] = await Promise.all([repo.ledger(), repo.financeEntries()]);
  const v = vendors.find((x) => x.id === id);
  if (!v) notFound();
  const parent = v.parent_id ? vendors.find((x) => x.id === v.parent_id) : undefined;
  const isSub = Boolean(v.parent_id);
  const subs = vendors.filter((x) => x.parent_id === v.id);
  const subName = new Map(vendors.map((x) => [x.id, x.name]));
  const student = new Map(students.map((s) => [s.id, s]));

  const allocIds = new Set(allocations.filter((a) => a.vendor_id === v.id).map((a) => a.id));
  const inst = isSub ? installments.filter((i) => i.sub_vendor_id === v.id) : installments.filter((i) => allocIds.has(i.allocation_id));
  const myAllocIds = new Set(inst.map((i) => i.allocation_id));
  const allocs = isSub ? allocations.filter((a) => myAllocIds.has(a.id)) : allocations.filter((a) => a.vendor_id === v.id);
  const instIds = new Set(inst.map((i) => i.id));
  const instById = new Map(inst.map((i) => [i.id, i]));
  const pays = payments.filter((p) => instIds.has(p.installment_id));
  const settlements = entries.filter((e) => e.kind === "settlement" && e.vendor_id === v.id);

  const due = inst.reduce((a, i) => a + Number(i.amount), 0);
  const allocated = isSub ? due : allocs.reduce((a, x) => a + Number(x.amount), 0);
  const received = inst.reduce((a, i) => a + Number(i.paid_amount), 0);
  const settled = settlements.reduce((a, e) => a + Number(e.amount), 0);
  const studentCount = new Set(inst.map((i) => i.student_id)).size;
  const overdue = inst.filter((i) => i.status === "overdue");

  const audited = new Set([v.id, ...subs.map((s) => s.id)]);
  const history = isAdmin(session)
    ? (await repo.list<AuditRow>("audit_log", { eq: { table_name: "vendors" }, order: { column: "at", ascending: false }, limit: 300 }).catch(() => [] as AuditRow[])).filter((r) => r.record_id && audited.has(r.record_id))
    : [];

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "details", label: isSub ? "Sub-vendor Details" : "Vendor Details" },
    ...(isSub ? [] : [{ id: "subvendors", label: `Sub-vendors (${subs.length})` }]),
    { id: "students", label: "Students & Allocations" },
    { id: "installments", label: "Installments & Collections" },
    { id: "settlements", label: "Settlements" },
    { id: "history", label: "History" },
  ];
  const studentLink = (sid: string) => {
    const s = student.get(sid);
    return <Link href={`/students/${sid}`} className="font-medium text-navy hover:text-brand">{s?.full_name ?? sid}</Link>;
  };

  return (
    <RecordTabs tabs={tabs} initial={initial}>
      <PageHeader
        title="Vendor & Sub-vendor Management 360°"
        subtitle={`${v.name}${parent ? ` · sub-vendor of ${parent.name}` : ""}`}
        actions={<><Link href="/vendors" className="btn-ghost">All Vendors</Link>{parent && <Link href={`/vendors/${parent.id}`} className="btn-ghost">{parent.name}</Link>}</>}
        tabs={<RecordTabStrip label="Vendor sections" />}
      />
      <RecordHeader name={v.name} code={isSub ? "Sub-vendor" : "Vendor"} status={<Badge tone={received - settled > 0 && !isSub ? "amber" : "green"}>{isSub ? `${studentCount} students` : received - settled > 0 ? `${inr(received - settled)} to settle` : "Settled"}</Badge>}>
        <span className="text-[12px] text-[#475569]">{[v.contact_person, v.phone, v.email].filter(Boolean).join(" · ") || "No contact details"}</span>
        <TabLink to="details" className="btn-ghost py-1 text-xs">Edit</TabLink>
        {!isSub && <TabLink to="subvendors" className="btn-ghost py-1 text-xs">+ Sub-vendor</TabLink>}
        {!isSub && <Link href="/accounts" className="btn-ghost py-1 text-xs">Record a settlement</Link>}
      </RecordHeader>

      {/* ---------------------------------------------------------------- Overview */}
      <TabPanel id="overview" className="space-y-3">
        <h2 className="text-[16px] font-bold text-[#23354b]">Complete {isSub ? "sub-vendor" : "vendor"} overview</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          <SummaryCard title="Collections">
            <li>{isSub ? "Due" : "Allocated"}: <b>{inr(allocated)}</b></li>
            <li>Collected: <b className="text-emerald-700">{inr(received)}</b></li>
            <li>Pending: <b className={allocated - received > 0 ? "text-amber-700" : ""}>{inr(allocated - received)}</b></li>
          </SummaryCard>
          <SummaryCard title="Students & installments">
            <li><b>{studentCount}</b> students · <b>{inst.length}</b> installments</li>
            <li>Paid <b>{inst.filter((i) => i.status === "paid").length}</b> · overdue <b className={overdue.length ? "text-red-600" : ""}>{overdue.length}</b></li>
            <li><b>{pays.length}</b> payments{pays[0] ? ` · last ${fmtDate(pays[0].paid_at)}` : ""}</li>
          </SummaryCard>
          <SummaryCard title="Settlements">
            <li>Settled: <b>{inr(settled)}</b> in {settlements.length} entries</li>
            {!isSub && <li>Collected, not settled: <b className={received - settled > 0 ? "text-amber-700" : ""}>{inr(received - settled)}</b></li>}
            {!isSub && <li><b>{subs.length}</b> sub-vendors</li>}
          </SummaryCard>
        </div>
        <Block title={isSub ? "Sub-vendor details" : "Vendor details"} to="details">
          <FieldTable rows={[
            ["Name", v.name], ["Type", isSub ? "Sub-vendor" : "Vendor"],
            ["Contact person", v.contact_person], ["Phone", v.phone],
            ["Email", v.email], ["Parent vendor", parent ? <Link href={`/vendors/${parent.id}`} className="text-navy hover:text-brand">{parent.name}</Link> : null],
          ]} />
        </Block>
        {!isSub && (
          <Block title="Sub-vendors" to="subvendors">
            <Register head={["Sub-vendor", "Contact", "Phone", "Students", "Due", "Collected"]} rows={subs.map((s) => {
              const si = inst.filter((i) => i.sub_vendor_id === s.id);
              return [<Link key="n" href={`/vendors/${s.id}`} className="text-navy hover:text-brand">{s.name}</Link>, s.contact_person, s.phone, new Set(si.map((i) => i.student_id)).size, inr(si.reduce((a, i) => a + Number(i.amount), 0)), inr(si.reduce((a, i) => a + Number(i.paid_amount), 0))];
            })} empty="No sub-vendors yet." />
          </Block>
        )}
        <Block title="Recent collections" to="installments">
          <Register head={["Date", "Student", "Amount", "Mode", "Reference"]} rows={pays.slice(0, 5).map((p) => [fmtDate(p.paid_at), studentLink(p.student_id), inr(Number(p.amount)), p.mode, p.reference])} empty="No collections yet." />
        </Block>
      </TabPanel>

      {/* ---------------------------------------------------------------- Details (same save as /vendors) */}
      <TabPanel id="details" className="space-y-3">
        <Panel title={isSub ? "Sub-vendor Details" : "Vendor Details"}>
          <RecordForm action={saveVendorAction}>
            <input type="hidden" name="id" value={v.id} />
            {isSub && <input type="hidden" name="parent_id" value={v.parent_id ?? ""} />}
            <FormGroup title={isSub ? "Sub-vendor details" : "Vendor details"} first>
              <FormGrid cols={4}>
                <TextField label={isSub ? "Sub-vendor name" : "Vendor name"} name="name" value={v.name} required />
                <TextField label="Contact person" name="contact_person" value={v.contact_person} />
                <TextField label="Phone" name="phone" value={v.phone} />
                <TextField label="Email" name="email" type="email" value={v.email} />
              </FormGrid>
            </FormGroup>
            <FormActions note={parent ? `Sub-vendor of ${parent.name}` : undefined}><button className="btn-primary">Save</button></FormActions>
          </RecordForm>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Sub-vendors */}
      {!isSub && (
        <TabPanel id="subvendors" className="space-y-3">
          <Panel title={`Sub-vendors under ${v.name} (${subs.length})`}>
            {subs.map((s) => (
              <RecordEditor key={s.id} title={<Link href={`/vendors/${s.id}`} className="hover:text-brand">{s.name}</Link>} meta={[s.contact_person, s.phone].filter(Boolean).join(" · ")}>
                <form action={saveVendorAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="parent_id" value={v.id} />
                  <FormGrid cols={3}>
                    <TextField label="Sub-vendor name" name="name" value={s.name} required />
                    <TextField label="Contact person" name="contact_person" value={s.contact_person} />
                    <TextField label="Phone" name="phone" value={s.phone} />
                  </FormGrid>
                  <FormActions><button className="btn-primary">Save</button></FormActions>
                </form>
              </RecordEditor>
            ))}
            {!subs.length && <p className="text-xs text-muted">No sub-vendors yet.</p>}
            <AddForm>
              <form action={saveVendorAction}>
                <input type="hidden" name="parent_id" value={v.id} />
                <FormGroup title="Add sub-vendor" first>
                  <FormGrid cols={3}>
                    <TextField label="Sub-vendor name" name="name" required placeholder={`New sub-vendor under ${v.name}`} />
                    <TextField label="Contact person" name="contact_person" />
                    <TextField label="Phone" name="phone" />
                  </FormGrid>
                </FormGroup>
                <FormActions><button className="btn-primary">+ Add</button></FormActions>
              </form>
            </AddForm>
          </Panel>
        </TabPanel>
      )}

      {/* ---------------------------------------------------------------- Students & Allocations */}
      <TabPanel id="students" className="space-y-3">
        <DataGrid
          fileName={`${v.name}-allocations`}
          minWidth="min-w-[56rem]"
          empty="No students allocated to this vendor yet."
          footer={<>{isSub ? "Due" : "Allocated"} {inr(allocated)} · Collected {inr(received)}</>}
          columns={[
            { key: "student", label: "Student" }, { key: "enrol", label: "Enrollment no." }, { key: "alloc", label: isSub ? "Due" : "Allocated", align: "right" },
            { key: "inst", label: "Installments", align: "right" }, { key: "paid", label: "Collected", align: "right" }, { key: "pending", label: "Pending", align: "right" },
            { key: "subs", label: "Sub-vendors" },
          ]}
          rows={allocs.map((a) => {
            const ai = inst.filter((i) => i.allocation_id === a.id);
            const amount = isSub ? ai.reduce((t, i) => t + Number(i.amount), 0) : Number(a.amount);
            const paid = ai.reduce((t, i) => t + Number(i.paid_amount), 0);
            const sv = [...new Set(ai.map((i) => i.sub_vendor_id).filter(Boolean))].map((x) => subName.get(x!) ?? "").join(", ");
            const s = student.get(a.student_id);
            return {
              key: a.id,
              values: [s?.full_name, s?.enrollment_no, amount, ai.length, paid, amount - paid, sv],
              cells: [studentLink(a.student_id), <span key="e" className="font-mono text-[11px]">{s?.enrollment_no}</span>, inr(amount), ai.length, inr(paid), inr(amount - paid), sv || "—"],
            };
          })}
        />
      </TabPanel>

      {/* ---------------------------------------------------------------- Installments & Collections */}
      <TabPanel id="installments" className="space-y-3">
        <Panel title={`Installments (${inst.length})`}>
          <DataGrid
            fileName={`${v.name}-installments`}
            minWidth="min-w-[56rem]"
            empty="No installments yet."
            footer={<>Due {inr(due)} · Collected {inr(received)}</>}
            columns={[
              { key: "student", label: "Student" }, { key: "seq", label: "#", align: "right" }, { key: "due", label: "Due date" },
              { key: "amount", label: "Amount", align: "right" }, { key: "paid", label: "Paid", align: "right" }, { key: "status", label: "Status" }, { key: "sub", label: "Sub-vendor" },
            ]}
            rows={inst.map((i) => ({
              key: i.id,
              values: [student.get(i.student_id)?.full_name, i.seq, i.due_date, i.amount, i.paid_amount, i.status, i.sub_vendor_id ? subName.get(i.sub_vendor_id) : ""],
              cells: [studentLink(i.student_id), i.seq, fmtDate(i.due_date), inr(Number(i.amount)), inr(Number(i.paid_amount)), <Badge key="s" tone={instTone(i.status)}>{i.status}</Badge>, i.sub_vendor_id ? subName.get(i.sub_vendor_id) : "—"],
            }))}
          />
        </Panel>
        <Panel title={`Collections (${pays.length})`}>
          <DataGrid
            fileName={`${v.name}-collections`}
            minWidth="min-w-[48rem]"
            empty="No payments collected yet."
            footer={<>Received {inr(pays.reduce((a, p) => a + Number(p.amount), 0))}</>}
            columns={[
              { key: "date", label: "Date" }, { key: "student", label: "Student" }, { key: "inst", label: "Installment", align: "right" },
              { key: "amount", label: "Amount", align: "right" }, { key: "mode", label: "Mode" }, { key: "ref", label: "Reference" },
            ]}
            rows={pays.map((p) => ({
              key: p.id,
              values: [p.paid_at?.slice(0, 10), student.get(p.student_id)?.full_name, instById.get(p.installment_id)?.seq, p.amount, p.mode, p.reference],
              cells: [fmtDate(p.paid_at), studentLink(p.student_id), instById.get(p.installment_id)?.seq ?? "—", inr(Number(p.amount)), <span key="m" className="capitalize">{p.mode}</span>, p.reference ?? "—"],
            }))}
          />
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- Settlements */}
      <TabPanel id="settlements" className="space-y-3">
        <Panel title={`Settlements (${settlements.length})`} actions={<Link href="/accounts" className="text-xs text-brand">Record a settlement →</Link>}>
          <FieldTable rows={[["Collected via this vendor", inr(received)], ["Settled", inr(settled)], ["Collected, not settled", inr(received - settled)], ["Settlement entries", settlements.length]]} />
          <div className="mt-3">
            <Register
              head={["Date", "Category", "Amount", "Reference", "Note"]}
              empty={isSub ? "Settlements are recorded against the parent vendor." : "No settlements recorded yet."}
              rows={settlements.map((e) => [fmtDate(e.entry_date), e.category, inr(Number(e.amount)), e.reference, e.note])}
            />
          </div>
        </Panel>
      </TabPanel>

      {/* ---------------------------------------------------------------- History */}
      <TabPanel id="history" className="space-y-3">
        <Panel title="History">
          {isAdmin(session)
            ? <AuditRegister rows={history} label={(r) => (r.record_id === v.id ? v.name : `Sub-vendor · ${subName.get(r.record_id ?? "") ?? ""}`)} />
            : <p className="text-[13px] text-muted">Only admins can view the change history.</p>}
        </Panel>
      </TabPanel>
    </RecordTabs>
  );
}
