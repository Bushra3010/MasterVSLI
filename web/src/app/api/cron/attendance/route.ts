import { safeEqual } from "@/lib/integrations/crypto";
import { syncAttendance } from "@/lib/integrations/attendance-job";

export async function POST(request: Request) {
  const key = process.env.CRON_SECRET;
  if (!key || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${key}`)) {
    return Response.json({ ok: false }, { status: 401 });
  }
  const result = await syncAttendance("scheduled");
  if ("error" in result) return Response.json({ ok: false }, { status: 502 });
  return Response.json(result);
}
