import { readFile } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/clients";
import { decode } from "./files";
import type { Row } from "./model";
import { uuidPattern } from "./profile-sync";

const MAX = 20;

/** Terms & Conditions images: already posted ones keep their stored file, new ones are uploaded. */
export function termsUploads(posted: Row[], next: Row[], by: string) {
  const known = new Map(posted.map((x) => [x.id, x]));
  const uploads: { path: string; file: File }[] = [];
  const list: Row[] = [];
  for (const x of Array.isArray(next) ? next.slice(0, MAX) : []) {
    if (!x || list.some((r) => r.id === x.id)) continue;
    const old = known.get(x.id);
    if (old) {
      list.push(old);
      continue;
    }
    if (!uuidPattern.test(x.id) || typeof x.data !== "string") continue;
    const name = String(x.name || "Terms").slice(0, 120);
    const file = decode(x.data, name, true);
    const path = "terms/" + x.id + "." + file.type.split("/")[1];
    uploads.push({ path, file });
    list.push({ id: x.id, name, path, by, at: new Date().toISOString() });
  }
  return { list, uploads };
}

/** Adds a private link that works for 12 hours. The link itself is never stored. */
export async function termsLinks(list: Row[], demo: boolean) {
  if (!list.length) return [];
  if (demo)
    return Promise.all(
      list.map(async (x) => {
        const f = await readFile(x.path);
        return {
          ...x,
          url: f
            ? `data:${f.type};base64,${Buffer.from(f.bytes).toString("base64")}`
            : "",
        };
      }),
    );
  const { data, error } = await supabaseAdmin()
    .storage.from("student-docs")
    .createSignedUrls(
      list.map((x) => x.path),
      43200,
    );
  // The workspace still opens if the pictures cannot be reached.
  if (error) return list.map((x) => ({ ...x, url: "" }));
  const links = new Map(data.map((x) => [x.path, x.signedUrl]));
  return list.map((x) => ({ ...x, url: links.get(x.path) || "" }));
}
