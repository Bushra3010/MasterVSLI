// Run with node --experimental-strip-types --test scripts/workspace.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  empty,
  studentView,
  applyStudent,
  officeRemovalQueue,
  matches,
} from "../src/app/workspace/model.ts";

const today = "2026-12-14";
function setup() {
  const db = empty();
  const me = {
    id: "s1",
    Name: "A",
    Fee: 400,
    Course: "DV",
    Status: "On Hold",
    locked: true,
    education: [{ Branch: "ECE" }],
  };
  db.students = [me, { id: "s2", Name: "B" }];
  db.mvContent = [
    {
      id: "a",
      title: "Workshop",
      target: "Course",
      values: ["DV"],
      progress: { s2: { viewed: today } },
      start: today,
      end: today,
    },
    { id: "b", target: "Individual students", values: ["s2"], progress: {} },
  ];
  db.requests = [{ sid: "s2", Reason: "private" }];
  return { db, me, input: structuredClone(studentView(db, me, today)) };
}
test("student receives only their own information and active content", () => {
  const { input } = setup();
  assert.equal(input.students.length, 1);
  assert.equal(input.requests.length, 0);
  assert.deepEqual(
    input.mvContent.map((r) => r.id),
    ["a"],
  );
  assert(!JSON.stringify(input).includes("s2"));
});
test("endpoints are inclusive and hold, removal, schedule and expiry hide content", () => {
  const { db, me } = setup();
  const item = db.mvContent[0];
  assert(matches(item, me, [], today));
  for (const patch of [
    { hold: today },
    { removed: true },
    { start: "2026-12-15" },
    { end: "2026-12-13" },
  ])
    assert(!matches({ ...item, ...patch }, me, [], today));
  assert(matches({ target: "Branch", values: ["ECE"] }, me, [], today));
  assert(
    !matches(
      { target: "Fees pending" },
      me,
      [{ sid: me.id, Status: "Approved", Amount: 400 }],
      today,
    ),
  );
});
test("student completion and reactivation cannot change approvals or another account", () => {
  const { db, me, input } = setup();
  input.mvContent[0].progress.s1 = { viewed: "fake", completed: "fake" };
  input.mvContent.push({ id: "b", progress: { s1: { viewed: "fake" } } });
  input.students[0].Name = "changed";
  input.mvReactivation.push({
    sid: "s2",
    Status: "Approved",
    reason: "Please review",
  });
  input.payments.push({
    id: "328a039b-978f-44d2-b061-77dbeaca5e2b",
    sid: "s2",
    Status: "Approved",
    Amount: 300,
  });
  applyStudent(db, me, input, today);
  assert.equal(me.Name, "A");
  assert.equal(db.mvReactivation[0].Status, "Pending");
  assert.equal(db.mvReactivation[0].sid, me.id);
  assert.equal(db.payments[0].Status, "Pending staff");
  assert.equal(db.payments[0].sid, me.id);
  assert(db.mvContent[0].progress.s1.completed);
  assert.notEqual(db.mvContent[0].progress.s1.completed, "fake");
  assert.equal(db.mvContent[0].progress.s2.viewed, today);
  assert.deepEqual(db.mvContent[1].progress, {});
});

import { loadCatalog } from "../src/app/workspace/catalog.ts";
import {
  profileChanges,
  educationForm,
} from "../src/app/workspace/profile-sync.ts";
import { loadLinks } from "../src/app/workspace/links.ts";

