import Image from "next/image";
import Link from "@/components/link";
import { isSupabaseConfigured, supabaseServer } from "@/lib/supabase/clients";
import { ResetForm } from "./reset-form";
import { TabSignIn } from "@/components/tab-session";

export const metadata = { title: "Set a new password" };
export const dynamic = "force-dynamic";

export default async function ResetPage() {
  const user = isSupabaseConfigured() ? (await (await supabaseServer()).auth.getUser()).data.user : null;
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-navy to-[#1c3d66] p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image src="/logo-official.png" alt="MasterVLSI — Leader In Semiconductor Industry" width={280} height={67} unoptimized priority className="h-16 w-auto" />
          <h1 className="mt-3 text-sm font-semibold tracking-wide text-navy uppercase">Set a new password</h1>
          {user?.email && <p className="mt-1 text-xs text-muted">{user.email}</p>}
        </div>
        <TabSignIn />
        {user ? <ResetForm /> : (
          <div className="space-y-4 text-center text-sm">
            <p className="text-muted">This reset link has expired or was already used.</p>
            <Link href="/login/forgot" className="font-medium text-navy hover:text-brand">Ask for a new link</Link>
          </div>
        )}
      </div>
    </main>
  );
}
