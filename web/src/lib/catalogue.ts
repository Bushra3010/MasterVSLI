import "server-only";
import { parseCsv } from "./csv";
import { putFile, readFile } from "./storage";

/**
 * Office video catalogue for a course (Excel saved as CSV with columns Topic, Title, Date — one row per recorded video).
 * Stored as a small JSON summary per course in Storage, since the learning tables have no recording dates.
 * The same file may also carry one student's progress: a "Completed" column (Yes / No) and/or a "Completed on" date.
 */
export interface CatalogueTopic { topic: string; from: string | null; to: string | null; total: number }
export interface Catalogue { uploaded_at: string; videos: number; topics: CatalogueTopic[] }
/** One student's progress read from the file: videos completed per topic, with the first / last completion date. */
export interface TopicProgress { topic: string; done: number; start: string | null; end: string | null }

const path = (courseId: string) => `catalogue/${courseId}.json`;
const isoDate = (v: string) => {
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); // dd/mm/yyyy (Excel in India)
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
};

const norm = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const YES = new Set(["yes", "y", "done", "completed", "complete", "watched", "1", "true", "✓", "✔", "x"]);

export function parseCatalogue(csv: string): Catalogue & { progress: TopicProgress[] | null } {
  const rows = parseCsv(csv);
  const head = Object.keys(rows[0] ?? {});
  const col = (...names: string[]) => head.find((x) => names.map(norm).includes(x)) ?? null;
  const cTopic = col("topic", "module"), cDate = col("date", "recorded on", "recording date");
  const cDone = col("completed", "watched", "done", "status", "student completed");
  const cDoneOn = col("completed on", "watched on", "completion date", "student date");
  const by = new Map<string, CatalogueTopic>();
  const prog = new Map<string, TopicProgress>();
  let videos = 0;
  for (const r of rows) {
    const topic = cTopic ? (r[cTopic] ?? "").trim() : "";
    if (!topic) continue;
    videos++;
    const d = cDate ? isoDate(r[cDate] ?? "") : null;
    const t = by.get(topic) ?? { topic, from: null, to: null, total: 0 };
    t.total++;
    if (d && (!t.from || d < t.from)) t.from = d;
    if (d && (!t.to || d > t.to)) t.to = d;
    by.set(topic, t);
    if (cDone || cDoneOn) {
      const p = prog.get(topic) ?? { topic, done: 0, start: null, end: null };
      const on = cDoneOn ? isoDate(r[cDoneOn] ?? "") : null;
      const flag = cDone ? (r[cDone] ?? "").trim().toLowerCase() : "";
      if (YES.has(flag) || (!cDone && on) || (on && !["no", "n", "0", "false", "pending"].includes(flag))) {
        p.done++;
        if (on && (!p.start || on < p.start)) p.start = on;
        if (on && (!p.end || on > p.end)) p.end = on;
      }
      prog.set(topic, p);
    }
  }
  if (!videos) throw new Error("No videos found. The CSV needs the columns Topic, Title, Date.");
  return { uploaded_at: new Date().toISOString(), videos, topics: [...by.values()], progress: cDone || cDoneOn ? [...prog.values()] : null };
}

export async function saveCatalogue(courseId: string, c: Catalogue) {
  const { uploaded_at, videos, topics } = c;
  await putFile(path(courseId), new File([JSON.stringify({ uploaded_at, videos, topics })], "catalogue.json", { type: "application/json" }), { upsert: true });
}
export async function loadCatalogue(courseId?: string | null): Promise<Catalogue | null> {
  if (!courseId) return null;
  const f = await readFile(path(courseId)).catch(() => null);
  if (!f) return null;
  try { return JSON.parse(new TextDecoder().decode(f.bytes)) as Catalogue; } catch { return null; }
}
