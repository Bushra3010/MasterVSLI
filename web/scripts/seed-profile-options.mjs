// Run once per deployment target. Preserve all existing options and concurrent edits.
import { createClient } from "@supabase/supabase-js";
import { COUNTRY_CODES } from "../src/lib/phone.ts";
import { readFileSync } from "node:fs";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!url || new URL(url).hostname.split(".")[0] !== process.argv[2]) throw Error("Check target project");
const db = createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
const source = readFileSync("public/workspace.txt","utf8");
const defaults = JSON.parse(source.match(/^const choices=(\{.*\});$/m)[1].replaceAll("'", '"'));
const {data,error} = await db.from("erp_workspace").select("revision,payload").eq("id",1).single();
if(error) throw error;
const {revision,payload}=data;
const prior=payload.profileOptions||{};
const profileOptions = {...prior};
for(const [field,values] of Object.entries({...defaults, Skills:["Verilog","SystemVerilog","UVM","RTL Design","Static Timing Analysis","Physical Design","Analog Layout","DFT","Python","Tcl"], "Country codes": COUNTRY_CODES.map(([code,name])=>code+" "+name)})){
  if(!Array.isArray(prior[field])||!prior[field].length)profileOptions[field]=values;
}
if(JSON.stringify(prior)!==JSON.stringify(profileOptions)){
 const result=await db.from("erp_workspace").update({revision:revision+1,payload:{...payload,profileOptions}}).eq("id",1).eq("revision",revision).select("revision").single();
 if(result.error)throw result.error;
}
console.log("Profile option groups",Object.keys(profileOptions).length);
