import { FormGuard } from "@/components/form-guard";
import { Sidebar } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { ActionStrip } from "@/components/student360";
import { HideOn } from "@/components/hide-on";
import { requireStudent } from "@/lib/session";
import { getStudent360, isAlumni } from "@/lib/student360";
import { signOut } from "../auth-actions";
import { cookies, headers } from "next/headers";
import { getServiceRepo } from "@/lib/server";
import { checkDevice } from "@/lib/student-rules";

/** True when this browser isn't one of the student's approved devices (the check also records it and holds the profile). */
async function deviceHeld(studentId: string) {
  const jar = await cookies();
  const id = jar.get("mvl_dev")?.value;
  if (!id || jar.get("mvl_dev_new")) return false; // first request from this browser: the id is set on this response and checked from the next one
  const repo = getServiceRepo();
  const p = await repo.profile(studentId);
  if (!p) return false;
  return (await checkDevice(repo, p.student, id, (await headers()).get("user-agent") ?? "")) === "held";
}

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const s = await requireStudent();
  // Trusted devices: a device the super admin hasn't approved sees only the hold notice.
  const held = await deviceHeld(s.studentId).catch(() => false);
  if (held)
    return (
      <main className="flex min-h-screen items-center justify-center p-6">
        <div role="alert" className="max-w-md rounded-[10px] border border-amber-300 bg-amber-50 p-6 text-sm text-amber-900">
          <h1 className="mb-2 text-lg font-semibold">Profile on hold — new device</h1>
          <p>Your MasterVLSI profile was opened on a device that isn&apos;t approved yet, so it has been put on hold. Please contact the admin office: a super admin must approve this device before you can continue.</p>
          <form action={signOut} className="mt-4"><button className="btn-primary">Sign out</button></form>
        </div>
      </main>
    );
  // Reminders must never take the portal down.
  const d = await getStudent360(s.studentId).catch(() => null);
  return (
    <>
      <Sidebar role={s.role} name={s.name} demo={s.demo} signOut={signOut} alumni={d ? isAlumni(d.p.student) : false} />
      <Topbar name={s.name} staff={false} />
      <FormGuard />
      <main className="min-h-screen p-4 sm:p-6 lg:ml-[170px] lg:px-6 lg:py-5">
        {d && <HideOn path="/portal"><ActionStrip items={d.actions} /></HideOn>}
        {children}
      </main>
    </>
  );
}
