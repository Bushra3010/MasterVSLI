"use client";

import type { ReactNode } from "react";

/**
 * Wraps a grid that sits inside a form (e.g. bulk-allocate checkboxes) so pressing Enter in the grid's
 * search / filter boxes (inputs without a name) does not submit the surrounding form.
 */
export function NoEnterSubmit({ children }: { children: ReactNode }) {
  return (
    <div
      onKeyDown={(e) => {
        const t = e.target as HTMLElement;
        if (e.key === "Enter" && t instanceof HTMLInputElement && !t.name) e.preventDefault();
      }}
    >
      {children}
    </div>
  );
}
