import "server-only";
import { readFile, putFile, deleteFile } from "./storage";
import { SHEET_COLUMNS } from "./integrations/google-sheets";

/**
 * Google Sheet / Excel columns chosen per placement drive (companies ask for different formats).
 * Kept in Storage at settings/drive-columns/<drive id>.json, so no database change is needed.
 * A column whose name matches a profile field (see SHEET_COLUMNS) is filled in; any other name is left blank
 * for the coordinator to fill in the sheet.
 */
const path = (driveId: string) => `settings/drive-columns/${driveId.replace(/[^\w-]/g, "")}.json`;
export const MAX_COLUMNS = 40;

export function cleanColumns(cols: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of cols) {
    const c = raw.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!c || seen.has(c.toLowerCase())) continue;
    seen.add(c.toLowerCase());
    out.push(c);
  }
  return out.slice(0, MAX_COLUMNS);
}

/** The drive's own columns, or the standard set when none were saved. Never throws. */
export async function driveColumns(driveId: string): Promise<{ columns: string[]; custom: boolean }> {
  try {
    const f = await readFile(path(driveId));
    if (f) {
      const cols = cleanColumns(JSON.parse(new TextDecoder().decode(f.bytes)) as string[]);
      if (cols.length) return { columns: cols, custom: true };
    }
  } catch {
    /* fall back to the standard columns */
  }
  return { columns: [...SHEET_COLUMNS], custom: false };
}

export async function saveDriveColumns(driveId: string, cols: string[]) {
  const columns = cleanColumns(cols);
  if (!columns.length) throw new Error("Add at least one column");
  await putFile(path(driveId), new File([JSON.stringify(columns)], "columns.json", { type: "application/json" }), { upsert: true });
  return columns;
}

export const removeDriveColumns = (driveId: string) => deleteFile(path(driveId)).catch(() => undefined);
