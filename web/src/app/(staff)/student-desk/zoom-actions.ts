"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setRegistrantStatus, syncRegistrants } from "@/lib/integrations/zoom-registrants";
import { getStore, requireStaff } from "@/lib/session";

const back = (view: string, key: "saved" | "error", msg: string): never => redirect(`/student-desk?tab=zoom&view=${view}&${key}=${encodeURIComponent(msg)}`);

/** "Sync with Zoom now": approve admitted active students, deny on hold / validity completed. */
export async function syncZoomAction() {
  await requireStaff();
  let msg = "";
  try {
    const r = await syncRegistrants(await getStore());
    msg = `Synced with Zoom: ${r.approved} approved, ${r.denied} denied, ${r.waiting} not in admissions (waiting for you).`;
  } catch (e) {
    back("pending", "error", e instanceof Error ? e.message : "Could not reach Zoom");
  }
  revalidatePath("/student-desk");
  back("pending", "saved", msg);
}

/** Approve or deny one registrant by hand (e.g. someone whose Zoom email differs from the admission form). */
export async function decideZoomAction(id: string, email: string, action: "approve" | "deny", view: string) {
  await requireStaff();
  try {
    await setRegistrantStatus(action, [{ id, email }]);
  } catch (e) {
    back(view, "error", e instanceof Error ? e.message : "Could not reach Zoom");
  }
  revalidatePath("/student-desk");
  back(view, "saved", `${email} ${action === "approve" ? "approved" : "denied"} in Zoom.`);
}
