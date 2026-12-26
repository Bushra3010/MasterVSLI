import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/integrations/crypto";
import { integrationSettings } from "@/lib/integrations/settings";

/**
 * Receives punches from the attendance software at the institute. It always calls the ERP; the ERP never connects to it.
 * POST, Authorization: Bearer <token created in Settings>, body { "records": [...] }.
 * 200 only after storing · 401 token missing or wrong · 422 content wrong · 500 problem here (the institute sends again).
 * The token can only add punches: this address reads nothing back.
 */
export async function POST(req: Request) {
  const { MAX_PUNCH_BYTES, MAX_PUNCH_RECORDS, WrongPunch, checkPunch, sha256Hex, storePunches } = await import("@/lib/integrations/punches");
  const size = Number(req.headers.get("content-length") ?? 0);
  if (size > MAX_PUNCH_BYTES) return NextResponse.json({ error: "too large" }, { status: 413 });
  const hash = (await integrationSettings()).punch_token_hash;
  const given = (req.headers.get("authorization") ?? "").match(/^Bearer (.+)$/)?.[1] ?? "";
  if (!hash || !given || !safeEqual(await sha256Hex(given), hash)) {
    // Refused requests are logged without the token.
    console.warn("punches: refused request", { hasToken: Boolean(given), configured: Boolean(hash) });
    return NextResponse.json({ error: "not allowed" }, { status: 401 });
  }
  const raw = await req.text();
  if (raw.length > MAX_PUNCH_BYTES) return NextResponse.json({ error: "too large" }, { status: 413 });
  let rows;
  try {
    const body = JSON.parse(raw) as { records?: unknown };
    const records = body && typeof body === "object" ? body.records : null;
    if (!Array.isArray(records) || records.length > MAX_PUNCH_RECORDS) throw new WrongPunch("records is missing or too long");
    const at = new Date().toISOString();
    rows = records.map((r) => checkPunch(r, at));
  } catch (e) {
    return NextResponse.json({ error: e instanceof WrongPunch ? e.message : "the content is not valid JSON" }, { status: 422 });
  }
  try {
    const { getServiceStore } = await import("@/lib/session");
    // An empty list is a connection test: nothing is stored.
    const r = rows.length ? await storePunches(getServiceStore(), rows) : { stored: 0, repeated: 0 };
    return NextResponse.json({ status: "ok", ...r });
  } catch (e) {
    console.error("punches: could not store", String((e as Error)?.message ?? e).slice(0, 300));
    return NextResponse.json({ error: "could not store, send again later" }, { status: 500 });
  }
}
