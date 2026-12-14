"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addMonths, todayISO } from "@/lib/format";
import { getServiceRepo } from "@/lib/server";
import { getServiceStore, getSession, isSuperAdmin, requireStaff } from "@/lib/session";
import {
  cancelComplimentaryPatch, holdStudent, HOLD_PCT_CHOICES, placedCount, releaseStudent, savePlacementSettings,
} from "@/lib/student-rules";
import type { Student } from "@/lib/types";
import type { StudentApplication, StudentExtra } from "@/lib/types-profile";

/** Conduct, complimentary period, trusted devices and the placement fee rule (student record → Overview). */
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: string, msg: string, ok = true): never =>
  redirect(`/students/${id}?${ok ? "saved" : "error"}=${encodeURIComponent(msg)}#overview`);

async function superAdmin() {
  const me = await requireStaff();
  const s = await getSession();
  if (!isSuperAdmin(s)) throw new Error("Only a super admin can do this.");
  return me;
}

async function load(id: string) {
  const repo = getServiceRepo();
  const p = await repo.profile(id);
  if (!p) throw new Error("Student not found");
  return { repo, s: p.student as Student };
}

const done = (id: string, msg: string) => {
  revalidatePath(`/students/${id}`);
  back(id, msg);
};

export async function cancelComplimentaryAction(id: string, form: FormData) {
  const me = await superAdmin();
  const reason = str(form, "reason");
  if (reason.length < 3) back(id, "Give the reason for cancelling the complimentary months.", false);
  const { repo, s } = await load(id);
  const patch = cancelComplimentaryPatch(s, me.name, reason);
  if (!patch) back(id, "This student has no complimentary months to cancel.", false);
  await repo.updateStudent(id, patch!);
  done(id, `Complimentary months cancelled — validity now ends on ${patch!.validity_end ?? "the compulsory end"}.`);
}

export async function restoreComplimentaryAction(id: string) {
  await superAdmin();
  const { repo, s } = await load(id);
  const x = s.extra ?? {};
  const c = x.complimentary_cancelled;
  if (!c) back(id, "Nothing to restore.", false);
  const extra: StudentExtra = { ...x, complementary_months: c!.months };
  delete extra.complimentary_cancelled;
  const base = Number(x.validity_months ?? 0);
  await repo.updateStudent(id, { extra, validity_end: s.admission_date && base ? addMonths(s.admission_date, base + c!.months + Number(x.renewed_months ?? 0)) : s.validity_end });
  done(id, `Complimentary ${c!.months} month(s) given back.`);
}

/** Misconduct: recorded, the complimentary months cancelled and the profile put on hold. */
export async function logMisconductAction(id: string, form: FormData) {
  const me = await requireStaff();
  const reason = str(form, "reason");
  if (reason.length < 3) back(id, "Describe what happened.", false);
  const { repo, s } = await load(id);
  const cancel = cancelComplimentaryPatch(s, me.name, `Misconduct: ${reason}`);
  const extra: StudentExtra = { ...(cancel?.extra ?? s.extra ?? {}), misconduct: [...(s.extra?.misconduct ?? []), { on: todayISO(), by: me.name, reason }] };
  if (cancel?.validity_end !== undefined) await repo.updateStudent(id, { validity_end: cancel.validity_end });
  await holdStudent(repo, { ...s, extra }, "misconduct", `Misconduct recorded: ${reason}`, me.name);
  done(id, `Misconduct recorded — profile on hold${cancel ? " and complimentary months cancelled" : ""}.`);
}

export async function approveDeviceAction(id: string, deviceId: string) {
  const me = await superAdmin();
  const { repo, s } = await load(id);
  const x = s.extra ?? {};
  const req = (x.device_requests ?? []).find((r) => r.id === deviceId);
  if (!req) back(id, "That device request is no longer there.", false);
  const patch: Partial<StudentExtra> = {
    devices: [...(x.devices ?? []), { id: req!.id, label: req!.label, first_seen: req!.at, approved_by: me.name }],
    device_requests: (x.device_requests ?? []).filter((r) => r.id !== deviceId),
  };
  if (x.hold?.kind === "device" && !patch.device_requests!.length) await releaseStudent(repo, s, `New device approved by ${me.name}`, patch);
  else await repo.updateStudent(id, { extra: { ...x, ...patch } });
  done(id, `Device approved (${req!.label}).`);
}

