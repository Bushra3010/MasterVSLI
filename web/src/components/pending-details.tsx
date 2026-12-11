"use client";

import { BadgeCheck, BriefcaseBusiness, Building2, ClipboardList, FileText, GraduationCap, Image as ImageIcon, Share2, UserRound, Users, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Link from "@/components/link";
import { useRecordTabs } from "@/components/record-tabs";

import type { PendingItem } from "@/lib/pending";
export type { PendingItem };

/** Display name and icon for each completion section. */
const SECTIONS: Record<string, { title: string; icon: typeof UserRound }> = {
  Personal: { title: "Personal Information", icon: UserRound },
  Family: { title: "Family & Emergency Contact", icon: Users },
  Education: { title: "Education Details", icon: GraduationCap },
  Professional: { title: "Professional Details", icon: BriefcaseBusiness },
  College: { title: "College Details", icon: Building2 },
  Corporate: { title: "Corporate Details", icon: Building2 },
  "Social media": { title: "Social Media", icon: Share2 },
  Resume: { title: "Resume", icon: FileText },
  Photo: { title: "Profile Photo", icon: ImageIcon },
  Admission: { title: "Admission Details", icon: ClipboardList },
  Training: { title: "Training Details", icon: GraduationCap },
  "Attendance setup": { title: "Attendance Setup", icon: Users },
  Finance: { title: "Finance Details", icon: FileText },
};

/**
 * "Pending Details (N)": every missing profile detail in one list, grouped by section, with a link to fill each and
 * "Complete Now" to fill them all on one page.
 */
export function PendingDetails({ name, items, pct, completeHref }: { name: string; items: PendingItem[]; pct: number; completeHref: string }) {
  const [open, setOpen] = useState(false);
  const tabs = useRecordTabs();
  // On the staff record the tabs are switched in place (the page keeps its tab across a same-page link).
  const go = (href: string) => (e: React.MouseEvent) => {
    setOpen(false);
    const tab = new URL(href, location.href).searchParams.get("tab");
    if (!tabs || !tab) return;
    e.preventDefault();
    tabs.setActive(tab);
    history.replaceState(null, "", href);
    const anchor = href.split("#")[1];
    requestAnimationFrame(() => (anchor ? document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth" }) : window.scrollTo({ top: 0, behavior: "smooth" })));
  };
  // Opens toward the side with room: rightwards from a button near the left edge, leftwards otherwise.
  const [toRight, setToRight] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  if (!items.length)
    return <span className="inline-flex items-center gap-1.5 rounded-[7px] border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[12px] font-semibold text-emerald-800"><BadgeCheck size={15} /> All details complete</span>;

  const groups = [...new Set(items.map((i) => i.section))].map((section) => ({ section, rows: items.filter((i) => i.section === section) }));
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={(e) => { setToRight(e.currentTarget.getBoundingClientRect().left < window.innerWidth / 2); setOpen((o) => !o); }}
        aria-expanded={open}
        className="relative inline-flex items-center gap-2 rounded-[7px] border-2 border-[#e8a27a] bg-[#fff7f2] px-3 py-1.5 text-[13px] font-bold text-[#b4501c] shadow-sm hover:bg-[#ffefe4]"
      >
        <ClipboardList size={16} /> Pending Details ({items.length})
        <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-red-600" aria-hidden />
      </button>
      {open && (
        <div role="dialog" aria-label={`Pending details – ${name}`} className={`absolute ${toRight ? "left-0" : "right-0"} z-40 mt-2 w-[min(34rem,92vw)] overflow-hidden rounded-[10px] border border-[#dce4ed] bg-white shadow-xl`}>
          <div className="flex items-center justify-between gap-2 bg-navy px-4 py-2.5 text-white">
            <span className="flex items-center gap-2 text-[15px] font-bold"><ClipboardList size={17} /> Pending Details – {name} ({items.length})</span>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded p-1 hover:bg-white/10"><X size={16} /></button>
          </div>
          <p className="px-4 pt-3 text-[12px] text-[#475569]">The following mandatory details are incomplete. Complete them to reach 100% profile completion.</p>
          <ul className="divide-y divide-[#eef2f6] px-2 py-1">
            {groups.map(({ section, rows }) => {
              const meta = SECTIONS[section] ?? { title: section, icon: ClipboardList };
              const Icon = meta.icon;
              return (
                <li key={section} className="flex items-start gap-3 px-2 py-2 text-[13px]">
                  <Icon size={17} className="mt-0.5 shrink-0 text-navy" />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[#23354b]">{meta.title} – {rows.length} field{rows.length === 1 ? "" : "s"}</div>
                    <div className="text-[11px] text-muted">{rows.map((r) => r.label).join(" · ")}</div>
                  </div>
                  <span className="shrink-0 rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">Not Filled</span>
                  <Link href={rows[0].href} onClick={go(rows[0].href)} className="shrink-0 whitespace-nowrap text-[12px] font-semibold text-blue-700 hover:underline">Go to Fill →</Link>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between gap-3 border-t border-[#eef2f6] bg-slate-50 px-4 py-3">
            <span className="flex items-center gap-2 text-[12px] text-[#475569]">
              Profile completion: <b className="tabular-nums">{pct}%</b>
              <span className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full bg-[#c65d25]" style={{ width: `${pct}%` }} /></span>
            </span>
            <Link href={completeHref} onClick={go(completeHref)} className="rounded-[7px] border border-emerald-500 bg-emerald-50 px-3 py-1.5 text-[13px] font-semibold text-emerald-800 hover:bg-emerald-100">Complete Now</Link>
          </div>
        </div>
      )}
    </div>
  );
}