test("no-op save preserves existing lead stages, empty strings and staff data", async () => {
  const rows = {
    leads: [
      {
        id: "lead-1",
        stage: "interested",
        full_name: "QA",
        course_code: "",
        student_id: "old-student",
      },
    ],
    staff: [
      {
        id: "staff-1",
        full_name: "Teacher",
        phone: "",
        designation: "Trainer",
      },
    ],
  };
  const db = { select: async (table) => structuredClone(rows[table] || []) };
  const d = empty(),
    save = await loadCatalog(db, "Admin", d),
    writes = [];
  save(d, writes);
  assert.deepEqual(writes, []);
  d.leads[0].Location = "Mysore";
  save(d, writes);
  assert.deepEqual(writes, [
    { table: "leads", where: { id: "lead-1" }, values: { city: "Mysore" } },
  ]);
});
test("core profile fields are scoped by student and do not overwrite unrelated education rows", () => {
  const record = {
    id: "s",
    address: { state: "KA" },
    family: {},
    updated_at: "2026-01-01",
  };
  const ed = {
    id: "row",
    student_id: "s",
    institution: "A",
    level: "UG",
    stream: "ECE",
  };
  const original = {
    Name: "Name",
    Location: "Mysore",
    education: [educationForm(ed)],
  };
  const changed = structuredClone(original);
  changed.Location = "Bengaluru";
  changed.education[0].Branch = "EE";
  changed.user_id = "cannot set";
  const writes = [];
  profileChanges(record, original, changed, [ed], writes, false);
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0].where, { id: "row", student_id: "s" });
  assert.deepEqual(writes[0].values, { stream: "EE" });
  assert.equal(writes[1].values.address.city, "Bengaluru");
  assert.equal(writes[1].values.address.state, "KA");
  assert(!("user_id" in writes[1].values));
});
test("course progress and placement responses write only the signed-in student", async () => {
  const d = empty();
  d.students = [{ id: "s", Course: "DV" }];
  const rows = {
    course_modules: [
      { id: "m", course_id: "c", name: "Topic", total_videos: 5 },
    ],
    placement_drives: [
      { id: "d", company: "QA", job_role: "Role", status: "open" },
    ],
  };
  const save = await loadLinks(
    { select: async (t) => rows[t] || [] },
    { role: "student", studentId: "s" },
    d,
    [{ id: "c", name: "DV" }],
  );
  d.students[0].learningProgress = { m: { count: 2 } };
  d.sharedDrives[0].responses = {
    s: { value: "Not Interested" },
    other: { value: "Interested" },
  };
  const writes = [];
  save(d, writes);
  assert.deepEqual(
    writes.map((x) => x.table),
    ["module_progress", "drive_responses"],
  );
  assert(writes.every((x) => x.values.student_id === "s"));
});

import {
  trainingPath,
  trainingUploads,
} from "../src/app/workspace/training.ts";
test("training uploads use private paths, reject unauthorized writes and never persist base64", async () => {
  const key = crypto.randomUUID() + ".pdf";
  const fixture = () => ({
    basicVideos: [
      {
        kind: "PDF",
        mediaKey: key,
        mediaData: "data:application/pdf;base64,JVBERi0=",
      },
    ],
  });
  assert.equal(trainingPath("../../other.pdf"), "");
  assert.throws(() => trainingUploads(new Set(), fixture(), false));
  const payload = fixture();
  const uploads = trainingUploads(new Set(), payload, true);
  assert.equal(uploads[0].path, "training/" + key);
  assert.equal(await uploads[0].file.text(), "%PDF-");
  assert.ok(!("mediaData" in payload.basicVideos[0]));
  assert.deepEqual(trainingUploads(new Set([key]), payload, false), []);
});
test("only assigned active training is included for student playback", () => {
  const db = empty(),
    me = { id: "s", Course: "DV" };
  db.basicVideos = ["DV", "Other"].map((course) => ({
    active: true,
    scope: "Course",
    targets: [course],
    title: course,
  }));
  db.basicVideos.push({ ...db.basicVideos[0], active: false });
  assert.deepEqual(
    studentView(db, me, today).basicVideos.map((x) => x.title),
    ["DV"],
  );
});

