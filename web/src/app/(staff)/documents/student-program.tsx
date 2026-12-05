"use client";

import { Info } from "lucide-react";
import { useState } from "react";

/** Student picker with the student's program shown read-only beside it (taken from the course on their profile). */
export function StudentProgram({ students, value }: { students: { id: string; label: string; program: string }[]; value: string }) {
  const [subject, setSubject] = useState(value);
  const program = students.find((s) => `student:${s.id}` === subject)?.program ?? "";
  return (
    <>
      <div>
        <label className="label" htmlFor="subject">Student<span className="text-red-600"> *</span></label>
        <select id="subject" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} required className="input">
          <option value="">Select…</option>
          {students.map((s) => <option key={s.id} value={`student:${s.id}`}>{s.label}</option>)}
        </select>
      </div>
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label className="label" htmlFor="program_name">Program Name</label>
          <span className="inline-flex items-center gap-1 text-[11px] text-navy"><Info size={12} /> (Auto from Student Details)</span>
        </div>
        <input id="program_name" value={subject ? program || "No course on this student's profile" : ""} placeholder="Select a student first" readOnly tabIndex={-1} className="input cursor-not-allowed bg-slate-50 text-muted" />
      </div>
    </>
  );
}
