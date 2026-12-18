import { getSession, isSuperAdmin } from "@/lib/session";
import { AlertTriangle, Download, Fingerprint, MonitorPlay, Video } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, PageHeader, Progress, Stat } from "@/components/ui";
import { addDays, fmtDate, istTime, todayISO } from "@/lib/format";
import { IRREGULAR_THRESHOLD } from "@/lib/repo";
import { getRepo } from "@/lib/server";
import type { AttendanceSource } from "@/lib/types";
import { attendanceMeetingNames } from "@/lib/integrations/zoom";
import { integrationSettings } from "@/lib/integrations/settings";

export const metadata = { title: "Attendance" };

export default async function AttendancePage({ searchParams }: PageProps<"/attendance">) {
  const sp = await searchParams;
  const superAdmin = isSuperAdmin(await getSession());
  const to = typeof sp.to === "string" ? sp.to : todayISO();
  const from = typeof sp.from === "string" ? sp.from : addDays(to, -13);
  const repo = await getRepo();
  const [records, students, zs, zoomNames] = await Promise.all([repo.attendance(from, to), repo.students(), integrationSettings(), attendanceMeetingNames()]);
  // Connected either way: the 10-minute import (Zoom app keys) or real-time events (webhook secret).
  const zoomConnected = Boolean((zs.zoom_account_id && zs.zoom_client_id && zs.zoom_client_secret) || zs.zoom_webhook_secret);
  const zoomTopic = zs.zoom_meeting_topic;
  const name = new Map(students.map((s) => [s.id, s]));

  const days = [...new Set(records.map((r) => r.session_date))].sort().reverse();
  const daily = days.map((d) => {
    const rs = records.filter((r) => r.session_date === d);
    const by = (src: AttendanceSource) => new Set(rs.filter((r) => r.source === src).map((r) => r.student_id)).size;
    return { d, zoom: by("zoom"), teamviewer: by("teamviewer"), biometric: by("biometric"), total: new Set(rs.map((r) => r.student_id)).size };
  });
  const irregular = students.filter((s) => s.status === "active" && s.attendance_pct < IRREGULAR_THRESHOLD).sort((a, b) => a.attendance_pct - b.attendance_pct);
  const totalMinutes = records.reduce((a, r) => a + r.duration_minutes, 0);
  const qs = `from=${from}&to=${to}`;
  const today = todayISO();
  const monthStart = today.slice(0, 8) + "01";
  const lastMonthEnd = addDays(monthStart, -1);
  const presets = [
    { label: "Today", from: today, to: today },
    { label: "Last 7 days", from: addDays(today, -6), to: today },
    { label: "This month", from: monthStart, to: today },
    { label: "Last month", from: lastMonthEnd.slice(0, 8) + "01", to: lastMonthEnd },
  ];

  return (
    <>
      <PageHeader
        title="Attendance Management 360°"
        subtitle="Zoom (live), TeamViewer (recorded) and Biometric (classroom) sync into one central attendance table."
        actions={
          <>
            {superAdmin && <a className="btn-primary" href={`/attendance/live?date=${encodeURIComponent(to)}`}>Live Attendance Report</a>}
            <a href={`/api/export/attendance?${qs}`} className="btn-navy"><Download size={15} /> Export CSV (Excel)</a>
            <a href={`/attendance/print?${qs}`} className="btn-ghost">Print / PDF</a>
          </>
        }
      />
      <form className="mb-5 flex flex-wrap items-end gap-2">
        <div><label className="label">From</label><input type="date" name="from" defaultValue={from} className="input" /></div>
        <div><label className="label">To</label><input type="date" name="to" defaultValue={to} className="input" /></div>
        <button className="btn-ghost">Apply</button>
        <div className="flex flex-wrap gap-1 text-xs">
          {presets.map((r) => (
            <Link
              key={r.label}
              href={`/attendance?from=${r.from}&to=${r.to}`}
              className={`rounded-full border px-3 py-1.5 ${r.from === from && r.to === to ? "border-navy bg-navy text-white" : "border-line bg-white hover:border-navy"}`}
            >
              {r.label}
            </Link>
          ))}
        </div>
      </form>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Zoom sessions" value={records.filter((r) => r.source === "zoom").length} icon={<Video size={16} />} tone="blue" />
        <Stat label="TeamViewer (recorded)" value={records.filter((r) => r.source === "teamviewer").length} icon={<MonitorPlay size={16} />} />
        <Stat label="Biometric check-ins" value={records.filter((r) => r.source === "biometric").length} icon={<Fingerprint size={16} />} />
        <Stat label="Learning hours" value={Math.round(totalMinutes / 60).toLocaleString("en-IN")} tone="green" hint={`${fmtDate(from)} – ${fmtDate(to)}`} />
      </div>

      <Card title="Attendance connections" className="mt-5" bodyClass="p-0 overflow-x-auto">
        <table className="table">
          <thead><tr><th>Source</th><th>Status</th><th>What counts</th><th>Address to connect</th></tr></thead>
          <tbody>
            {[
              ["Zoom (live classes)", zoomConnected, `Only the class meeting${zoomTopic ? ` (${zoomTopic})` : ""} and meetings named ${zoomNames.map((m) => `“${m}”`).join(" or ")}. Students are matched by email, enrollment no. in their Zoom name, or exact full name.`, "/api/webhooks/zoom"],
              ["TeamViewer (recorded classes)", Boolean(process.env.TEAMVIEWER_API_KEY), "Each recorded session watched, with minutes.", "/api/webhooks/teamviewer"],
              ["Biometric (classroom)", Boolean(process.env.BIOMETRIC_API_KEY), "First punch of the day is check-in; later punches extend check-out.", "/api/webhooks/biometric"],
            ].map(([name, on, what, path]) => (
              <tr key={String(path)}>
                <td className="font-medium">{name}</td>
                <td>{on ? <Badge tone="green">Connected</Badge> : <Badge tone="amber">Key not set</Badge>}</td>
                <td className="text-xs">{what}</td>
                <td className="font-mono text-xs">{path}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title="Daily report" className="xl:col-span-2">
          <DataGrid
            fileName={`attendance-daily-${from}-${to}`}
            empty="No sessions in this range"
            footer={<>Unique present (sum of days) {daily.reduce((t, r) => t + r.total, 0)}</>}
            columns={[
              { key: "date", label: "Date" }, { key: "zoom", label: "Zoom", align: "right" }, { key: "tv", label: "TeamViewer", align: "right" },
              { key: "bio", label: "Biometric", align: "right" }, { key: "total", label: "Unique present", align: "right" },
            ]}
            rows={daily.map((r) => ({
              key: r.d,
              values: [r.d, r.zoom, r.teamviewer, r.biometric, r.total],
              cells: [<span key="d" className="font-medium">{fmtDate(r.d)}</span>, r.zoom, r.teamviewer, r.biometric, <span key="t" className="font-semibold">{r.total}</span>],
            }))}
          />
        </Card>

        <Card title={<>Irregular students <Badge tone="red">{irregular.length}</Badge></>} icon={<AlertTriangle size={15} />}>
          <p className="mb-3 text-xs text-muted">Active students under {IRREGULAR_THRESHOLD}% over the last 30 days.</p>
          <ul className="space-y-3">
            {irregular.map((s) => (
              <li key={s.id}>
                <div className="flex justify-between text-sm">
                  <Link href={`/students/${s.id}`} className="font-medium hover:text-brand">{s.full_name}</Link>
                  <span className="tabular-nums text-brand">{s.attendance_pct}%</span>
                </div>
                <Progress value={s.attendance_pct} />
              </li>
            ))}
            {!irregular.length && <li className="text-sm text-muted">Everyone is above threshold 🎉</li>}
          </ul>
        </Card>

        <Card title="Latest synced records" className="xl:col-span-3">
          <DataGrid
            fileName={`attendance-records-${from}-${to}`}
            minWidth="min-w-[52rem]"
            empty="No records in this range"
            footer={<>Showing the latest {Math.min(40, records.length)} of {records.length} records · use Export CSV for all</>}
            columns={[
              { key: "student", label: "Student" }, { key: "source", label: "Source" }, { key: "date", label: "Date" }, { key: "in", label: "In (IST)" },
              { key: "out", label: "Out (IST)" }, { key: "dur", label: "Duration", align: "right" }, { key: "ref", label: "Ref" },
            ]}
            rows={records.slice(0, 40).map((r) => {
              const st = name.get(r.student_id);
              return {
                key: String(r.id),
                values: [st?.full_name ?? r.student_id, r.source, r.session_date, istTime(r.check_in), istTime(r.check_out), `${r.duration_minutes} min`, r.external_ref],
                cells: [
                  st ? <Link key="n" href={`/students/${st.id}`} className="hover:text-brand">{st.full_name}</Link> : r.student_id,
                  <Badge key="s" tone={r.source === "zoom" ? "blue" : r.source === "teamviewer" ? "violet" : "slate"}>{r.source}</Badge>,
                  fmtDate(r.session_date),
                  <span key="i" className="tabular-nums">{istTime(r.check_in)}</span>,
                  <span key="o" className="tabular-nums">{istTime(r.check_out)}</span>,
                  `${r.duration_minutes} min`,
                  <span key="x" className="font-mono text-xs text-muted">{r.external_ref}</span>,
                ],
              };
            })}
          />
        </Card>
      </div>
    </>
  );
}
