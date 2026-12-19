import type { Row } from "./model";

// Never return raw directory records or another student's saved profile to a student.
export function profileOptions(config:Row, rows: Row[], colleges:Row[]) {
 const choices: Record<string,string[]> = {};
 for(const [key,values] of Object.entries(config||{})){
   if(!Array.isArray(values)||["__proto__","prototype","constructor"].includes(key)) continue;
   choices[key]=values.filter((v):v is string=>typeof v==="string"&&!!v.trim());
 }
 const options=(...keys:string[])=>rows.filter(r=>keys.includes(r.category)).map(r=>r.value);
 const combine=(...values:unknown[])=>Array.from(new Set(values.filter((v):v is string=>typeof v==="string"&&!!v.trim())));
 const institutes=colleges.filter(c=>c.name).map(c=>({Institute:c.name,Location:c.city||"",State:c.state||"","Board / University":c.affiliation||""}));
 const lists:Record<string,string[]>={
   "Board / University":combine(...options("board","university"),...institutes.map(c=>c["Board / University"])),
   Location:combine(...institutes.map(c=>c.Location)),
   Institute:combine(...institutes.map(c=>c.Institute)),
   Skills:choices.Skills||[],
   Degree:options("stream"),
   Designation:options("designation","contact_position"),
   State:combine(...institutes.map(c=>c.State)),
 };
 for(const key of ["Degree","Designation","State"])if(choices[key]?.length)choices[key]=combine(...choices[key],...lists[key]);
 return {choices,lists,institutes};
}