test("staff status, rename and task ownership survive one office save", async () => {
  const id = crypto.randomUUID(),
    task = crypto.randomUUID();
  const d = empty(),
    writes = [];
  const save = await loadCatalog(
    {
      select: async (t) =>
        t === "staff" ? [{ id, full_name: "Old", active: true }] : [],
    },
    "Admin",
    d,
  );
  Object.assign(d.registers["Staff & Payroll"][0], {
    Name: "Changed",
    Status: "Inactive",
  });
  d.registers["Documents & Tasks"].push({
    id: task,
    Owner: "Changed",
    "Document / Task": "Review",
    Status: "Pending",
  });
  save(d, writes);
  assert.deepEqual(writes[0], {
    table: "staff",
    where: { id },
    values: { active: false, full_name: "Changed" },
  });
  assert.equal(writes[1].values.staff_id, id);
});
import {
  accessRows,
  applyRequestDecision,
} from "../src/app/workspace/model.ts";
test("access registration and directory requests use server ownership and approval", () => {
  const { db, me, input } = setup();
  me.accessRows = accessRows(me, [
    {
      student_id: me.id,
      channel: "biometric",
      external_ref: "existing",
      enabled: true,
    },
  ]);
  const rows = structuredClone(me.accessRows);
  rows[0].Number = "other";
  rows[2].Number = "TV-123";
  rows[2].Status = "Approved";
  input.students[0].accessRows = rows;
  input.dropdownRequests = [
    {
      field: "Institute",
      value: "QA Institute",
      student: "s2",
      status: "Approved",
    },
  ];
  applyStudent(db, me, input, today);
  assert.equal(me.accessRows[0].Number, "existing");
  assert.equal(me.accessRows[2].Number, "TV-123");
  assert.equal(me.accessRows[2].Status, "Pending");
  const r = db.requests.at(-1);
  assert.equal(r.sid, me.id);
  assert.equal(r.Status, "Pending");
  applyRequestDecision(db, r, { ...r, Status: "Approved" });
  assert.deepEqual(db.approvedOptions.Institute, ["QA Institute"]);
  applyRequestDecision(
    db,
    { sid: me.id, Kind: "Access", accessName: "TeamViewer Access" },
    { sid: me.id, Status: "Approved" },
  );
  assert.equal(me.accessRows[2].Status, "Approved");
  assert.equal(me.locked, true);
  applyRequestDecision(
    db,
    { sid: me.id, Kind: "Profile correction" },
    { sid: me.id, Status: "Approved" },
  );
  assert.equal(me.locked, false);
});

test("request subtypes survive unrelated saves before an office decision", async () => {
  const d = empty();
  d.students = [{ id: "a" }];
  d.requests = [
    { id: "r", sid: "a", Kind: "Access", accessName: "TeamViewer Access" },
  ];
  const db = {
    select: async (t) =>
      t === "student_requests"
        ? [
            {
              id: "r",
              student_id: "a",
              kind: "support",
              details: "Access",
              status: "open",
            },
          ]
        : [],
  };
  for (let round = 0; round < 3; round++) {
    const save = await loadLinks(db, { role: "admin" }, d, []);
    assert.equal(d.requests[0].Kind, "Access");
    assert.equal(d.requests[0].accessName, "TeamViewer Access");
    const writes = [];
    save(d, writes);
    assert.deepEqual(writes, []);
  }
});

import {
  admissionChanges,
  courseTerms,
} from "../src/app/workspace/profile-sync.ts";
import { addMonths } from "../src/lib/format.ts";
test("office admission changes update native dates, mode and matched course and batch only", () => {
  const original = {
    Joining: "2026-01-01",
    "Validity months": 3,
    Course: "A",
    Batch: "B",
    "Training mode": "Hybrid",
  };
  const edited = {
    Joining: "2026-01-31",
    "Validity months": "1",
    Course: "QA",
    Batch: "New",
    "Training mode": "Online",
  };
  const record = { id: "s", course_id: "old", family: {} };
  const args = [
    [{ id: "new", name: "QA" }],
    [{ id: "b", name: "New", course_id: "new" }],
    addMonths,
  ];
  assert.deepEqual(admissionChanges(record, original, original, ...args), {});
  const patch = admissionChanges(record, original, edited, ...args);
  assert.deepEqual(patch, {
    admission_date: "2026-01-31",
    validity_end: "2026-02-28",
    training_mode: "online",
    course_id: "new",
    batch_id: "b",
  });
  const writes = [];
  profileChanges(record, original, edited, [], writes, false, patch);
  assert.equal(writes.length, 0);
});

