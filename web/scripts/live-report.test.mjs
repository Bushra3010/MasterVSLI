import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildReport,
  duration,
  csvCell,
} from "../src/lib/attendance-report.ts";
const start = "2026-12-17T00:00:00Z";
const roster = ["a", "b", "later"].map((email) => ({
  email,
  first_name: email,
  create_time: email === "later" ? "2026-12-18" : "2026-12-12",
}));
const member = { user_email: "a", name: "A", duration: 6305, join_time: start };
const zoom = {
  host: "trainer",
  sessions: [
    {
      uuid: "test",
      start,
      participants: [member, { ...member, user_email: "trainer" }],
    },
  ],
  roster,
};
const students = [{ id: "1", full_name: "First", enrollment_no: "123" }];
const match = (email) => (email === "a" ? "1" : null);
const row = {
  student_id: "1",
  source: "zoom",
  external_ref: "test",
  check_in: start,
};
test("host and re-imported rows excluded, later registration excluded, no personal emails", () => {
  const r = buildReport([row], students, zoom, match);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].name, "First");
  assert.equal(duration(r.rows[0].seconds), "01:45:05");
  assert.equal(r.rows[1].status, "Absent");
  assert.equal(r.rows[1].name, "b");
  assert(!("user_email" in r.rows[0]));
});
test("unlinked Zoom joins still display and unidentified joins suppress absences", () => {
  const r = buildReport(
    [],
    [],
    {
      ...zoom,
      sessions: [{ start, participants: [{ ...member, user_email: "" }] }],
    },
    () => null,
  );
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].origin, "Zoom · unlinked");
  assert.equal(r.hasRoster, false);
});
test("without a class nobody is marked absent, open and completed ERP sessions remain visible", () => {
  const r = buildReport(
    [
      { ...row, source: "biometric" },
      { ...row, source: "teamviewer", duration_minutes: 30 },
    ],
    students,
    { ...zoom, sessions: [] },
    match,
  );
  assert.equal(r.hasRoster, false);
  assert.deepEqual(
    r.rows.map((x) => duration(x.seconds)),
    ["—", "00:30:00"],
  );
  assert.equal(buildReport([], students, null, match).rows.length, 0);
});
test("export quotes and protects spreadsheet cells", () => {
  assert.equal(csvCell("=test"), '"\'=test"');
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
});

import { dailyAttendance } from "../src/lib/attendance-report.ts";
test("Zoom reconnects preserve each login and sum connected time only", () => {
  const entry = (a, b) => ({
    source: "Zoom",
    status: "Present",
    key: "1",
    name: "Test",
    start: "2026-12-16T" + a + "+05:30",
    end: b ? "2026-12-16T" + b + "+05:30" : "",
    seconds: null,
  });
  const a = entry("06:29:42", "06:29:52"),
    b = entry("06:29:52", "07:50:11");
  const [merged] = dailyAttendance([b, a]);
  assert.equal(duration(merged.seconds), "01:20:29");
  assert.deepEqual(merged.sessions, [a, b]);
  assert.equal(dailyAttendance([a, b, b])[0].seconds, 4829);
  assert.equal(
    dailyAttendance([a, entry("07:00:00", "07:01:00")])[0].seconds,
    70,
  );
  assert.equal(dailyAttendance([a, entry("07:00:00", "")])[0].seconds, null);
  assert.equal(
    dailyAttendance([a, { ...a, key: "2" }, { ...a, source: "TeamViewer" }])
      .length,
    3,
  );
});
test("a person appears once a day per source", () => {
  const p = (name, join) => ({ name, user_email: "", join_time: "2026-12-16T" + join + "Z", duration: 60 });
  const r = buildReport([], [], { ...zoom, sessions: [{ uuid: "u", start, participants: [p("Ravi K", "01:00:00"), p("ravi  k", "02:00:00"), p("Asha", "01:00:00")] }] }, () => null);
  assert.equal(dailyAttendance(r.rows).length, 2);
  const tv = (h) => ({ student_id: "1", source: "teamviewer", check_in: "2026-12-16T0" + h + ":00:00Z", check_out: "2026-12-16T0" + h + ":30:00Z", duration_minutes: 30 });
  const day = dailyAttendance(buildReport([tv(1), tv(3)], students, null, match).rows);
  assert.equal(day.length, 1);
  assert.equal(duration(day[0].seconds), "01:00:00");
  assert.equal(day[0].sessions.length, 2);
  // The ERP copy of a Zoom class is not listed beside today's Zoom report.
  const again = buildReport([{ ...row, external_ref: "other" }], students, zoom, match);
  assert.equal(again.rows.filter((x) => x.status === "Present").length, 1);
});
test("an unlinked person joining from two Zoom accounts is one row", () => {
  const p = (user_email, join) => ({ name: "Jyoti Kumari", user_email, join_time: "2026-12-17T01:" + join + ":00Z", duration: 60 });
  const r = buildReport([], [], { ...zoom, roster: [], sessions: [{ uuid: "u", start, participants: [p("j1@x.com", "06"), p("j2@x.com", "07")] }] }, () => null);
  assert.equal(dailyAttendance(r.rows).length, 1);
});
