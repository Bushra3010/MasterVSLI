"use server";

import { revalidatePath } from "next/cache";
import { saveDriveColumns, removeDriveColumns } from "@/lib/drive-columns";
import { getStore, isAdmin, requireStaff } from "@/lib/session";
import type { Drive } from "@/lib/types";

export type ColumnsResult = { ok: boolean; message: string; columns?: string[] };

/** Saves the Google Sheet / Excel columns for one drive. */
export async function saveDriveColumnsAction(driveId: string, columns: string[]): Promise<ColumnsResult> {
  await requireStaff();
  try {
    const saved = await saveDriveColumns(driveId, columns);
    revalidatePath("/placements");
    revalidatePath(`/placements/${driveId}`);
    return { ok: true, message: `Saved ${saved.length} columns`, columns: saved };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't save the columns" };
  }
}

/** Renames a drive (company name shown on the tab and the sheet). */
export async function renameDriveAction(driveId: string, company: string, jobRole: string): Promise<ColumnsResult> {
  await requireStaff();
  const c = company.trim().slice(0, 120);
  const r = jobRole.trim().slice(0, 120);
  if (c.length < 2) return { ok: false, message: "Enter the company name" };
  await (await getStore()).update<Drive>("placement_drives", { id: driveId }, { company: c, ...(r ? { job_role: r } : {}) });
  revalidatePath("/placements");
  return { ok: true, message: "Drive renamed" };
}

/** Deletes a drive and its responses (admins only). */
export async function deleteDriveAction(driveId: string): Promise<ColumnsResult> {
  const s = await requireStaff();
  if (!isAdmin(s)) return { ok: false, message: "Only an admin can delete a drive" };
  const db = await getStore();
  await db.remove("drive_responses", { drive_id: driveId });
  await db.remove("placement_drives", { id: driveId });
  await removeDriveColumns(driveId);
  revalidatePath("/placements");
  return { ok: true, message: "Drive deleted" };
}
