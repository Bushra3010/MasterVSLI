import "server-only";
import { istDate } from "../format";
import type { Store } from "../store/types";
import type { AccessRow, LabSystem, Student } from "../types";
import { labPcReports, biometricMatcher, punchLog, teamviewerConnections, teamviewerDevices, zoomMatcher } from "./attendance-import";
import { listRegistrants, zoom, zoomConfig } from "./zoom-registrants";

/**
 * Everyone who connected through Zoom, TeamViewer or the biometric machine in the last few days, whether or not they are
 * linked to a student, for the "All connected IDs" page. One row per Zoom email (or name), TeamViewer ID or card number.
 */
export type ConnectedRow = {
  key: string;
  ref: string;         // Zoom email, TeamViewer ID or card number
  name: string;        // name as Zoom / TeamViewer / OnTime shows it
  student_id: string | null;
  student: string;
  enrollment: string;
  times: number;       // classes joined, lab sessions or punches
  days: number;        // different days seen
  minutes: number;
  first: string;
  last: string;
  where: string;       // registration status, lab PCs or machines
};

const lc = (v?: string | null) => (v ?? "").trim().toLowerCase();
const digits = (v?: string | null) => (v ?? "").replace(/\D/g, "");

function finish(rows: Map<string, ConnectedRow & { daySet: Set<string>; places: Set<string> }>, students: Student[]): ConnectedRow[] {
  const byId = new Map(students.map((s) => [s.id, s]));
  return [...rows.values()].map(({ daySet, places, ...r }) => {
    const s = r.student_id ? byId.get(r.student_id) : undefined;
    return { ...r, student: s?.full_name ?? "", enrollment: s?.enrollment_no ?? "", days: daySet.size, where: [...places].filter(Boolean).sort().join(", ") };
  }).sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name));
}

function bucket() {
  const rows = new Map<string, ConnectedRow & { daySet: Set<string>; places: Set<string> }>();
  const add = (key: string, v: { ref: string; name?: string; student_id: string | null; at?: string; end?: string; minutes?: number; place?: string; count?: number }) => {
    const r = rows.get(key) ?? { key, ref: v.ref, name: "", student_id: null, student: "", enrollment: "", times: 0, days: 0, minutes: 0, first: "", last: "", where: "", daySet: new Set<string>(), places: new Set<string>() };
    if (!r.name && v.name?.trim()) r.name = v.name.trim().replace(/\s+/g, " ");
    if (!r.student_id && v.student_id) r.student_id = v.student_id;
    if (v.at) {
      r.times += v.count ?? 1;
      r.daySet.add(istDate(v.at));
      if (!r.first || v.at < r.first) r.first = v.at;
      const end = v.end && v.end > v.at ? v.end : v.at;
      if (!r.last || end > r.last) r.last = end;
    }
    r.minutes += Math.max(0, Math.round(v.minutes ?? 0));
    if (v.place) r.places.add(v.place);
    rows.set(key, r);
  };
  return { rows, add };
}

/** Zoom: every participant of the class meeting's classes in the last `days` days, plus registrants who never joined. */
export async function zoomConnected(db: Store, days: number) {
  const c = await zoomConfig();
  const [students, access] = await Promise.all([db.select<Student>("students"), db.select<AccessRow>("student_access", { eq: { channel: "zoom" } })]);
  if (!c) return { connected: false as const, rows: [] as ConnectedRow[], classes: 0 };
  const match = zoomMatcher(students, access);
  const since = istDate(Date.now() - (days - 1) * 864e5);
  const [past, meeting] = await Promise.all([
    zoom(`/past_meetings/${c.meetingId}/instances`) as Promise<{ meetings?: { uuid: string; start_time: string }[] }>,
    (zoom(`/meetings/${c.meetingId}`) as Promise<{ host_email?: string; host_id?: string }>).catch(() => ({} as { host_email?: string; host_id?: string })),
  ]);
  const classes = (past.meetings ?? []).filter((m) => istDate(m.start_time) >= since).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const host = lc(meeting.host_email);
  const { rows, add } = bucket();
  type P = { id?: string; user_id?: string; name?: string; user_email?: string; join_time: string; leave_time?: string; duration?: number };
  for (let i = 0; i < classes.length; i += 4) {
    await Promise.all(classes.slice(i, i + 4).map(async (m) => {
      const uuid = m.uuid.startsWith("/") || m.uuid.includes("//") ? encodeURIComponent(encodeURIComponent(m.uuid)) : encodeURIComponent(m.uuid);
      let next = "";
      const list: P[] = [];
      do {
        const page = (await zoom(`/report/meetings/${uuid}/participants?page_size=300&next_page_token=${encodeURIComponent(next)}`)) as { participants?: P[]; next_page_token?: string };
        list.push(...(page.participants ?? []));
        next = page.next_page_token || "";
      } while (next && list.length < 3000);
      for (const p of list) {
        const email = lc(p.user_email);
        if ((host && email === host) || (meeting.host_id && p.id === meeting.host_id)) continue;
        const key = email || "name:" + lc(p.name).replace(/\s+/g, " ");
        if (key === "name:") continue;
        add(key, { ref: email || "No email (guest)", name: p.name, student_id: match(email, p.name), at: p.join_time, end: p.leave_time, minutes: (p.duration ?? 0) / 60, place: "Joined class", count: 0 });
      }
      // A class counts once per person even if they rejoined several times.
      for (const key of new Set(list.map((p) => lc(p.user_email) || "name:" + lc(p.name).replace(/\s+/g, " ")))) {
        const r = rows.get(key);
        if (r) r.times += 1;
      }
    }));
  }
  const registrants = (await Promise.all((["approved", "pending", "denied"] as const).map((s) => listRegistrants(s, students).catch(() => [])))).flat();
  for (const r of registrants) {
    const email = lc(r.email);
    if (!email || email === host) continue;
    add(email, { ref: email, name: [r.first_name, r.last_name].filter(Boolean).join(" "), student_id: match(email, null), place: `Registration ${r.status}` });
  }
  return { connected: true as const, rows: finish(rows, students), classes: classes.length };
}

