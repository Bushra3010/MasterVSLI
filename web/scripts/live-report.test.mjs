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
