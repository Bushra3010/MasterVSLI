"use client";

import clsx from "clsx";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export type FormTab = { id: string; label: ReactNode; content: ReactNode };

/**
 * Section tabs inside one record form, as in ERP 360's student module (Personal Information · Education · Professional …).
 * Every section stays in the form (inactive ones are only hidden), so one "Save All" saves them together.
 * If the browser blocks submit on a required field in a hidden section, that section is opened.
 */
export function FormTabs({ tabs, initial }: { tabs: FormTab[]; initial?: string }) {
  const list = tabs.filter(Boolean);
  const [active, setActive] = useState(initial && list.some((t) => t.id === initial) ? initial : list[0]?.id);
  const root = useRef<HTMLDivElement>(null);
  const uid = useId();

  useEffect(() => {
    const el = root.current;
    const form = el?.closest("form");
    const fromHash = () => {
      const h = decodeURIComponent(location.hash.slice(1));
      if (!h) return;
      const t = list.find((x) => x.id === h) ?? list.find((x) => el?.querySelector(`[data-tab="${x.id}"] #${CSS.escape(h)}`));
      if (t) setActive(t.id);
    };
    const onInvalid = (e: Event) => {
      const panel = (e.target as HTMLElement).closest<HTMLElement>("[data-tab]");
      if (panel && el?.contains(panel) && panel.hidden) setActive(panel.dataset.tab!);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    form?.addEventListener("invalid", onInvalid, true);
    return () => {
      window.removeEventListener("hashchange", fromHash);
      form?.removeEventListener("invalid", onInvalid, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={root}>
      <div role="tablist" className="mb-3 flex flex-wrap gap-1 rounded-[9px] bg-[#182a40] p-1.5">
        {list.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${uid}-${t.id}-tab`}
            aria-selected={active === t.id}
            aria-controls={`${uid}-${t.id}`}
            onClick={() => setActive(t.id)}
            className={clsx("rounded-[6px] px-2.5 py-1 text-[12px] whitespace-nowrap", active === t.id ? "bg-[#e1ebf5] font-medium text-[#20354b]" : "text-white hover:bg-white/10")}
          >
            {t.label}
          </button>
        ))}
      </div>
      {list.map((t) => (
        <div key={t.id} id={`${uid}-${t.id}`} data-tab={t.id} role="tabpanel" aria-labelledby={`${uid}-${t.id}-tab`} hidden={active !== t.id}>
          {t.content}
        </div>
      ))}
    </div>
  );
}
