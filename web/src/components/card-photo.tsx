"use client";

import { useEffect, useRef, useState } from "react";

/** Photo on the student ID / visiting card. If the file can't be loaded the card says so (it is not valid without one). */
export function CardPhoto({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // The image may fail before the page becomes interactive, when onError is not attached yet.
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, []);
  if (!src || failed)
    return <div className="grid h-24 w-20 shrink-0 place-items-center rounded-lg border border-dashed border-red-300 bg-red-50 p-1 text-center text-[10px] text-red-700">{src ? "Photo unavailable — not valid" : "No photo — not valid"}</div>;
  // eslint-disable-next-line @next/next/no-img-element -- served by the permission-checked documents route
  return <img ref={img} src={src} alt={`Photo of ${name}`} onError={() => setFailed(true)} className="h-24 w-20 shrink-0 rounded-lg border border-line object-cover" />;
}
