import { workspace } from "../store";
const reasons: [RegExp, string][] = [
  [/Duplicate student email/, "Not saved: this email is already used by another student."],
  [/Name required/, "Not saved: the name cannot be blank."],
  [/Duplicate payment reference/, "Not saved: this payment reference (UTR) is already used."],
  [/installment/i, "Not saved: select the correct installment in Fees first."],
  [/mobile country code/, "Not saved: check the mobile country code."],
  [/admission date|validity period/, "Not saved: check the admission date and validity."],
  [/Unsupported document type/, "Not saved: this file type is not accepted."],
  [/Document size|file size|oversized/, "Not saved: the file is too large."],
];
const sameRevision = async (revision: number) => (await workspace(false))?.revision === revision;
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
  const ctx = await workspace(false);
  if (!ctx) return new Response(null, { status: 403 });
  const { revision, role, value } = await req.json();
  if (ctx.role !== role) return new Response(null, { status: 403 });
  if (ctx.revision !== revision) return new Response(null, { status: 409 });
  try {
    if (!(await ctx.save(value))) return new Response(null, { status: 409 });
  } catch (e) {
    const text = String((e as Error)?.message ?? e);
    console.error("workspace save failed:", text);
    // The student record moved on between reading and writing: the page reads it again.
    if (/Stale ERP record|Student status changed/.test(text) && !(await sameRevision(revision)))
      return new Response(null, { status: 409 });
    const known = reasons.find(([like]) => like.test(text));
    return Response.json(
      { error: known?.[1] ?? "Not saved: the server could not store this change. Press Try again; if it repeats, tell the office." },
      { status: 422 },
    );
  }
  return Response.json({ revision: revision + 1 });
}
