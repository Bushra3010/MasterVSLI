import { NextResponse } from "next/server";
import { saveTenant } from "@/lib/tenant-link";

/** A tenant saves their own details through the private link the office gave them. */
export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin) return new Response(null, { status: 403 });
  const form = await req.formData().catch(() => new FormData());
  const key = String(form.get("k") ?? "");
  const error = await saveTenant(key, form);
  const to = new URL("/tenant-profile", req.url);
  to.searchParams.set("k", key);
  to.searchParams.set(error ? "error" : "saved", error ?? "1");
  return NextResponse.redirect(to, 303);
}
