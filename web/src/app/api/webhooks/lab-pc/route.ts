import { NextResponse } from "next/server";
import { z } from "zod";
import { safeEqual } from "@/lib/integrations/crypto";
import { integrationSettings } from "@/lib/integrations/settings";
import { getServiceRepo } from "@/lib/server";

/**
 * Lab PC tool → attendance. Each lab PC posts its TeamViewer log (Connections_incoming.txt) every 10 minutes.
 * POST with header x-api-key: the lab PC key from Settings → TeamViewer.
 * { "pc": "MASTERVLSI-104", "teamviewer_id": "1232449390", "utc_offset_minutes": 330,
 *   "sessions": [{ "remote_id": "1 234 567 890", "remote_name": "Asha", "start": "11-12-2026 10:15:22", "end": "11-12-2026 12:40:03" }] }
 */
const Line = z.object({
  remote_id: z.coerce.string().max(40),
  remote_name: z.coerce.string().max(200).optional(),
  start: z.coerce.string().max(40),
  end: z.coerce.string().max(40).optional(),
});
const Body = z.object({
  log_found: z.boolean().optional(),
  pc: z.string().trim().min(1).max(80),
  teamviewer_id: z.coerce.string().max(40).optional(),
  utc_offset_minutes: z.coerce.number().int().min(-900).max(900).optional(),
  local_time: z.string().max(40).optional(),
  sessions: z.array(Line).max(5000).default([]),
});

/**
 * The PC's clock compared with the real time gives the offset its TeamViewer log is written in, even when the PC's
 * time zone is set wrongly (for example UTC on a clock showing Indian time).
 */
function clockOffset(local?: string) {
  const m = local?.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return undefined;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  const minutes = Math.round((wall - Date.now()) / 60000 / 15) * 15;
  return Math.abs(minutes) <= 900 ? minutes : undefined;
}

export async function POST(req: Request) {
  const repo = getServiceRepo();
  const key = (await integrationSettings()).lab_pc_key ?? process.env.LAB_PC_KEY;
  const got = req.headers.get("x-api-key") ?? "";
  if (key ? !safeEqual(got, key) : repo.mode !== "demo") return NextResponse.json({ error: "Wrong or missing lab PC key. Create one in ERP → Settings → TeamViewer and set this PC up again." }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const { recordLabLog } = await import("@/lib/integrations/attendance-import");
  const { getServiceStore } = await import("@/lib/session");
  const b = parsed.data;
  const r = await recordLabLog(getServiceStore(), { name: b.pc, log_found: b.log_found, teamviewer_id: b.teamviewer_id, utc_offset_minutes: clockOffset(b.local_time) ?? b.utc_offset_minutes }, b.sessions);
  return NextResponse.json({ system: r.system, sessions: r.sessions, saved: r.saved, blocked: r.blocked, not_linked: r.unknown.length });
}
