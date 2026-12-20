// node --experimental-strip-types --test scripts/ontime.test.mjs
// The two reply formats OnTime Employee Manager sent as their demo API, word for word.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const stubs = {
  "server-only": "export {}",
  "./attendance-import": "export const recordPunches = async (db, repo, punches) => ({ saved: punches.length, blocked: 0, unknown: [] })",
  "./settings": "export const integrationSettings = async () => globalThis.ontimeSettings ?? {}, recordIntegrationStatus = async () => {}",
};
const hooks = registerHooks({
  resolve(id, ctx, next) {
    if (ctx.parentURL?.endsWith("/ontime.ts")) {
      if (Object.hasOwn(stubs, id)) return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(stubs[id]) };
      if (id === "../format") return next("../format.ts", ctx);
    }
    return next(id, ctx);
  },
});
const { ontimePunches, ontimeTime, fetchOnTime, importOnTime, ONTIME_DEFAULT_URL } = await import("../src/lib/integrations/ontime.ts");
hooks.deregister();

const raw = { STATUS: "true", Data: [{ card_number: "2", NAME: "Abhishek Kumar", Is_Fingure_Based: "Yes", Is_RF_Based: "No", Punch_Date: "2022-11-03T10:15:00" }] };
const processed = { STATUS: "true", Data: [{ "Transaction_ID ": 1, Attendance_Date: "2023-07-01T00:00:00", EMP_ID: "2", Card_Number: "2", Employee_Name: "Abhishek Kumar", In_Time: "2023-07-01T10:00:00", Out_Time: "2023-07-01T18:35:00", Device_Code: "1", PreviousDay: "0" }] };

test("raw punch format gives one punch at India time", () => {
  assert.deepEqual(ontimePunches(raw.Data), [{ device_id: "ONTIME-1", user_code: "2", timestamp: "2022-11-03T04:45:00.000Z", name: "Abhishek Kumar" }]);
});

test("In / Out format gives an in punch and an out punch", () => {
  assert.deepEqual(ontimePunches(processed.Data), [
    { device_id: "ONTIME-1", user_code: "2", timestamp: "2023-07-01T04:30:00.000Z", name: "Abhishek Kumar" },
    { device_id: "ONTIME-1", user_code: "2", timestamp: "2023-07-01T13:05:00.000Z", name: "Abhishek Kumar" },
  ]);
});

test("a missing logout stays missing", () => {
  const rows = [{ ...processed.Data[0], Out_Time: "1900-01-01T00:00:00" }, { ...processed.Data[0], Card_Number: "3", Out_Time: null }];
  assert.deepEqual(ontimePunches(rows).map((p) => p.user_code + " " + p.timestamp), ["2 2023-07-01T04:30:00.000Z", "3 2023-07-01T04:30:00.000Z"]);
  assert.equal(ontimeTime(""), "");
});

test("the import asks OnTime for India dates and reads both addresses", async () => {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push([String(url), init.headers]); return new Response(JSON.stringify(String(url).includes("/RawDataAPI/") ? raw : processed)); };
  try {
    const a = await importOnTime({}, {}, 2);
    assert.equal(a.rows, 1); assert.equal(a.punches, 2); assert.equal(a.saved, 2);
    assert.match(calls[0][0], new RegExp("^" + ONTIME_DEFAULT_URL.replaceAll(".", "\\.") + "\\?StartDate=\\d{4}-\\d\\d-\\d\\d&EndDate=\\d{4}-\\d\\d-\\d\\d$"));
    globalThis.ontimeSettings = { ontime_url: "https://ontimeemployeemanager.com/RawDataAPI/api/Attendance/EmployeeAttendance_PeriodWise?StartDate=2023-07-01&EndDate=2023-07-02", ontime_key: "k" };
    const b = await importOnTime({}, {}, 1);
    assert.equal(b.punches, 1);
    assert.ok(calls[1][0].includes("/RawDataAPI/") && !calls[1][0].includes("2023-07-01"));
    assert.equal(calls[1][1]["x-api-key"], "k");
    globalThis.fetch = async () => new Response(JSON.stringify({ STATUS: "false", Data: null }));
    assert.deepEqual((await fetchOnTime(1)).rows, []);
    // What the live address answers for a period without punches.
    globalThis.fetch = async () => new Response('{"STATUS":"true","Data":"Record not found","Error":""}');
    assert.deepEqual((await importOnTime({}, {}, 1)).punches, 0);
    globalThis.fetch = async () => new Response("denied", { status: 403 });
    await assert.rejects(fetchOnTime(1), /access refused/);
  } finally { globalThis.fetch = real; delete globalThis.ontimeSettings; }
});
