import clsx from "clsx";
import Link from "@/components/link";
import type { ReactNode } from "react";

/**
 * The tenant's record tabs (Overview · Agreement · Rent & payments …), styled like the ERP 360 RecordTabStrip
 * but as links: each tab is its own `?tab=` URL, rendered on the server, so forms work without JavaScript.
 */
export function RecordLinkStrip({ label, items }: { label: string; items: { href: string; label: ReactNode; active?: boolean }[] }) {
  return (
    <nav aria-label={label} className="mb-3 overflow-hidden rounded-[9px] bg-[linear-gradient(110deg,#17283e,#28445e)] shadow-sm">
      <div role="tablist" aria-label={label} className="flex flex-wrap gap-1 bg-[#182a40] px-2 py-1.5">
        {items.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            role="tab"
            aria-selected={!!t.active}
            aria-current={t.active ? "page" : undefined}
            scroll={false}
            className={clsx("rounded-[6px] px-2.5 py-1 text-[12px] whitespace-nowrap", t.active ? "bg-[#e1ebf5] font-medium text-[#20354b]" : "text-white hover:bg-white/10")}
          >
            {t.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** "Open / edit" on an overview card: jumps to that section's tab. */
export function OpenEdit({ href }: { href: string }) {
  return (
    <Link href={href} scroll={false} className="rounded-[6px] border border-[#cdd8e4] bg-white px-2.5 py-1 text-[12px] text-[#23354b] hover:bg-[#eef5fc]">
      Open / edit
    </Link>
  );
}
