import { FormGuard } from "@/components/form-guard";
import { Sidebar } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { requireStaff } from "@/lib/session";
import { signOut } from "../auth-actions";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const s = await requireStaff();
  return (
    <>
      <Sidebar role={s.role} name={s.name} demo={s.demo} signOut={signOut} />
      <Topbar name={s.name} staff={true} />
      <FormGuard />
      <main className="min-h-screen p-4 sm:p-6 lg:ml-[var(--side-w,170px)] lg:px-6 lg:py-5">{children}</main>
    </>
  );
}
