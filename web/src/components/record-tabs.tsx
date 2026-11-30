"use client";

import clsx from "clsx";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * The record tabs of an ERP 360 record page (Overview · Personal Information · Education · …).
 * Every tab's content is on the page; the strip only shows one at a time, like the reference ERP,
 * and keeps `?tab=` in the address so a tab can be linked to and survives a reload.
 */
/** `hidden` tabs are opened by a button (e.g. "Edit") rather than listed in the strip. */
type Tab = { id: string; label: ReactNode; hidden?: boolean };
type Ctx = { active: string; setActive: (id: string) => void; tabs: Tab[] };
const RecordTabsContext = createContext<Ctx | null>(null);

export const useRecordTabs = () => useContext(RecordTabsContext);

export function RecordTabs({ tabs, initial, children }: { tabs: Tab[]; initial?: string; children: ReactNode }) {
  const first = tabs[0]?.id ?? "";
  const [active, setState] = useState(initial && tabs.some((t) => t.id === initial) ? initial : first);
  const setActive = useCallback(
    (id: string) => {
      setState(id);
      try {
        const u = new URL(location.href);
        if (id === first) u.searchParams.delete("tab");
        else u.searchParams.set("tab", id);
        u.hash = "";
        history.replaceState(history.state, "", u);
      } catch {
        /* address bar is a convenience only */
      }
    },
    [first],
  );
  // A link to #anchor inside a hidden tab opens that tab.
  useEffect(() => {
    const fromHash = () => {
      const h = decodeURIComponent(location.hash.slice(1));
      const el = h ? document.getElementById(h) : null;
      const panel = el?.closest<HTMLElement>("[data-record-tab]");
      if (panel?.dataset.recordTab) setState(panel.dataset.recordTab);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  return <RecordTabsContext.Provider value={{ active, setActive, tabs }}>{children}</RecordTabsContext.Provider>;
}

/** The strip of tab buttons; pass it to PageHeader's `tabs`. */
export function RecordTabStrip({ label }: { label: string }) {
  const ctx = useRecordTabs();
  if (!ctx) return null;
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-1">
      {ctx.tabs.filter((t) => !t.hidden).map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={ctx.active === t.id}
          onClick={() => ctx.setActive(t.id)}
          className={clsx("rounded-[6px] px-2.5 py-1 text-[12px] whitespace-nowrap", ctx.active === t.id ? "bg-[#e1ebf5] font-medium text-[#20354b]" : "text-white hover:bg-white/10")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Content shown on one or more tabs. Hidden (but still on the page) on the others. */
export function TabPanel({ id, also = [], title, children, className }: { id: string; also?: string[]; title?: ReactNode; children: ReactNode; className?: string }) {
  const ctx = useRecordTabs();
  const show = !ctx || ctx.active === id || also.includes(ctx.active);
  return (
    <div data-record-tab={id} hidden={!show} className={className}>
      {title && <h2 className="mb-2 text-[16px] font-bold text-[#23354b]">{title}</h2>}
      {children}
    </div>
  );
}

/** "Open / edit": jumps to another tab. */
export function TabLink({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  const ctx = useRecordTabs();
  return (
    <button type="button" onClick={() => { ctx?.setActive(to); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={className ?? "rounded-[6px] border border-[#cdd8e4] bg-white px-2.5 py-1 text-[12px] text-[#23354b] hover:bg-[#eef5fc]"}>
      {children}
    </button>
  );
}

/**
 * One form whose fields are spread over several record tabs (wrap each part in <TabPanel>).
 * Hidden tabs still submit; if the browser blocks the save on a required field in a hidden tab, that tab opens.
 * Forms can't be nested: put tabs that have their own forms outside this one.
 */
export function RecordForm({ action, children, className }: { action: (form: FormData) => void | Promise<void>; children: ReactNode; className?: string }) {
  const ctx = useRecordTabs();
  return (
    <form
      action={action}
      className={className}
      onInvalidCapture={(e) => {
        const panel = (e.target as HTMLElement).closest<HTMLElement>("[data-record-tab]");
        if (panel?.dataset.recordTab && panel.hidden) ctx?.setActive(panel.dataset.recordTab);
      }}
    >
      {children}
    </form>
  );
}
