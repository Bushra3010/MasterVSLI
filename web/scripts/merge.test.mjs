import test from "node:test";
import assert from "node:assert/strict";
import { merge } from "../src/app/workspace/merge.ts";
const base = { students: [{ id: "a", Name: "A", Mobile: "1" }, { id: "b", Name: "B" }], audit: [["x"]], payments: [], family: [{ R: "Father" }, { R: "Mother" }] };
test("two people's changes to the same student both stay", () => {
  const mine = structuredClone(base), theirs = structuredClone(base);
  mine.students[0]["Local guardian name"] = "Bina";
  theirs.students[0].Mobile = "2"; theirs.students[1].Name = "B2";
  assert.deepEqual(merge(base, mine, theirs).students, [{ id: "a", Name: "A", Mobile: "2", "Local guardian name": "Bina" }, { id: "b", Name: "B2" }]);
});
test("added and removed records", () => {
  const mine = structuredClone(base), theirs = structuredClone(base);
  mine.payments.push({ id: "p1" }); theirs.payments.push({ id: "p2" });
  mine.audit.unshift(["m"]); theirs.audit.unshift(["t"]);
  mine.students.pop(); theirs.students.push({ id: "c" });
  const out = merge(base, mine, theirs);
  assert.deepEqual(out.payments.map((x) => x.id), ["p2", "p1"]);
  assert.deepEqual(out.audit, [["m"], ["t"], ["x"]]);
  assert.deepEqual(out.students.map((x) => x.id), ["a", "c"]);
});
test("fixed rows, cleared values and removed records", () => {
  const mine = structuredClone(base), theirs = structuredClone(base);
  mine.family[0].Name = "F"; theirs.family[1].Name = "M";
  mine.students[0].Mobile = ""; delete mine.audit;
  const out = merge(base, mine, theirs);
  assert.deepEqual(out.family, [{ R: "Father", Name: "F" }, { R: "Mother", Name: "M" }]);
  assert.equal(out.students[0].Mobile, ""); assert.ok(!("audit" in out));
  // A record the other person removed does not come back because of an old page.
  theirs.students.shift(); theirs.students[0].Name = "Z";
  assert.deepEqual(merge(base, structuredClone(base), theirs), theirs);
});
