"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { BRANDING, BRANDING_MAX_BYTES, BRANDING_TYPES, brandingPath, isBrandingName } from "@/lib/branding";
import { isAdmin, requireStaff } from "@/lib/session";
import { deleteFile, putFile } from "@/lib/storage";

const back = (q: string): never => redirect(`/settings?${q}#branding`);

async function guard(name: string) {
  const s = await requireStaff();
  if (!isAdmin(s)) back(`error=${encodeURIComponent("Only admins can change the seal and signature.")}`);
  if (!isBrandingName(name)) back(`error=${encodeURIComponent("Unknown image.")}`);
  return name as keyof typeof BRANDING;
}

/** PNG starts 89 50 4E 47; JPEG starts FF D8 FF. */
function looksLikeImage(b: Uint8Array) {
  return (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) || (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff);
}

export async function uploadBrandingAction(name: string, form: FormData) {
  const n = await guard(name);
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) back(`error=${encodeURIComponent("Choose an image to upload.")}`);
  const f = file as File;
  if (!BRANDING_TYPES.includes(f.type) || !looksLikeImage(new Uint8Array(await f.slice(0, 4).arrayBuffer())))
    back(`error=${encodeURIComponent("Upload a PNG or JPG image (transparent PNG recommended).")}`);
  if (f.size > BRANDING_MAX_BYTES) back(`error=${encodeURIComponent("Images must be 1 MB or smaller.")}`);
  await putFile(brandingPath(n), f, { upsert: true });
  revalidatePath("/", "layout");
  back(`saved=${encodeURIComponent(`${BRANDING[n]} updated — it now appears on every certificate and letter.`)}`);
}

export async function removeBrandingAction(name: string) {
  const n = await guard(name);
  await deleteFile(brandingPath(n));
  revalidatePath("/", "layout");
  back(`saved=${encodeURIComponent(`${BRANDING[n]} removed.`)}`);
}
