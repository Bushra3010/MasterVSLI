"use client";

import { Download, Printer } from "lucide-react";
import { useState } from "react";

/** Opens the browser's print dialog. */
export function PrintButton({ label = "Print" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="btn-navy">
      <Printer size={15} /> {label}
    </button>
  );
}

/**
 * Saves the page's document (the element with data-pdf, or the main content) as a PDF file straight away,
 * looking exactly as on screen — no print dialog. The page is sized to the document (A4 letters, the landscape
 * certificate, the ID card), so nothing is cut or shrunk.
 */
export function DownloadPdfButton({ fileName, label = "Download PDF" }: { fileName: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async () => {
    // The sheet itself (first child of the data-pdf wrapper), so page margins and the grey background stay out.
    const box = document.querySelector<HTMLElement>("[data-pdf]");
    const sheet = box && [...box.children].find((c) => !c.classList.contains("no-print") && c.tagName !== "STYLE");
    const el = (sheet as HTMLElement | undefined) ?? box ?? document.querySelector<HTMLElement>("main");
    if (!el) return;
    setBusy(true); setErr("");
    try {
      const [{ toJpeg }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
      const w = el.offsetWidth, h = el.offsetHeight;
      const img = await toJpeg(el, { quality: 0.95, pixelRatio: 2, backgroundColor: "#ffffff", width: w, height: h, style: { margin: "0", boxShadow: "none" }, filter: (n) => !(n instanceof HTMLElement && n.classList.contains("no-print")) });
      if (w < 600) {
        // ID card, visiting card: a page the size of the card.
        const pdf = new jsPDF({ orientation: w > h ? "landscape" : "portrait", unit: "px", format: [w, h], hotfixes: ["px_scaling"] });
        pdf.addImage(img, "JPEG", 0, 0, w, h);
        pdf.save(`${fileName.replace(/[^\w.-]+/g, "-")}.pdf`);
        return;
      }
      // Letters on A4 portrait, the certificate on A4 landscape: as wide as the page, from the top; a long page is shrunk to fit.
      const land = w / h > 1.25;
      const pdf = new jsPDF({ orientation: land ? "landscape" : "portrait", unit: "mm", format: "a4" });
      const pw = land ? 297 : 210, ph = land ? 210 : 297;
      const k = Math.min(pw / w, ph / h);
      pdf.addImage(img, "JPEG", (pw - w * k) / 2, land ? (ph - h * k) / 2 : 0, w * k, h * k);
      pdf.save(`${fileName.replace(/[^\w.-]+/g, "-")}.pdf`);
    } catch {
      setErr("Couldn't make the PDF here — use Print and choose “Save as PDF”.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-col items-end">
      <button type="button" onClick={run} disabled={busy} className="btn-primary disabled:cursor-wait">
        <Download size={15} /> {busy ? "Preparing PDF…" : label}
      </button>
      {err && <span role="alert" className="mt-1 text-[11px] text-brand">{err}</span>}
    </span>
  );
}
