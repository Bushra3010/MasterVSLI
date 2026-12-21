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

/** Private links that work for 12 hours. They are never stored. */
async function linksFor(paths: string[], demo: boolean) {
  const links = new Map<string, string>();
  if (!paths.length) return links;
  if (demo) {
    for (const path of paths) {
      const f = await readFile(path);
      if (f) links.set(path, `data:${f.type};base64,${Buffer.from(f.bytes).toString("base64")}`);
    }
    return links;
  }
  const { data } = await supabaseAdmin()
    .storage.from("student-docs")
    .createSignedUrls(paths, 43200);
  // The workspace still opens if the pictures cannot be reached.
  for (const x of data ?? []) if (x.path && x.signedUrl) links.set(x.path, x.signedUrl);
  return links;
}
export async function termsLinks(list: Row[], demo: boolean) {
  const links = await linksFor(list.map((x) => x.path), demo);
  return list.map((x) => ({ ...x, url: links.get(x.path) || "" }));
}

/** Profile photos cannot use the signed-in document address inside the workspace frame. */
export async function photoLinks(students: Row[], demo: boolean) {
  const photos = students.map((s) => s.identityDocs?.["Profile photo"]).filter((p) => p?.path);
  const links = await linksFor(photos.map((p) => p.path), demo);
  for (const p of photos) {
    p.url = links.get(p.path) || "";
    delete p.path;
  }
}
