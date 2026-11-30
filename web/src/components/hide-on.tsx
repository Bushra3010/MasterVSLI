"use client";

import { usePathname } from "next/navigation";

/** Renders children everywhere except the given path (or, with `prefix`, any path under it). */
export function HideOn({ path, prefix, children }: { path?: string; prefix?: string; children: React.ReactNode }) {
  const p = usePathname();
  return p === path || (prefix && (p === prefix || p.startsWith(`${prefix}/`))) ? null : <>{children}</>;
}
