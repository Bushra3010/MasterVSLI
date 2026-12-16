// node --experimental-strip-types --test scripts/attendance.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Isolate the external providers. Use the actual time parsing, matching and persistence logic.
const stubs = {
  "server-only": "export {}",
  "../storage": "export const putFile = async () => {}, readFile = async () => null",
  "./settings": "export const integrationSettings = async () => ({})",
  "./zoom-registrants": "export const zoomConfig = async () => ({meetingId:'123'}), zoom = path => globalThis.report(path)",
};
const hooks = registerHooks({
  resolve(id, ctx, next) {
    if (ctx.parentURL?.endsWith("/attendance-import.ts")) {
      if (Object.hasOwn(stubs,id)) return { shortCircuit:true, url:"data:text/javascript,"+encodeURIComponent(stubs[id]) };
      if (id === "./zoom-identity") return next("./zoom-identity.ts",ctx);
      if (id === "../format") return next("../format.ts",ctx);
    }
    return next(id,ctx);
  },
});
const { importZoomAttendance, recordLabLog, zoomMatcher, teamviewerIdMatcher } = await import("../src/lib/integrations/attendance-import.ts");
hooks.deregister();

const students = ["A","B"].map(id => ({id, email:id+"@example.org", full_name:id, enrollment_no:id}));
function fixture() {
  const records = new Map();
  const access = students.map(({id}) => ({student_id:id,enabled:id==="A",external_ref:id==="A"?"12345678":"23456789"}));
  return {
    records, access,
    select: async table => ({students,student_access:access,lab_systems:[{code:"PC1"}]})[table],
    async upsert(table,rows,keys) {
      assert.equal(table,"attendance_records");
      assert.equal(keys,"student_id,source,session_date,external_ref");
      for(const row of rows) records.set(keys.split(",").map(k=>row[k]).join("/"),row);
    },
  };
}
test("ambiguous IDs and conflicting emails are left for review",async()=>{
  const db=fixture();
  db.access[1].external_ref="12345678";
  assert.equal((await teamviewerIdMatcher(db)).match("12345678","A"),null);
  assert.equal(zoomMatcher(students,[{student_id:"B",external_ref:"A@example.org"}])("a@example.org","A"),null);
});
test("lab log replay, repeated lines, unknown IDs and blocked students",async()=>{
  const db=fixture();
  const start=new Date(Date.now()-600000).toISOString().slice(0,19);
  const end=new Date().toISOString().slice(0,19);
  const lines=["12345678","12345678","23456789","99999999"].map(remote_id=>({remote_id,start,end}));
  for(let i=0;i<2;i++) {
    const r=await recordLabLog(db,{name:"PC1",utc_offset_minutes:0},lines);
    assert.equal(r.saved,1);assert.equal(r.blocked,1);assert.equal(r.unknown.length,1);
  }
  assert.equal(db.records.size,1);assert.equal([...db.records.values()][0].duration_minutes,10);
});
test("Zoom merges rejoins, respects access and safely replays reports",async()=>{
  const db=fixture(), now=new Date().toISOString();
  globalThis.report=path=>path.startsWith("/past_meetings")?{meetings:[{start_time:now,uuid:"a/b"}]}:
    {participants:["A","A","B","C"].map(id=>({user_email:id+"@example.org",join_time:now,duration:60}))};
  try {
    for(let i=0;i<2;i++)assert.deepEqual(await importZoomAttendance(db),{meetings:1,saved:1,blocked:1,unknown:1});
    assert.equal(db.records.size,1);assert.equal([...db.records.values()][0].duration_minutes,2);
  } finally { delete globalThis.report; }
});
test("verified alternate emails map automatically but shared addresses never do",()=>{
  const entry={...students[0],alt_email:"Second@example.org"};
  assert.equal(zoomMatcher([entry],[])("second@example.org"),null);
  entry.profile_verified_at="2026-12-01";
  assert.equal(zoomMatcher([entry],[])(" SECOND@example.org "),"A");
  assert.equal(zoomMatcher([entry], [{channel:"zoom",student_id:"B",external_ref:"second@example.org"}])("second@example.org"),null);
});