/** Removes a trusted device, or refuses a waiting one. */
export async function removeDeviceAction(id: string, deviceId: string) {
  await superAdmin();
  const { repo, s } = await load(id);
  const x = s.extra ?? {};
  await repo.updateStudent(id, { extra: { ...x, devices: (x.devices ?? []).filter((d) => d.id !== deviceId), device_requests: (x.device_requests ?? []).filter((d) => d.id !== deviceId) } });
  done(id, "Device removed.");
}

export async function savePlacementRuleAction(id: string, form: FormData) {
  await superAdmin();
  const { repo, s } = await load(id);
  const n = (k: string) => (str(form, k) ? Number(str(form, k)) : undefined);
  const unlock = n("unlock_pct");
  const holdPct = n("hold_pct");
  const days = n("hold_days");
  if (unlock !== undefined && !(unlock >= 0 && unlock <= 100)) back(id, "Placement unlock % must be between 0 and 100.", false);
  if (holdPct !== undefined && !(HOLD_PCT_CHOICES as readonly number[]).includes(holdPct)) back(id, "Choose 80%, 90% or 100%.", false);
  if (days !== undefined && !(days > 0 && days <= 365)) back(id, "Days must be between 1 and 365.", false);
  if (unlock !== undefined && holdPct !== undefined && holdPct < unlock) back(id, "The hold level can't be below the unlock %.", false);
  await repo.updateStudent(id, { extra: { ...(s.extra ?? {}), placement_rule: { unlock_pct: unlock, hold_days: days, hold_pct: holdPct } } });
  done(id, "Placement fee rule saved.");
}

/** A placed student gets another placement chance (super admin only). */
export async function reopenPlacementAction(id: string) {
  const me = await superAdmin();
  const { repo, s } = await load(id);
  const apps = await getServiceStore().select<StudentApplication>("student_applications", { eq: { student_id: id } });
  const count = placedCount(s, apps);
  if (!count) back(id, "This student isn't marked placed.", false);
  await repo.updateStudent(id, { placement_eligible: true, extra: { ...(s.extra ?? {}), placement_reopen: { on: todayISO(), by: me.name, placed_count: count } } });
  await repo.setChannel(id, "placement", true);
  done(id, "Placement reopened — the student can take part in drives again.");
}

export async function closeReopenedPlacementAction(id: string) {
  await superAdmin();
  const { repo, s } = await load(id);
  const extra: StudentExtra = { ...(s.extra ?? {}) };
  delete extra.placement_reopen;
  await repo.updateStudent(id, { placement_eligible: false, extra });
  await repo.setChannel(id, "placement", false);
  done(id, "Placement closed again.");
}

/** Settings → Placement fee rule (the default for every student). */
export async function savePlacementSettingsAction(form: FormData) {
  const me = await superAdmin();
  const unlock = Number(str(form, "unlock_pct"));
  const days = Number(str(form, "hold_days"));
  const hold = Number(str(form, "hold_pct"));
  const go = (msg: string, ok = true): never => redirect(`/settings?${ok ? "saved" : "error"}=${encodeURIComponent(msg)}#placement-rule`);
  if (!(unlock >= 0 && unlock <= 100) || !str(form, "unlock_pct")) go("Placement unlock % must be between 0 and 100.", false);
  if (!(days > 0 && days <= 365)) go("Days must be between 1 and 365.", false);
  if (!(HOLD_PCT_CHOICES as readonly number[]).includes(hold) || hold < unlock) go("Hold level must be 80%, 90% or 100% and not below the unlock %.", false);
  await savePlacementSettings({ unlock_pct: Math.round(unlock), hold_days: Math.round(days), hold_pct: hold }, me.name);
  revalidatePath("/", "layout");
  go("Placement fee rule saved.");
}
