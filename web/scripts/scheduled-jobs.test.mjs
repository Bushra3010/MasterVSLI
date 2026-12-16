import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import cron from "../../workers/cron/src/index.ts";

const hooks=registerHooks({
  resolve(id,ctx,next){
    if(ctx.parentURL?.endsWith("/zoom-registrants.ts")){
      if(id==="./zoom-identity")return next("./zoom-identity.ts",ctx);
      if(id==="server-only"||id==="./settings") return {shortCircuit:true,url:"data:text/javascript,export const integrationSettings=async()=>({})"};
    }
    return next(id,ctx);
  }
});
const {verdictFor}=await import("../src/lib/integrations/zoom-registrants.ts");
hooks.deregister();
test("approval decisions never pick the first owner of a shared address",()=>{
  const student={id:"a",email:"s@example.org",status:"active"};
  const row={student_id:"a",channel:"zoom",enabled:true};
  const check=(email,s=student,a=row)=>verdictFor(email,{students:[s],access:[a]}).action;
  assert.equal(check(""),"manual");
  assert.equal(check("S@example.org"),"approve");
  assert.equal(check(student.email,{...student,status:"on_hold"}),"deny");
  assert.equal(check(student.email,student,{...row,enabled:false}),"deny");
  assert.equal(check(student.email,student,{...row,student_id:"b",external_ref:student.email}),"manual");
  assert.equal(check("verified@example.org",{...student,alt_email:"verified@example.org",profile_verified_at:"2026-12-01"}),"approve");
});

async function schedule(expression,minutes){
  const tasks=[],paths=[];
  const ERP={fetch:async request=>{
    assert.equal(request.method,"POST");
    assert.equal(request.headers.get("authorization"),"Bearer fixture");
    paths.push(new URL(request.url).pathname);
    return new Response(null,{status:200});
  }};
  await cron.scheduled({cron:expression,scheduledTime:Date.UTC(2026,11,16,16,minutes)},
    {ERP,ERP_URL:"https://example.invalid",CRON_SECRET:"fixture"},{waitUntil:p=>tasks.push(p)});
  await Promise.all(tasks);
  return paths;
}
test("independent service calls for attendance, approvals and calendar",async()=>{
  assert.deepEqual(await schedule("*/10 * * * *",20),["/api/cron/attendance","/api/cron/sync","/api/cron/reminders"]);
});
test("only the hourly event sends reminders on the hour",async()=>{
  assert.deepEqual(await schedule("*/10 * * * *",0),["/api/cron/attendance","/api/cron/sync"]);
  assert.deepEqual(await schedule("0 * * * *",0),["/api/cron/reminders"]);
});
