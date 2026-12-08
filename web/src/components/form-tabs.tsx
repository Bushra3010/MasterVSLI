"use client";

import clsx from "clsx";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export type FormTab = { id: string; label: ReactNode; content: ReactNode };

/**
 * Section tabs inside one record form, as in ERP 360's student module (Personal Information · Education · Professional …).
 * Every section stays in the form (inactive ones are only hidden), so one "Save All" saves them together.
 * If the browser blocks submit on a required field in a hidden section, that section is opened.
 */
export function FormTabs({ tabs, initial, sequential = false }: { tabs: FormTab[]; initial?: string; sequential?: boolean }) {
  const list = tabs.filter(Boolean);
  const [active, setActive] = useState(initial && list.some((t) => t.id === initial) ? initial : list[0]?.id);
  const root = useRef<HTMLDivElement>(null);
  const uid = useId();
  const idx = Math.max(0, list.findIndex((t) => t.id === active));

  /** Sequential forms: a later step opens only when every required field of the steps before it is filled. */
  const goTo = (id: string) => {
    const to = list.findIndex((t) => t.id === id);
    if (!sequential || to <= idx) return setActive(id);
    for (const t of list.slice(0, to)) {
      const panel = root.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(t.id)}"]`);
      const bad = panel && [...panel.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea")]
        .find((f) => !f.disabled && f.type !== "hidden" && !f.checkValidity());
      if (bad) {
        setActive(t.id);
        requestAnimationFrame(() => bad.reportValidity());
        return;
      }
    }
    setActive(id);
    requestAnimationFrame(() => root.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  useEffect(() => {
    const el = root.current;
    const form = el?.closest("form");
    const fromHash = () => {
      const h = decodeURIComponent(location.hash.slice(1));
      if (!h) return;
      const t = list.find((x) => x.id === h) ?? list.find((x) => el?.querySelector(`[data-tab="${x.id}"] #${CSS.escape(h)}`));
      if (t) setActive(t.id);
    };
    // A required field left empty in a hidden section: forms that show their own "please fill" list
    // (the profile form) stay put; other forms open that section.
    // The browser reports every empty field at once: open the section of the first one, not the last.
    let handled = false;
    const onInvalid = (e: Event) => {
      if (form?.querySelector("[data-missing-notice]") || handled) return;
      handled = true;
      setTimeout(() => (handled = false), 0);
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

  // Lets content outside the form follow the open tab (see ShowOnFormTab).
  useEffect(() => {
    if (active) window.dispatchEvent(new CustomEvent("mvl:formtab", { detail: active }));
  }, [active]);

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
            onClick={() => goTo(t.id)}
            className={clsx("rounded-[6px] px-2.5 py-1 text-[12px] whitespace-nowrap", active === t.id ? "bg-[#e1ebf5] font-medium text-[#20354b]" : "text-white hover:bg-white/10")}
          >
            {t.label}
          </button>
        ))}
      </div>
      {list.map((t) => (
        <div key={t.id} id={`${uid}-${t.id}`} data-tab={t.id} role="tabpanel" aria-labelledby={`${uid}-${t.id}-tab`} hidden={active !== t.id}>
          {t.content}
          {sequential && list[list.indexOf(t) + 1] && (
            <div className="mt-3 flex justify-end">
              <button type="button" className="btn-primary" onClick={() => goTo(list[list.indexOf(t) + 1].id)}>Next: {list[list.indexOf(t) + 1].label} →</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** Shows its children only while the given form tab is open (the first tab when none has been picked yet). */
export function ShowOnFormTab({ tab, first = false, children }: { tab: string; first?: boolean; children: ReactNode }) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setActive((e as CustomEvent<string>).detail);
    window.addEventListener("mvl:formtab", on);
    return () => window.removeEventListener("mvl:formtab", on);
  }, []);
  return (active === null ? first : active === tab) ? <>{children}</> : null;
}