/** TeamViewer: every ID that connected to a lab PC (from each PC's report, last 30 days at most). */
export async function teamviewerConnected(db: Store, days: number, files: string[]) {
  const [students, access, systems] = await Promise.all([
    db.select<Student>("students"), db.select<AccessRow>("student_access", { eq: { channel: "teamviewer" } }), db.select<LabSystem>("lab_systems"),
  ]);
  const owner = new Map<string, string>();
  for (const a of access) for (const id of (a.external_ref ?? "").split(/[,;/]+/)) if (digits(id).length >= 6) owner.set(digits(id), a.student_id);
  const codes = new Set([...systems.map((s) => s.code), ...files.map((f) => f.replace(/\.json$/, ""))]);
  const reports = await labPcReports([...codes]);
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const { rows, add } = bucket();
  for (const [code, r] of reports) {
    const ids = r.ids ?? r.unknown.map((u) => ({ id: u.id, name: u.name, first: u.last, last: u.last, count: u.count, minutes: 0, student_id: null }));
    for (const x of ids) {
      if (x.last < since) continue;
      add(x.id, { ref: x.id, name: x.name, student_id: owner.get(digits(x.id)) ?? x.student_id, at: x.first, end: x.last, minutes: x.minutes, place: r.system ?? code, count: x.count });
    }
  }
  // Students whose TeamViewer ID is saved but who have not connected in this period still appear, so nobody is missed.
  for (const [id, sid] of owner) if (!rows.has(id)) add(id, { ref: id, student_id: sid, place: "" });
  const [devices, account] = await Promise.all([
    teamviewerDevices().catch(() => null),
    teamviewerConnections(since, new Date().toISOString())
      .then((r) => ({ ...r, error: "" }))
      .catch((e) => ({ records: [], more: false, error: e instanceof Error ? e.message : String(e) })),
  ]);
  return { account, rows: finish(rows, students), reporting: [...reports.values()].filter((r) => r.at >= since).length, pcs: codes.size, devices };
}

/** Biometric: every card number that punched (OnTime, eSSL machine or the office bridge). */
export async function biometricConnected(db: Store, days: number) {
  const students = await db.select<Student>("students");
  const punches = await punchLog(days);
  // A number given to a student after the punch shows as linked.
  const match = await biometricMatcher(db);
  const { rows, add } = bucket();
  const byDay = new Map<string, { first: string; last: string }>();
  for (const p of punches) {
    const k = lc(p.code) + "|" + istDate(p.at), d = byDay.get(k);
    byDay.set(k, { first: !d || p.at < d.first ? p.at : d.first, last: !d || p.at > d.last ? p.at : d.last });
  }
  for (const p of punches) add(lc(p.code), { ref: p.code, name: p.name, student_id: match(p.code) ?? p.student_id, at: p.at, place: p.device });
  // Time in office = first to last punch of each day.
  for (const [k, d] of byDay) {
    const r = rows.get(k.split("|")[0]);
    if (r) r.minutes += Math.round((Date.parse(d.last) - Date.parse(d.first)) / 60000);
  }
  return { rows: finish(rows, students), punches: punches.length };
}
