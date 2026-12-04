import Image from "next/image";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Forgot password" };

export default async function ForgotPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const sp = await searchParams;
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-navy to-[#1c3d66] p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image src="/logo-official.png" alt="MasterVLSI — Leader In Semiconductor Industry" width={280} height={67} unoptimized priority className="h-16 w-auto" />
          <h1 className="mt-3 text-sm font-semibold tracking-wide text-navy uppercase">Forgot password</h1>
        </div>
        <ForgotForm expired={sp.e === "expired"} />
      </div>
    </main>
  );
}
