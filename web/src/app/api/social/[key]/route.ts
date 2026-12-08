import { getStudentReadRepo } from "@/lib/server";
import { getSession } from "@/lib/session";
import { SOCIAL_LINKS } from "@/lib/social";

/** Registration step 1: records that the student opened an official MasterVLSI page, then sends them there. */
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const link = SOCIAL_LINKS.find((l) => l.key === key);
  if (!link) return new Response("Not found", { status: 404 });
  const s = await getSession();
  if (s?.role === "student" && s.studentId) {
    const repo = await getStudentReadRepo();
    const p = await repo.profile(s.studentId);
    const x = p?.student.extra ?? {};
    if (p && !x.social?.opened?.[key]) {
      await repo.updateStudent(s.studentId, { extra: { ...x, social: { ...x.social, opened: { ...x.social?.opened, [key]: new Date().toISOString() } } } }).catch(() => {});
    }
  }
  return new Response(null, { status: 302, headers: { location: link.url, "cache-control": "no-store" } });
}
