import type { Row } from "./model";

// Never return raw directory records or another student's saved profile to a student.
export function profileOptions(config:Row, rows: Row[], colleges:Row[], removed?:Row) {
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
 // An option an admin removed stays removed even when directory records still mention it.
 const gone=(key:string)=>new Set(Array.isArray(removed?.[key])?removed[key]:[]);
 for(const key of ["Degree","Designation","State"])if(choices[key]?.length)choices[key]=combine(...choices[key],...lists[key].filter(v=>!gone(key).has(v)));
 return {choices,lists,institutes};
}

/** Option lists an admin saved from a dropdown: a few short, unique strings per field. */
export function cleanOptions(value: unknown, min = 1): Record<string,string[]> | null {
 if(!value||typeof value!=="object"||Array.isArray(value)) return null;
 const entries=Object.entries(value as Row);
 if(entries.length>60) return null;
 const out: Record<string,string[]> = {};
 for(const [key,values] of entries){
   if(["__proto__","prototype","constructor"].includes(key)||key.length>60||!Array.isArray(values)||values.length>600) return null;
   const list=[...new Set(values.map(v=>typeof v==="string"?v.trim():""))];
   if(list.some(v=>!v||v.length>120)||list.length<min) return null;
   out[key]=list;
 }
 return out;
}
