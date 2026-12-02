import "server-only";
import { parseCsv } from "./csv";
import { putFile, readFile } from "./storage";

/**
 * Office video catalogue for a course (Excel saved as CSV with columns Topic, Title, Date — one row per recorded video).
 * Stored as a small JSON summary per course in Storage, since the learning tables have no recording dates.
 */
export interface CatalogueTopic { topic: string; from: string | null; to: string | null; total: number }
export interface Catalogue { uploaded_at: string; videos: number; topics: CatalogueTopic[] }

const path = (courseId: string) => `catalogue/${courseId}.json`;
const isoDate = (v: string) => {
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); // dd/mm/yyyy (Excel in India)
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
};

export function parseCatalogue(csv: string): Catalogue {
  const rows = parseCsv(csv);
  const key = (r: Record<string, string>, ...names: string[]) => {
    const k = Object.keys(r).find((x) => names.includes(x.trim().toLowerCase()));
    return k ? (r[k] ?? "").trim() : "";
  };
  const by = new Map<string, CatalogueTopic>();
  let videos = 0;
  for (const r of rows) {
    const topic = key(r, "topic", "module");
    if (!topic) continue;
    videos++;
    const d = isoDate(key(r, "date", "recorded on", "recording date"));
    const t = by.get(topic) ?? { topic, from: null, to: null, total: 0 };
    t.total++;
    if (d && (!t.from || d < t.from)) t.from = d;
    if (d && (!t.to || d > t.to)) t.to = d;
    by.set(topic, t);
  }
  if (!videos) throw new Error("No videos found. The CSV needs the columns Topic, Title, Date.");
  return { uploaded_at: new Date().toISOString(), videos, topics: [...by.values()] };
}

export async function saveCatalogue(courseId: string, c: Catalogue) {
  await putFile(path(courseId), new File([JSON.stringify(c)], "catalogue.json", { type: "application/json" }), { upsert: true });
}
export async function loadCatalogue(courseId?: string | null): Promise<Catalogue | null> {
  if (!courseId) return null;
  const f = await readFile(path(courseId)).catch(() => null);
  if (!f) return null;
  try { return JSON.parse(new TextDecoder().decode(f.bytes)) as Catalogue; } catch { return null; }
}
