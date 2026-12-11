"use client";

import { Info } from "lucide-react";
import { useState } from "react";

/** Student picker with the student's program shown read-only beside it (taken from the course on their profile). */
export function StudentProgram({ students, value, showProgram = true }: { students: { id: string; label: string; program: string; start?: string; end?: string }[]; value: string; showProgram?: boolean }) {
  const [subject, setSubject] = useState(value);
  const st = students.find((s) => `student:${s.id}` === subject);
  const program = st?.program ?? "";
  return (
    <>
      <div>
        <label className="label" htmlFor="subject">Student<span className="text-red-600"> *</span></label>
        <select id="subject" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} required className="input">
          <option value="">Select…</option>
          {students.map((s) => <option key={s.id} value={`student:${s.id}`}>{s.label}</option>)}
        </select>
      </div>
      {showProgram && <div>
        <div className="flex items-baseline justify-between gap-2">
          <label className="label" htmlFor="program_name">Program Name</label>
          <span className="inline-flex items-center gap-1 text-[11px] text-navy"><Info size={12} /> (Auto from Student Details)</span>
        </div>
        <input id="program_name" value={subject ? program || "No course on this student's profile" : ""} placeholder="Select a student first" readOnly tabIndex={-1} className="input cursor-not-allowed bg-slate-50 text-muted" />
      </div>}
      {/* Training dates from the student's details (admission date → admission date + course length); can be changed. */}
      <div key={subject} className="grid grid-cols-2 gap-3">
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label className="label" htmlFor="d_start">Start date<span className="text-red-600"> *</span></label>
            {st?.start && <span className="text-[11px] text-navy">(Admission date)</span>}
          </div>
          <input id="d_start" name="d_start" type="date" defaultValue={st?.start ?? ""} min="1990-01-01" max="2100-12-31" required className="input" />
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label className="label" htmlFor="d_end">End date<span className="text-red-600"> *</span></label>
            {st?.end && <span className="text-[11px] text-navy">(Course length)</span>}
          </div>
          <input id="d_end" name="d_end" type="date" defaultValue={st?.end ?? ""} min="1990-01-01" max="2100-12-31" required className="input" />
        </div>
      </div>
    </>
  );
}
