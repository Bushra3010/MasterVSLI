"use client";

import "./globals.css";
import { PageError } from "@/components/page-error";

export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="min-h-full bg-slate-50 p-4 font-sans">
        <title>MasterVLSI ERP</title>
        <PageError {...props} />
      </body>
    </html>
  );
}
