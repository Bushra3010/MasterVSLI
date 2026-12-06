"use client";

import { useRef, useState } from "react";

const HEAD = "Name,Company,Designation,Department,Official email,Personal email,Mobile,LinkedIn,Location";

/**
 * Bulk HR registration: "Choose CSV file" loads the file into the box below, so the HR details can be checked
 * (and corrected) before "Validate and import". Pasting rows straight into the box works too.
 */
export function HrCsvPicker() {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { setNote("The CSV file must be under 2 MB."); return; }
    const t = (await f.text()).replace(/^﻿/, "");
    setText(t);
    const rows = t.split(/\r?\n/).filter((l) => l.trim()).length;
    setNote(`${f.name}: ${Math.max(0, rows - 1)} HR row(s) loaded below. Check them, then press Validate and import.`);
    if (file.current) file.current.value = "";
  };
  const rows = text.split(/\r?\n/).filter((l) => l.trim()).length;
  return (
    <>
      <label className="label" htmlFor="hr-csv">HR details (CSV) <span className="text-red-600">*</span></label>
      <textarea id="hr-csv" name="csv" rows={10} required value={text} onChange={(e) => setText(e.target.value)}
        placeholder={`${HEAD}\nPriya Sharma,Qualcomm,Talent Acquisition,HR,priya@qualcomm.com,priya.s@gmail.com,+91 9876543210,linkedin.com/in/priya-sharma,Bengaluru`}
        className="input font-mono text-[12px]" />
      {note && <p role="status" className="mt-1 text-[12px] text-emerald-700">{note}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">
        <button className="btn-primary" disabled={!text.trim()}>Validate and import{rows > 1 ? ` (${rows - 1})` : ""}</button>
        <button type="button" onClick={() => file.current?.click()} className="btn-ghost">Choose CSV file</button>
        <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(HEAD + "\n")}`} download="hr-import-template.csv" className="text-[12px] font-medium text-navy underline">Download blank template</a>
      </div>
    </>
  );
}