test("office removal survives reload, verifies once and cannot self-finalize", () => {
  const row = { id: "draft" };
  const request = {
    id: "q-1",
    kind: "student",
    key: "education",
    index: 0,
    sid: "s1",
    Status: "Pending staff",
    snapshot: JSON.stringify(row),
    requestedBy: "Super Admin",
  };
  const input = {
    students: [{ id: "s1", education: [row] }],
    mvDeleteQueue: [request],
  };
  const pending = officeRemovalQueue([], input, "Admin");
  assert.equal(pending[0].requestedBy, "Admin");
  assert.deepEqual(officeRemovalQueue(pending, {}, "Admin"), pending);
  request.Status = "Staff verified";
  const verified = officeRemovalQueue(pending, input, "Admin");
  assert.equal(verified[0].verifiedBy, "Admin");
  request.Status = "Removed";
  assert.equal(officeRemovalQueue(verified, input, "Admin"), null);
  request.Status = "Rejected";
  assert.equal(
    officeRemovalQueue(pending, input, "Admin")[0].Status,
    "Rejected",
  );
  request.Status = "Pending staff";
  row.id = "changed";
  assert.equal(officeRemovalQueue([], input, "Admin"), null);
});

test("catalogue bonus is optional and only granted months extend the student's term", () => {
  const course = { duration_months: 6, validity_months: 12 };
  const record = {
    id: "test",
    admission_date: "2026-12-17",
    validity_end: "2027-06-17",
    extra: {},
  };
  const original = {
    Joining: record.admission_date,
    ...courseTerms(record, course),
  };
  assert.equal(original["Validity months"], 6);
  assert.equal(original["Complementary months"], 0);
  const edited = { ...original, "Complementary months": "6" };
  const grant = admissionChanges(record, original, edited, [], [], addMonths);
  assert.equal(grant.validity_end, "2027-12-17");
  const saved = courseTerms({ ...record, ...grant }, course);
  assert.equal(saved["Validity months"], 12);
  assert.equal(saved["Course duration"], 6);
  assert.equal(saved["Complementary months"], 6);
  assert.equal(saved.validityEnd, grant.validity_end);
  assert.equal(
    courseTerms({ ...record, extra: { renewed_months: 3 } }, course)[
      "Validity months"
    ],
    9,
  );
});

import { waDigits } from "../src/lib/phone.ts";
test("primary calling code survives profile sync and routes WhatsApp without altering other contacts", () => {
  const s = {
    id: "s1",
    locked: false,
    Mobile: "4155550100",
    "Mobile country code": "+91",
  };
  const record = { id: s.id, extra: { alt_cc: "+44", validity_months: 6 } };
  const db = empty();
  db.students = [s];
  const original = structuredClone(s);
  const input = structuredClone(studentView(db, s, today));
  input.students[0]["Mobile country code"] = "+1";
  applyStudent(db, s, input, today);
  const writes = [];
  profileChanges(record, original, s, [], writes, false);
  const extra = writes[0].values.extra;
  assert.deepEqual(extra, { ...record.extra, phone_cc: "+1" });
  assert.equal(waDigits(original.Mobile, extra.phone_cc), "14155550100");
  assert.equal(waDigits("9876543210", "+91"), "919876543210");
  assert.equal(waDigits("+1 4155550100", "+1"), "14155550100");
});
