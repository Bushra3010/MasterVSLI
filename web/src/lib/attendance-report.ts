import type { AttendanceRecord, Student } from "./types";
import type { Registrant } from "./integrations/zoom-registrants";

export const sources = ["Zoom", "TeamViewer", "Biometric"] as const;
export type Source = (typeof sources)[number];
export type Entry = {
  key: string;
  name: string;
  enrollment: string;
  source: Source;
  origin: string;
  start: string;
  end: string;
  seconds: number | null;
  status: "Present" | "Absent";
};
type Participant = {
  name?: string;
  user_email?: string;
  id?: string;
  join_time: string;
  leave_time?: string;
  duration?: number;
};
export type ZoomDay = {
  sessions: { uuid: string; start: string; participants: Participant[] }[];
  roster: Registrant[];
  host: string;
  hostId: string;
};
const clean = (value?: string) => value?.trim().toLowerCase() ?? "";
const absent = { status: "Absent", start: "", end: "", seconds: null } as const;

export function buildReport(
  records: AttendanceRecord[],
  students: Student[],
  zoom: ZoomDay | null,
  match: (email: string, name?: string) => string | null,
) {
  const rows: Entry[] = [];
  const names = new Map(students.map((s) => [s.id, s]));
  const replaced = new Set<string>();
  const joined = new Set<string>();
  let unidentified = false;
  const ids = new Map<string, string>();
  // Never ship participant emails, meeting UUIDs or raw API payloads to the browser.
  function identity(id: string | null, email: string, name: string) {
    const student = id ? names.get(id) : undefined;
    // Without an email, the same display name on the same day is the same person rejoining.
    const plainName = name.trim().toLowerCase().replace(/\s+/g, " ");
    const ref =
      id ||
      (email
        ? "email:" + email
        : plainName && !plainName.includes("@")
          ? "name:" + plainName
          : "unknown:" + ids.size);
    if (!ids.has(ref)) ids.set(ref, String(ids.size + 1));
    return {
      key: ids.get(ref)!,
      name:
        student?.full_name ||
        (name && !name.includes("@") ? name : "Unnamed participant"),
      enrollment: student?.enrollment_no || "",
    };
  }
  for (const session of zoom?.sessions ?? []) {
    for (const p of session.participants) {
      const email = clean(p.user_email);
      if ((email && email === zoom?.host) || (p.id && p.id === zoom?.hostId))
        continue;
      const id = match(email, p.name);
      if (!email && !id) unidentified = true;
      if (email) joined.add(email);
      if (id) replaced.add(id + "|" + session.uuid);
      const seconds =
        p.duration ??
        (p.leave_time
          ? (Date.parse(p.leave_time) - Date.parse(p.join_time)) / 1000
          : null);
      rows.push({
        ...identity(id, email, p.name?.trim() || ""),
        source: "Zoom",
        origin: id ? "Zoom · linked" : "Zoom · unlinked",
        start: p.join_time,
        end: p.leave_time || "",
        seconds: seconds == null ? null : Math.max(0, Math.round(seconds)),
        status: "Present",
      });
    }
  }
  const liveStudents = new Set([...replaced].map((k) => k.split("|")[0]));
  for (const r of records) {
    const source = sources.find((s) => s.toLowerCase() === r.source);
    // A student already shown from today's Zoom report is not listed again from the ERP copy.
    if (
      !source ||
      (source === "Zoom" &&
        (replaced.has(r.student_id + "|" + r.external_ref) ||
          liveStudents.has(r.student_id)))
    )
      continue;
    rows.push({
      ...identity(r.student_id, "", "ERP student"),
      source,
      origin: "ERP record",
      status: "Present",
      start: r.check_in || "",
      end: r.check_out || "",
      seconds:
        r.check_out || r.duration_minutes ? r.duration_minutes * 60 : null,
    });
  }
  const seen = new Set(
    rows.filter((r) => r.source === "Zoom").map((r) => r.key),
  );
  const hasRoster = Boolean(
    zoom?.sessions.length && zoom.roster.length && !unidentified && seen.size,
  );
  if (zoom && hasRoster) {
    const last = Math.max(...zoom.sessions.map((s) => Date.parse(s.start)));
    for (const r of zoom.roster) {
      const email = clean(r.email);
      if (
        !email ||
        email === zoom.host ||
        joined.has(email) ||
        !r.create_time ||
        !(Date.parse(r.create_time) <= last)
      )
        continue;
      const item = identity(
        match(email),
        email,
        [r.first_name, r.last_name].filter(Boolean).join(" "),
      );
      if (seen.has(item.key)) continue;
      seen.add(item.key);
      rows.push({
        ...item,
        source: "Zoom",
        origin: "Approved roster",
        ...absent,
      });
    }
  }
  return { rows, hasRoster };
}

export function duration(seconds: number | null) {
  if (seconds === null) return "—";
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

export function csvCell(value: string) {
  const safe = /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

// One report covers one IST date. Keys are opaque identities assigned by buildReport.
export function dailyAttendance(rows: Entry[]) {
  const groups = new Map<string, Entry[]>();
  rows.forEach((r, i) => {
    // One row per person and source for the day: first in, last out, connected time.
    const key = r.status === "Present" ? r.source + ":" + r.key : String(i);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  });
  return Array.from(groups.values(), (sessions) => {
    sessions.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    const first = sessions[0];
    if (sessions.length === 1) return { ...first, sessions };
    let total = 0,
      last = -Infinity,
      complete = true;
    for (const s of sessions) {
      const start = Date.parse(s.start);
      const end = s.end
        ? Date.parse(s.end)
        : s.seconds == null
          ? NaN
          : start + s.seconds * 1000;
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
        complete = false;
        continue;
      }
      // Reconnect gaps are excluded. Simultaneous devices count only once.
      total += Math.max(0, end - Math.max(start, last));
      last = Math.max(last, end);
    }
    return {
      ...first,
      sessions,
      end:
        complete && sessions.every((s) => s.end)
          ? new Date(last).toISOString()
          : "",
      seconds: complete ? Math.round(total / 1000) : null,
    };
  });
}
