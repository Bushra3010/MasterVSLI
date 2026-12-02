import { brandingPath, isBrandingName } from "@/lib/branding";
import { readFile } from "@/lib/storage";

/** Seal / signature image for certificates and letters. Public: they are printed on documents anyone can verify. */
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!isBrandingName(name)) return new Response("Not found", { status: 404 });
  const file = await readFile(brandingPath(name));
  if (!file) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  // Letter pages link with ?v=<upload time>, so a versioned URL never changes and can be cached for long.
  const versioned = new URL(request.url).searchParams.has("v");
  return new Response(new Blob([file.bytes as BlobPart]), {
    headers: {
      "content-type": file.type === "image/jpeg" ? "image/jpeg" : "image/png",
      "cache-control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
}
