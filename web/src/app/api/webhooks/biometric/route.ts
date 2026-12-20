import { NextResponse } from "next/server";
import { z } from "zod";
import { checkApiKey } from "@/lib/integrations/crypto";
import { getServiceRepo } from "@/lib/server";

/**
 * Biometric devices (or the bridge polling them, e.g. eSSL/ZKTeco push) → attendance.
 * POST with header x-api-key: BIOMETRIC_API_KEY
 * { "punches": [{ "device_id": "BIO-HYD-01", "user_code": "MVL2026001", "timestamp": "2026-11-21T04:02:00Z", "direction": "in" }] }
 * First punch of the day is check-in; later punches extend check-out and duration.
 */
const Punch = z.object({
  device_id: z.string(),
  user_code: z.string(),
  timestamp: z.string(),
  direction: z.enum(["in", "out"]).optional(),
  name: z.string().max(120).optional(),
});
const Body = z.object({ punches: z.array(Punch).min(1).max(500) });

export async function POST(req: Request) {
  const repo = getServiceRepo();
  if (!checkApiKey(req, process.env.BIOMETRIC_API_KEY, repo.mode === "demo")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const { recordPunches } = await import("@/lib/integrations/attendance-import");
  const { getServiceStore } = await import("@/lib/session");
  const r = await recordPunches(getServiceStore(), repo, parsed.data.punches);
  const results = r.results;
  return NextResponse.json({ results });
}
