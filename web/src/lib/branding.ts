import "server-only";
import { listFolder } from "./storage";

/**
 * Seal and signature images printed on certificates and letters. Kept in Storage at fixed paths
 * (branding/seal, branding/signature) so no database column is needed; served by /api/public/branding/[name].
 */
export const BRANDING = { seal: "Company seal / stamp", signature: "Authorised signature" } as const;
export type BrandingName = keyof typeof BRANDING;
export const BRANDING_MAX_BYTES = 1024 * 1024;
export const BRANDING_TYPES = ["image/png", "image/jpeg"];
const FOLDER = "branding";

export const isBrandingName = (n: string): n is BrandingName => Object.hasOwn(BRANDING, n);
export const brandingPath = (n: BrandingName) => `${FOLDER}/${n}`;

export type BrandingImages = Partial<Record<BrandingName, string>>;

/** Image URLs for whichever of the two images are uploaded (cache-busted by upload time). Never throws. */
export async function brandingImages(): Promise<BrandingImages> {
  try {
    const files = await listFolder(FOLDER);
    const out: BrandingImages = {};
    for (const f of files) {
      if (!isBrandingName(f.name)) continue;
      const v = Date.parse(f.updatedAt);
      out[f.name] = `/api/public/branding/${f.name}${Number.isFinite(v) ? `?v=${v}` : ""}`;
    }
    return out;
  } catch {
    return {};
  }
}
