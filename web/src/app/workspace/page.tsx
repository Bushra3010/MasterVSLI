import { redirect } from "next/navigation";
import { workspace } from "./store";
import { Sidebar } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { requireStaff } from "@/lib/session";
import { signOut } from "../auth-actions";
import Frame from "./frame";
export default async function Workspace() {
  const state = await workspace();
  if (!state) redirect("/");
  const content = (
    <Frame role={state.role} data={state.view} revision={state.revision} />
  );
  if (state.role !== "Super Admin") return content;
  const session = await requireStaff();
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <Sidebar
        role={session.role}
        name={session.name}
        demo={session.demo}
        signOut={signOut}
      />
      <Topbar name={session.name} staff />
      <main className="min-h-0 flex-1 lg:ml-[var(--side-w,170px)]">{content}</main>
    </div>
  );
}
