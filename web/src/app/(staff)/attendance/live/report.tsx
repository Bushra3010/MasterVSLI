"use client";
import Link from "@/components/link";
import { useState } from "react";
import { Download, Printer, RefreshCw } from "lucide-react";
import {
  sources,
  duration,
  csvCell,
  dailyAttendance,
  type Entry,
  type Source,
} from "@/lib/attendance-report";
import { addDays } from "@/lib/format";
import "./report.css";

type Member = { id: string; name: string; enrollment: string; batch: string };
type Props = {
  tv: {
    items: { name: string; system: string; state: string; last: string }[];
    incoming: string;
    latest?: string;
    active: boolean;
  };
  date: string;
  today: string;
  rows: Entry[];
  roster: Member[];
  hasRoster: boolean;
  latest?: string;
  sync: string;
  checked: string;
  messages: Record<Source, string>;
};
const labels = [
  "Date",
  "Student name",
  "Enrolment",
  "Source",
  "Punch in (IST)",
  "Punch out (IST)",
  "Duration",
  "Status",
  "Evidence",
  "Zoom sessions (IST)",
];
function clock(s: string, date: string) {
  if (!s) return "—";
  const ist = new Date(Date.parse(s) + 19800000).toISOString();
  return (
    (ist.slice(0, 10) === date ? "" : ist.slice(0, 10) + " ") +
    ist.slice(11, 19)
  );
}
const url = (d: string) => "/attendance/live?date=" + d;
const unique = (rows: Entry[]) => new Set(rows.map((x) => x.key)).size;

