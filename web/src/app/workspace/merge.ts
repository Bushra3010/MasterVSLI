/* eslint-disable @typescript-eslint/no-explicit-any */
// Several people work in the ERP at once. When someone else saved first, only what this person
// changed (base → mine) is put on top of the latest records (theirs); nothing else is touched.
const same = (a: any, b: any) => a === b || JSON.stringify(a) === JSON.stringify(b);
const plain = (v: any) => !!v && typeof v === "object" && !Array.isArray(v);
const keyed = (list: any[]) =>
  list.every((x) => plain(x) && typeof x.id === "string" && x.id) &&
  new Set(list.map((x) => x.id)).size === list.length;

function mergeList(base: any[], mine: any[], theirs: any[]): any[] {
  if (keyed(base) && keyed(mine) && keyed(theirs)) {
    const before = new Map(base.map((x) => [x.id, x]));
    const now = new Map(mine.map((x) => [x.id, x]));
    const latest = new Set(theirs.map((x) => x.id));
    const kept = theirs
      .filter((x) => !before.has(x.id) || now.has(x.id))
      .map((x) => {
        const m = now.get(x.id);
        return m ? merge(before.get(x.id), m, x) : x;
      });
    const fresh = (x: any) => !before.has(x.id) && !latest.has(x.id);
    // New records stay at the end they were added to.
    const first = mine.findIndex((x) => before.has(x.id));
    const lead = first > 0 ? mine.slice(0, first).filter(fresh) : [];
    return [...lead, ...kept, ...mine.filter((x) => fresh(x) && !lead.includes(x))];
  }
  const extra = mine.length - base.length;
  if (extra >= 0 && same(mine.slice(0, base.length), base))
    return [...theirs, ...mine.slice(base.length)];
  if (extra > 0 && same(mine.slice(extra), base))
    return [...mine.slice(0, extra), ...theirs];
  // Rows with a fixed place, such as Father / Mother.
  if (!extra && theirs.length === mine.length && [...base, ...mine, ...theirs].every(plain))
    return mine.map((m, i) => merge(base[i], m, theirs[i]));
  return mine;
}

export function merge(base: any, mine: any, theirs: any): any {
  if (same(base, mine)) return theirs;
  if (same(base, theirs) || same(mine, theirs)) return mine;
  if (Array.isArray(mine) && Array.isArray(theirs))
    return mergeList(Array.isArray(base) ? base : [], mine, theirs);
  if (plain(mine) && plain(theirs)) {
    const from = plain(base) ? base : {};
    const out: any = { ...theirs };
    for (const k of new Set([...Object.keys(from), ...Object.keys(mine)])) {
      if (!Object.hasOwn(mine, k)) delete out[k];
      else if (!same(from[k], mine[k])) out[k] = merge(from[k], mine[k], theirs[k]);
    }
    return out;
  }
  return mine;
}
