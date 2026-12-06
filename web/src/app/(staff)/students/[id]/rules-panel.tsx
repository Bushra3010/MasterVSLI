import { Badge } from "@/components/ui";
import { addMonths, fmtDate, istDateTime } from "@/lib/format";
import { HOLD_PCT_CHOICES, type PlacementSettings, paidPct, ruleFor } from "@/lib/student-rules";
import type { Course, Student } from "@/lib/types";
import {
  approveDeviceAction, cancelComplimentaryAction, closeReopenedPlacementAction, logMisconductAction, removeDeviceAction,
  reopenPlacementAction, restoreComplimentaryAction, savePlacementRuleAction,
} from "../rules-actions";

const box = "rounded-[9px] border border-[#dce4ed] bg-white p-3";
const h = "mb-2 text-[13px] font-semibold text-[#23354b]";
const link = "text-[11px] text-muted underline hover:text-brand";

/**
 * Validity (compulsory + complimentary), conduct, trusted devices and placement (fee rule, placed lock) for one
 * student. Super-admin-only controls are hidden for other staff.
 */
export function RulesPanel({ s, course, fee, placed, settings, superAdmin }: {
  s: Student; course?: Course | null; fee: { total: number; paid: number }; placed: string | null; settings: PlacementSettings; superAdmin: boolean;
}) {
  const x = s.extra ?? {};
  const base = Number(x.validity_months ?? course?.duration_months ?? 0);
  const comp = Number(x.complementary_months ?? 0);
  const compulsoryEnd = s.admission_date && base ? addMonths(s.admission_date, base) : null;
  const rule = ruleFor(s, settings);
  const pct = paidPct(fee);
  const own = x.placement_rule ?? {};
  const deadline = x.placement_unlocked_on
    ? new Date(new Date(`${x.placement_unlocked_on}T00:00:00Z`).getTime() + rule.hold_days * 86_400_000).toISOString().slice(0, 10)
    : null;
  const placementState = placed
    ? <Badge tone="green">Placed at {placed} — closed</Badge>
    : x.placement_reopen ? <Badge tone="blue">Reopened by {x.placement_reopen.by}</Badge>
    : pct >= rule.unlock_pct ? <Badge tone="green">Open ({pct}% paid)</Badge>
    : <Badge tone="amber">Locked — {pct}% paid, needs {rule.unlock_pct}%</Badge>;

  return (
    <div className="grid gap-3 lg:grid-cols-2" id="rules">
      <section className={box}>
        <h3 className={h}>Validity — compulsory + complimentary</h3>
        <table className="w-full text-[12px]"><tbody>
          <tr><td className="py-0.5 text-muted">Compulsory course</td><td>{base ? `${base} months` : "—"}{compulsoryEnd ? ` · ends ${fmtDate(compulsoryEnd)}` : ""}</td></tr>
          <tr><td className="py-0.5 text-muted">Complimentary</td><td>{comp ? `${comp} months · until ${fmtDate(s.validity_end)}` : x.complimentary_cancelled ? <span className="text-red-700">Cancelled ({x.complimentary_cancelled.months} months) on {fmtDate(x.complimentary_cancelled.on)} by {x.complimentary_cancelled.by}: {x.complimentary_cancelled.reason}</span> : "None"}</td></tr>
          <tr><td className="py-0.5 text-muted">Valid till</td><td className="font-medium">{fmtDate(s.validity_end)}</td></tr>
        </tbody></table>
        <p className="mt-1 text-[11px] text-muted">The complimentary months are given only for good conduct and can be cancelled.</p>
        {superAdmin && comp > 0 && (
          <form action={cancelComplimentaryAction.bind(null, s.id)} data-free className="mt-2 flex flex-wrap gap-2">
            <input name="reason" required minLength={3} placeholder="Reason for cancelling" aria-label="Reason for cancelling the complimentary months" className="input flex-1 py-1 text-xs" />
            <button className="btn border border-red-300 bg-red-50 py-1 text-xs text-red-800 hover:bg-red-100">Cancel complimentary</button>
          </form>
        )}
        {superAdmin && x.complimentary_cancelled && (
          <form action={restoreComplimentaryAction.bind(null, s.id)} className="mt-2"><button className="btn-ghost py-1 text-xs">Give the complimentary months back</button></form>
        )}
      </section>

      <section className={box}>
        <h3 className={h}>Conduct & hold</h3>
        {s.status === "on_hold" ? (
          <p className="mb-2 rounded-[6px] bg-amber-50 p-2 text-[12px] text-amber-900"><b>On hold</b>{x.hold ? ` — ${x.hold.reason} (${fmtDate(x.hold.on)}, ${x.hold.by})` : ""}</p>
        ) : <p className="mb-2 text-[12px] text-emerald-700">Active — no hold.</p>}
        {(x.misconduct ?? []).length > 0 && (
          <ul className="mb-2 list-disc pl-5 text-[12px]">{x.misconduct!.map((m, i) => <li key={i}>{fmtDate(m.on)} · {m.by}: {m.reason}</li>)}</ul>
        )}
        <form action={logMisconductAction.bind(null, s.id)} data-free className="flex flex-wrap gap-2">
          <input name="reason" required minLength={3} placeholder="What happened (misconduct)" aria-label="Misconduct details" className="input flex-1 py-1 text-xs" />
          <button className="btn border border-amber-300 bg-amber-50 py-1 text-xs text-amber-800 hover:bg-amber-100">Record misconduct &amp; hold</button>
        </form>
        <p className="mt-1 text-[11px] text-muted">Recording misconduct puts the profile on hold and cancels the complimentary months.</p>
      </section>

      <section className={box}>
        <h3 className={h}>Devices</h3>
        <table className="w-full text-[12px]"><tbody>
          {(x.devices ?? []).map((d) => (
            <tr key={d.id}><td className="py-0.5">{d.label}</td><td className="text-muted">since {istDateTime(d.first_seen)}{d.approved_by ? ` · approved by ${d.approved_by}` : " · first device"}</td>
              <td className="text-right">{superAdmin && <form action={removeDeviceAction.bind(null, s.id, d.id)}><button className={link}>Remove</button></form>}</td></tr>
          ))}
          {(x.device_requests ?? []).map((d) => (
            <tr key={d.id} className="bg-amber-50"><td className="py-0.5 font-medium text-amber-900">{d.label}</td><td className="text-amber-900">waiting since {istDateTime(d.at)}</td>
              <td className="text-right">{superAdmin ? <span className="flex justify-end gap-2"><form action={approveDeviceAction.bind(null, s.id, d.id)}><button className="text-[11px] font-medium text-emerald-700 underline">Approve</button></form><form action={removeDeviceAction.bind(null, s.id, d.id)}><button className={link}>Refuse</button></form></span> : <span className="text-[11px] text-muted">super admin approves</span>}</td></tr>
          ))}
          {!(x.devices ?? []).length && !(x.device_requests ?? []).length && <tr><td className="text-muted">No device yet — the first device the student signs in on is trusted.</td></tr>}
        </tbody></table>
        <p className="mt-1 text-[11px] text-muted">Opening the portal on any other device puts the profile on hold until a super admin approves it.</p>
      </section>

      <section className={box}>
        <h3 className={h}>Placement</h3>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-[12px]">{placementState}<span className="text-muted">Fee paid {pct}%</span></div>
        <table className="mb-2 w-full text-[12px]"><tbody>
          <tr><td className="py-0.5 text-muted">Opens at</td><td>{rule.unlock_pct}% of the course fee paid</td></tr>
          <tr><td className="py-0.5 text-muted">Then</td><td>{rule.hold_pct}% within {rule.hold_days} days, or the profile goes on hold{deadline ? ` · deadline ${fmtDate(deadline)}` : ""}</td></tr>
        </tbody></table>
        {superAdmin && (
          <form action={savePlacementRuleAction.bind(null, s.id)} data-free className="grid grid-cols-3 gap-2 text-[12px]">
            <label>Opens at %<input name="unlock_pct" type="number" min={0} max={100} defaultValue={own.unlock_pct ?? ""} placeholder={String(settings.unlock_pct)} className="input py-1" /></label>
            <label>Hold if below<select name="hold_pct" defaultValue={own.hold_pct ?? ""} className="input py-1"><option value="">Default ({settings.hold_pct}%)</option>{HOLD_PCT_CHOICES.map((p) => <option key={p} value={p}>{p}%</option>)}</select></label>
            <label>within days<input name="hold_days" type="number" min={1} max={365} defaultValue={own.hold_days ?? ""} placeholder={String(settings.hold_days)} className="input py-1" /></label>
            <div className="col-span-3 flex items-center gap-2"><button className="btn-ghost py-1 text-xs">Save rule for this student</button><span className="text-[11px] text-muted">Blank = default from Settings</span></div>
          </form>
        )}
        {superAdmin && placed && <form action={reopenPlacementAction.bind(null, s.id)} className="mt-2"><button className="btn border border-blue-300 bg-blue-50 py-1 text-xs text-blue-800 hover:bg-blue-100">Allow another placement chance</button></form>}
        {superAdmin && !placed && x.placement_reopen && <form action={closeReopenedPlacementAction.bind(null, s.id)} className="mt-2"><button className={link}>Close placement again</button></form>}
        {!superAdmin && placed && <p className="text-[11px] text-muted">Only a super admin can give a placed student another chance.</p>}
      </section>
    </div>
  );
}
