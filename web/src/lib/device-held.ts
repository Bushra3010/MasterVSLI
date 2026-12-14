import { cookies, headers } from "next/headers";
import { getServiceRepo } from "@/lib/server";
import { checkDevice } from "@/lib/student-rules";

/** True when this browser isn't one of the student's approved devices (the check also records it and holds the profile). */
export async function deviceHeld(studentId: string) {
  const jar = await cookies();
  const id = jar.get("mvl_dev")?.value;
  if (!id || jar.get("mvl_dev_new")) return false; // first request from this browser: the id is set on this response and checked from the next one
  const repo = getServiceRepo();
  const p = await repo.profile(studentId);
  if (!p) return false;
  return (await checkDevice(repo, p.student, id, (await headers()).get("user-agent") ?? "")) === "held";
}
