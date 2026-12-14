import { workspace } from "../store";
export async function GET() {
  const ctx = await workspace();
  if (!ctx) return new Response(null, { status: 403 });
  return Response.json(
    { role: ctx.role, revision: ctx.revision, value: ctx.view },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST(req: Request) {
  if (
    req.headers.get("content-type") !== "application/json" ||
    req.headers.get("sec-fetch-site") !== "same-origin"
  )
    return new Response(null, { status: 403 });
  const ctx = await workspace();
  if (!ctx) return new Response(null, { status: 403 });
  const { revision, role, value } = await req.json();
  if (
    ctx.revision !== revision ||
    ctx.role !== role ||
    !(await ctx.save(value))
  )
    return new Response(null, { status: 409 });
  return Response.json({ revision: revision + 1 });
}
