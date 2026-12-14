import "server-only";
import { addMonths, todayISO } from "./format";
import { readFile, putFile } from "./storage";
import type { Repo } from "./repo";
import type { Student } from "./types";
import type { StudentApplication, StudentExtra } from "./types-profile";

/**
 * Student rules the office asked for:
 *  - Placement opens only once enough of the course fee is paid (default 75%, changeable in Settings and per student).
 *  - After placement opens, the rest must be cleared within a set time (default 30 days, to 100%), or the profile
 *    goes on hold until it is; the hold lifts by itself once the dues are cleared.
 *  - A new device opening the student's portal puts the profile on hold until a super admin approves the device.
 *  - Misconduct recorded by the office puts the profile on hold and cancels the complimentary months.
 *  - A placed student gets no further placement chances unless a super admin reopens placement.
 */

export interface PlacementSettings { unlock_pct: number; hold_days: number; hold_pct: number; updated_at?: string; updated_by?: string }
export const PLACEMENT_DEFAULTS: PlacementSettings = { unlock_pct: 75, hold_days: 30, hold_pct: 100 };
export const HOLD_PCT_CHOICES = [80, 90, 100] as const;

const PATH = "settings/placement.json";
let cache: { at: number; value: PlacementSettings } | null = null;

export async function placementSettings(): Promise<PlacementSettings> {
  if (cache && Date.now() - cache.at < 60_000) return cache.value;
  let value = { ...PLACEMENT_DEFAULTS };
  try {
    const f = await readFile(PATH);
    if (f) value = { ...value, ...(JSON.parse(new TextDecoder().decode(f.bytes)) as Partial<PlacementSettings>) };
  } catch {
    /* defaults */
  }
  cache = { at: Date.now(), value };
  return value;
}

export async function savePlacementSettings(patch: Partial<PlacementSettings>, by: string) {
  const next = { ...(await placementSettings()), ...patch, updated_at: new Date().toISOString(), updated_by: by };
  await putFile(PATH, new File([JSON.stringify(next)], "placement.json", { type: "application/json" }), { upsert: true });
  cache = null;
  return next;
}

const clampPct = (n: unknown, fallback: number, min = 1) => {
  if (n === undefined || n === null || n === "") return fallback;
  const v = Number(n);
  return Number.isFinite(v) && v >= min && v <= 100 ? Math.round(v) : fallback;
};

/** This student's rule: their own values where set, else the ERP default. */
export function ruleFor(student: Pick<Student, "extra"> | null | undefined, s: PlacementSettings) {
  const r = (student?.extra as StudentExtra | undefined)?.placement_rule ?? {};
  return {
    unlock_pct: clampPct(r.unlock_pct, s.unlock_pct, 0), // 0 = open whatever has been paid
    hold_days: Number(r.hold_days) > 0 ? Math.round(Number(r.hold_days)) : s.hold_days,
    hold_pct: clampPct(r.hold_pct, s.hold_pct),
  };
}

/** Share of the course fee paid, 0–100 (a student with no fee set counts as fully paid). */
export const paidPct = (fee: { total: number; paid: number }) =>
  fee.total > 0 ? Math.min(100, Math.floor((Number(fee.paid) / Number(fee.total)) * 100)) : 100;

/** Placements recorded for the student (applications marked placed, or the profile's placement status). */
export function placedCount(student: Pick<Student, "extra"> | null | undefined, apps: Pick<StudentApplication, "status">[] = []) {
  const p = (student?.extra as StudentExtra | undefined)?.placement;
  return apps.filter((a) => a.status === "placed").length + (p?.status && /^placed$/i.test(p.status) ? 1 : 0);
}

export type GateReason = "placed" | "blocked" | "fees" | "terms" | null;

/** Whether the student may use placement (drives, the placement group), and if not, why. */
export function placementGate(input: {
  student: Student;
  apps: Pick<StudentApplication, "status" | "company">[];
  fee: { total: number; paid: number };
  settings: PlacementSettings;
  termsAccepted: boolean;
  channelOn: boolean;
  placed: string | null;
}) {
  const rule = ruleFor(input.student, input.settings);
  const pct = paidPct(input.fee);
  const hold = (input.student.extra as StudentExtra | undefined)?.hold;
  let reason: GateReason = null;
  let message = "";
  if (input.placed) {
    reason = "placed";
    message = `You are placed at ${input.placed}, so further placement drives are closed for your account.`;
  } else if (input.student.status !== "active" || !input.channelOn) {
    reason = "blocked";
    message = hold?.reason ? `Your profile is on hold: ${hold.reason}` : "Placement is blocked for your account. Please contact the admin office.";
  } else if (pct < rule.unlock_pct) {
    reason = "fees";
    message = `Placement opens once at least ${rule.unlock_pct}% of your course fee is paid. You have paid ${pct}%. Please clear the dues to join placement.`;
  } else if (!input.termsAccepted) {
    reason = "terms";
    message = "Accept the Placement Terms & Conditions first (Placement Agreement in the menu).";
  }
  return { open: reason === null, reason, message, pct, rule };
}

/* ------------------------------------------------------------------------------------------------------------------ */

const now = () => new Date().toISOString();

