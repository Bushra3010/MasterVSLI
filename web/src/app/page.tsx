import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

export default async function Home() {
  const s = await getSession();
  redirect(!s ? "/login" : s.role === "super_admin" ? "/workspace" : s.role === "student" ? "/portal" : s.role === "college" ? "/college" : "/dashboard");
}
