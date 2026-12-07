import Image from "next/image";
import Link from "@/components/link";
import { confirmResetAction } from "./actions";

export const metadata = { title: "Reset your password" };
export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/** Landing page of the reset email. Nothing is used up until "Continue" is pressed. */
export default async function ConfirmPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const tokenHash = one(sp.token_hash), code = one(sp.code), type = one(sp.type) || "recovery";
  const failed = one(sp.error_code) || one(sp.error) || (!tokenHash && !code);
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-navy to-[#1c3d66] p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image src="/logo-official.png" alt="MasterVLSI — Leader In Semiconductor Industry" width={280} height={67} unoptimized priority className="h-16 w-auto" />
          <h1 className="mt-3 text-sm font-semibold tracking-wide text-navy uppercase">Reset your password</h1>
        </div>
        {failed ? (
          <div className="space-y-4 text-center text-sm">
            <p className="rounded-md bg-amber-50 p-3 text-amber-900">This reset link has expired or was already used. Each link works once, for 1 hour.</p>
            <Link href="/login/forgot" className="btn-primary inline-block w-full">Send a new link</Link>
          </div>
        ) : (
          <form action={confirmResetAction} className="space-y-4">
            <input type="hidden" name="token_hash" value={tokenHash} />
            <input type="hidden" name="code" value={code} />
            <input type="hidden" name="type" value={type} />
            <p className="text-sm text-muted">Press continue to choose a new password for your MasterVLSI ERP account.</p>
            <button className="btn-primary w-full">Continue</button>
          </form>
        )}
      </div>
    </main>
  );
}
