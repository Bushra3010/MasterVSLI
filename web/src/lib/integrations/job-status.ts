import "server-only";
import { putFile, readFile } from "../storage";

type Jobs = {
  approvals: { linked: number; review: number; approved: number; denied: number; waiting: number };
  reminders: { sent: number; skipped: number; failed: number; not_configured: number };
};
type Result<K extends keyof Jobs> = { at: string } & (Jobs[K] | { error: string });
const path = (job: keyof Jobs) => `settings/job-${job}.json`;

export async function recordJob<K extends keyof Jobs>(job: K, result: Jobs[K] | { error: string }) {
  const data = { ...result, at: new Date().toISOString() };
  await putFile(path(job), new File([JSON.stringify(data)], "job.json", { type: "application/json" }), { upsert: true });
}

export async function readJob<K extends keyof Jobs>(job: K): Promise<Result<K> | null> {
  const file = await readFile(path(job));
  return file ? JSON.parse(new TextDecoder().decode(file.bytes)) : null;
}