export function Report({
  date,
  today,
  rows,
  roster,
  hasRoster,
  latest,
  sync,
  checked,
  messages,
  tv,
}: Props) {
  const [source, setSource] = useState(tv.active ? "TeamViewer" : "All");
  const daily = (d: string) =>
    url(d) + (source === "TeamViewer" ? "&source=TeamViewer" : "");
  const [status, setStatus] = useState("All");
  const [query, setQuery] = useState("");
  const [batch, setBatch] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const members = roster.filter((m) => m.id === batch);
  const expected = new Set(members.map((m) => m.enrollment));
  const lab = source === "TeamViewer" || source === "Biometric";
  const dayRows = rows.filter((r) => !batch || expected.has(r.enrollment));
  const observed = dayRows.filter(
    (r) => r.source === source && r.status === "Present",
  );
  const compare =
    lab && batch && confirmed && observed.length > 0 && date < today;
  if (compare) {
    const seen = new Set(observed.map((r) => r.enrollment));
    for (const m of members)
      if (!seen.has(m.enrollment))
        dayRows.push({
          key: "batch-" + m.enrollment,
          name: m.name,
          enrollment: m.enrollment,
          source,
          status: "Absent",
          origin: "Expected batch",
          start: "",
          end: "",
          seconds: null,
        });
  }
  const detail = dailyAttendance(
    dayRows
      .filter(
        (r) =>
          (source === "All" || source === r.source) &&
          (status === "All" || status === r.status) &&
          (r.name + " " + r.enrollment)
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
      )
      .sort(
        (a, b) =>
          b.status.localeCompare(a.status) ||
          a.start.localeCompare(b.start) ||
          a.name.localeCompare(b.name),
      ),
  );
  const fields = (r: (typeof detail)[number]) => [
    date,
    r.name,
    r.enrollment || "—",
    r.source,
    clock(r.start, date),
    clock(r.end, date),
    duration(r.seconds),
    r.status,
    r.origin,
    r.status === "Present" && r.sessions.length > 1
      ? r.sessions
          .map(
            (s, i) =>
              `#${i + 1}  ${clock(s.start, date)} – ${clock(s.end, date)} · ${duration(s.seconds)}`,
          )
          .join("\n")
      : "—",
  ];
  const batchName = members[0]?.batch || "";
  const scope = batch ? batchName + " · " + source : source;
  const warning =
    "Zoom absence is an estimate against current approved registrations created by class start. A missing join is not proof of absence.";
  function download() {
    const csv = [
      labels.concat("Roster / filter", "Attendance basis"),
      ...detail.map((r) =>
        fields(r).concat(
          scope,
          r.status === "Absent"
            ? r.source === "Zoom"
              ? warning
              : "No entry in confirmed batch"
            : "Recorded attendance",
        ),
      ),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
    );
    link.download = "MasterVLSI-attendance-" + date + "-" + source + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <div className="live-att text-sm text-slate-700">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#18334d] p-5 text-white print:bg-white print:text-black">
        <div>
          <p className="text-xs font-bold tracking-widest text-orange-300 print:text-black">
            MASTER VLSI · ERP 360°
          </p>
          <h1 className="my-1 text-xl font-bold">
            Live attendance report · {date}
          </h1>
          <p className="text-xs">
            Checked {checked} IST · Last Zoom import {sync} IST
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <a className="btn-ghost bg-white text-navy" href={daily(date)}>
            <RefreshCw size={14} /> Refresh
          </a>
          <button className="btn-ghost bg-white text-navy" onClick={download}>
            <Download size={14} /> Download CSV
          </button>
          <button className="btn-primary" onClick={() => window.print()}>
            <Printer size={14} /> Print / PDF
          </button>
        </div>
      </div>
      <form
        data-free=""
        action="/attendance/live"
        className="no-print my-4 flex flex-wrap items-center gap-2"
      >
        <a className="btn-ghost" href={daily(addDays(date, -1))}>
          ← Previous
        </a>
        <input
          type="date"
          aria-label="Report date"
          required
          name="date"
          max={today}
          defaultValue={date}
          className="input !w-auto"
        />
        {source === "TeamViewer" && (
          <input type="hidden" name="source" value="TeamViewer" />
        )}
        <button className="btn-primary">Apply date</button>
        {date < today && (
          <a className="btn-ghost" href={daily(addDays(date, 1))}>
            Next →
          </a>
        )}
        <a className="btn-ghost" href={daily(today)}>
          Today
        </a>
        {latest && (
          <a className="btn-ghost" href={url(latest)}>
            Latest Zoom class · {latest}
          </a>
        )}
        {tv.latest && (
          <a className="btn-ghost" href={url(tv.latest) + "&source=TeamViewer"}>
            Latest TeamViewer record · {tv.latest}
          </a>
        )}
        <a className="ml-auto text-xs underline" href="/integrations">
          Integration Dashboard
        </a>
      </form>
      <div className="my-3 grid gap-3 md:grid-cols-3 print:grid-cols-3">
        {sources.map((s) => {
          const subset = dayRows.filter((r) => r.source === s);
          const present = subset.filter((r) => r.status === "Present");
          const canCount = s === "Zoom" ? hasRoster : compare && s === source;
          return (
            <section
              className="rounded-xl border border-line bg-white p-4"
              key={s}
            >
              <h2 className="font-bold text-navy">{s}</h2>
              <div className="my-2 flex flex-wrap gap-x-6">
                {[
                  ["Present", unique(present)],
                  [
                    "Absent*",
                    canCount
                      ? unique(subset.filter((r) => r.status === "Absent"))
                      : "—",
                  ],
                  ["In", present.filter((r) => r.start).length],
                  ["Out", present.filter((r) => r.end).length],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div className="text-xs text-slate-500">{k}</div>
                    <strong className="text-xl text-navy">{v}</strong>
                  </div>
                ))}
              </div>
              <p className="text-xs">{messages[s]}</p>
              {s === "TeamViewer" && (
                <button
                  className="no-print mt-2 text-xs font-semibold underline"
                  onClick={() => {
                    setSource(source === "TeamViewer" ? "All" : "TeamViewer");
                    setBatch("");
                    setConfirmed(false);
                    setQuery("");
                    setStatus("All");
                  }}
                >
                  {source === "TeamViewer"
                    ? "Show all sources"
                    : "View devices & sessions"}
                </button>
              )}
            </section>
          );
        })}
      </div>
      {source === "TeamViewer" && (
        <section className="mb-3 rounded-xl border border-line bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-navy">
              TeamViewer · Device activity
            </h2>
            <Link className="no-print underline" href="/lab">
              Lab PCs &amp; student IDs
            </Link>
          </div>
          <p className="my-2 text-xs">
            {tv.incoming} Online status is current. Saved student sessions for{" "}
            {date} appear below.
          </p>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Computer</th>
                  <th>ERP lab</th>
                  <th>Current state</th>
                  <th>Last PC report (IST)</th>
                </tr>
              </thead>
              <tbody>
                {tv.items.map((r, i) => (
                  <tr key={i}>
                    <td>{r.name}</td>
                    <td>{r.system}</td>
                    <td>{r.state}</td>
                    <td>{r.last}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="no-print mt-2 text-xs">
            If no logs are arriving, run the{" "}
            <Link className="underline" href="/settings">
              lab PC setup
            </Link>{" "}
            on each Windows computer and link each student’s TeamViewer ID.
          </p>
        </section>
      )}
      <p className="mb-3 text-xs leading-5">
        Each person appears once per source: first login, last logout and total connected time.
        Gaps are excluded and overlapping sessions count once. Incomplete totals
        show a dash. Each login and logout is listed in the last column. *{" "}
        {warning} A dash means absence cannot be confirmed. In and out count
        populated time fields. Biometric rows show first and last punches per
        day and device. Each TeamViewer connection is listed in the last column. Device
        status is current. {batch && "Summary limited to " + batchName + "."}
      </p>
      <section className="rounded-xl border border-line bg-white p-4">
        <div className="no-print mb-3 flex flex-wrap items-center gap-2">
          <select
            className="input !w-auto"
            aria-label="Source"
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              setBatch("");
              setConfirmed(false);
            }}
          >
            <option value="All">All sources</option>
            {sources.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            className="input !w-auto"
            aria-label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="All">All statuses</option>
            <option>Present</option>
            <option>Absent</option>
          </select>
          <input
            className="input !w-auto"
            type="search"
            placeholder="Student or enrolment"
            aria-label="Search student"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {lab && (
            <select
              aria-label="Expected batch"
              className="input !w-auto"
              value={batch}
              onChange={(e) => {
                setBatch(e.target.value);
                setConfirmed(false);
              }}
            >
              <option value="">All students</option>
              {[...new Map(roster.map((m) => [m.id, m.batch]))]
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([id, b]) => (
                  <option key={id} value={id}>
                    {b}
                  </option>
                ))}
            </select>
          )}
          {batch && date < today && observed.length > 0 && (
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />{" "}
              I confirm these {members.length} active batch members were
              expected and logs are complete
            </label>
          )}
        </div>
        {lab && (
          <p className="mb-3 text-xs">
            {compare
              ? "Absent means no record in the confirmed batch."
              : "To compare absences, choose an expected batch on a past date with recorded attendance and confirm the roster and logs."}
          </p>
        )}
        <h2 className="mb-3 font-semibold">
          {scope} · {status === "All" ? "All statuses" : status} ·{" "}
          {detail.length} rows{query && " · " + query}
        </h2>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="table whitespace-nowrap print:whitespace-normal">
            <thead>
              <tr>
                {labels.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {detail.map((r, i) => (
                <tr key={i}>
                  {fields(r).map((v, j) => (
                    <td
                      key={j}
                      className={
                        j === 7
                          ? v === "Present"
                            ? "font-bold text-emerald-800"
                            : "font-bold text-red-800"
                          : ""
                      }
                    >
                      {j === 9 ? (
                        <span className="whitespace-pre-line">{v}</span>
                      ) : (
                        v
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!detail.length && (
          <p className="py-8 text-center">
            No attendance records for this date and selection.
          </p>
        )}
      </section>
    </div>
  );
}