/** Puts the profile on hold with a reason the student and staff can see. */
export async function holdStudent(repo: Repo, student: Student, kind: NonNullable<StudentExtra["hold"]>["kind"], reason: string, by: string, extraPatch: Partial<StudentExtra> = {}) {
  const extra: StudentExtra = { ...(student.extra ?? {}), ...extraPatch, hold: { kind, reason, on: now(), by } };
  await repo.updateStudent(student.id, { extra });
  if (student.status !== "on_hold") await repo.setStatus(student.id, "on_hold", reason);
}

/** Lifts a hold (status back to active, the hold note cleared). */
export async function releaseStudent(repo: Repo, student: Student, reason: string, extraPatch: Partial<StudentExtra> = {}) {
  const extra: StudentExtra = { ...(student.extra ?? {}), ...extraPatch };
  delete extra.hold;
  await repo.updateStudent(student.id, { extra });
  if (student.status !== "active") await repo.setStatus(student.id, "active", reason);
}

/** Validity back to the compulsory end: the complimentary months are taken away. */
export function cancelComplimentaryPatch(student: Student, by: string, reason: string): { extra: StudentExtra; validity_end?: string | null } | null {
  const x = student.extra ?? {};
  const months = Number(x.complementary_months ?? 0);
  if (!months) return null;
  const extra: StudentExtra = { ...x, complementary_months: 0, complimentary_cancelled: { on: todayISO(), by, reason, months } };
  const base = Number(x.validity_months ?? 0);
  return { extra, validity_end: student.admission_date && base ? addMonths(student.admission_date, base + Number(x.renewed_months ?? 0)) : student.validity_end };
}

/**
 * Daily: opens the hold clock when placement unlocks, holds students who haven't cleared the dues in time, and
 * releases fee holds once the dues are cleared. Returns counts.
 */
export async function enforceFeeHolds(repo: Repo) {
  const settings = await placementSettings();
  const today = todayISO();
  const out = { unlocked: 0, held: 0, released: 0 };
  for (const s of await repo.students({ status: "all" })) {
    const x = s.extra ?? {};
    const fee = { total: Number(s.paid) + Math.max(0, Number(s.balance)), paid: Number(s.paid) };
    const pct = paidPct(fee);
    const rule = ruleFor(s, settings);
    if (s.status === "on_hold" && x.hold?.kind === "fees") {
      if (pct >= rule.hold_pct) {
        await releaseStudent(repo, s, `Dues cleared (${pct}% paid)`);
        out.released++;
      }
      continue;
    }
    if (s.status !== "active") continue;
    if (!x.placement_unlocked_on) {
      if (pct >= rule.unlock_pct) {
        await repo.updateStudent(s.id, { extra: { ...x, placement_unlocked_on: today } });
        out.unlocked++;
      }
      continue;
    }
    const deadline = new Date(new Date(`${x.placement_unlocked_on}T00:00:00Z`).getTime() + rule.hold_days * 86_400_000).toISOString().slice(0, 10);
    if (today >= deadline && pct < rule.hold_pct) {
      await holdStudent(repo, s, "fees", `${100 - pct}% of the course fee is due (paid ${pct}%, needed ${rule.hold_pct}% by ${deadline}). Clear the dues to continue.`, "ERP");
      out.held++;
    }
  }
  return out;
}

/* ------------------------------------------------------------------------------------------------------------------ */

/** A short, readable name for a device from its browser's user agent ("Chrome on Windows"). */
export function deviceLabel(ua: string) {
  const b = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone / iPad" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "device";
  return `${b} on ${os}`;
}

/**
 * Trusted devices. The first device a student uses is trusted; another device puts the profile on hold until a
 * super admin approves it. Returns "ok" or "held".
 */
export async function checkDevice(repo: Repo, student: Student, deviceId: string, ua: string): Promise<"ok" | "held"> {
  const x = student.extra ?? {};
  const devices = x.devices ?? [];
  if (devices.some((d) => d.id === deviceId)) return x.hold?.kind === "device" && student.status === "on_hold" ? "held" : "ok";
  const label = deviceLabel(ua);
  if (!devices.length) {
    await repo.updateStudent(student.id, { extra: { ...x, devices: [{ id: deviceId, label, first_seen: now() }] } });
    return "ok";
  }
  const requests = (x.device_requests ?? []).filter((r) => r.id !== deviceId);
  requests.push({ id: deviceId, label, at: now() });
  await holdStudent(repo, student, "device", `Signed in from a new device (${label}). A super admin must approve the device.`, "ERP", { device_requests: requests.slice(-5) });
  return "held";
}

/** Everything the placement gate needs for one student, read with the server's access. */
export async function placementGateFor(repo: Repo, db: import("./store/types").Store, studentId: string) {
  const { placedAt } = await import("./placement-freeze");
  const [p, apps, consent, settings] = await Promise.all([
    repo.profile(studentId, { kacha: true }),
    db.select<StudentApplication>("student_applications", { eq: { student_id: studentId } }),
    repo.consentFor(studentId, "placement"),
    placementSettings(),
  ]);
  if (!p) return null;
  const placed = placedAt(p.student, apps);
  const gate = placementGate({
    student: p.student, apps, fee: p.fee, settings, termsAccepted: !consent.required,
    channelOn: Boolean(p.access.find((a) => a.channel === "placement")?.enabled), placed,
  });
  return { ...gate, placed, profile: p };
}
