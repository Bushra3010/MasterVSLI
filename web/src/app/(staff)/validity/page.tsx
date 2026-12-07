import { Bell, CalendarClock, RefreshCcw } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { Badge, Card, PageHeader, StatusBadge } from "@/components/ui";
import { fmtDate, titleCase } from "@/lib/format";
import { getRepo } from "@/lib/server";
import { renewAction } from "../actions";
import { RunExpiryButton } from "./run-expiry";

export const metadata = { title: "Validity & expiry" };

const RULES = [
  { when: "30 days before", what: "Notify student & admin", tone: "blue" as const },
  { when: "15 days before", what: "Reminder notification", tone: "blue" as const },
  { when: "7 days before", what: "Access warning", tone: "amber" as const },
  { when: "1 day before", what: "Final reminder", tone: "amber" as const },
  { when: "Expiry date", what: "Auto-disable all training access", tone: "red" as const },
  { when: "Renewal", what: "Restore access after approval", tone: "green" as const },
];

export default async function ValidityPage() {
  const repo = await getRepo();
  const [students, notifications] = await Promise.all([repo.students(), repo.notifications()]);
  const name = new Map(students.map((s) => [s.id, s.full_name]));
  const tracked = students
    .filter((s) => s.days_left !== null && s.days_left <= 45 && s.status !== "completed")
    .sort((a, b) => (a.days_left ?? 0) - (b.days_left ?? 0));

  return (
    <>
      <PageHeader
        title="Training Validity & Expiry"
        subtitle="A daily Cloudflare cron calls /api/cron/expiry, which sends reminders and disables access on the expiry date."
        actions={<RunExpiryButton />}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {RULES.map((r) => (
          <div key={r.when} className="rounded-xl border border-line bg-white p-3 shadow-sm">
            <Badge tone={r.tone}>{r.when}</Badge>
            <div className="mt-2 text-sm font-medium">{r.what}</div>
          </div>
        ))}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title="Expiring soon & expired" icon={<CalendarClock size={15} />} className="xl:col-span-2">
          <DataGrid
            fileName="validity-expiry"
            minWidth="min-w-[48rem]"
            empty="Nobody expires in the next 45 days."
            footer={<>Expired {tracked.filter((s) => s.days_left! < 0).length} · Within 7 days {tracked.filter((s) => s.days_left! >= 0 && s.days_left! <= 7).length}</>}
            columns={[
              { key: "student", label: "Student" }, { key: "course", label: "Course" }, { key: "valid", label: "Valid until" },
              { key: "days", label: "Days left", align: "right" }, { key: "status", label: "Status" }, { key: "renew", label: "" },
            ]}
            rows={tracked.map((s) => ({
              key: s.id,
              values: [s.full_name, s.course_name, s.validity_end, s.days_left, s.status, ""],
              cells: [
                <Link key="n" href={`/students/${s.id}`} className="font-medium hover:text-brand">{s.full_name}</Link>,
                <span key="c" className="block max-w-48 truncate text-xs">{s.course_name}</span>,
                fmtDate(s.validity_end),
                <Badge key="d" tone={s.days_left! < 0 ? "red" : s.days_left! <= 7 ? "red" : s.days_left! <= 15 ? "amber" : "blue"}>
                  {s.days_left! < 0 ? `${-s.days_left!}d ago` : `${s.days_left}d`}
                </Badge>,
                <StatusBadge key="s" status={s.status} />,
                <div key="r" className="flex gap-1">
                  <form action={renewAction.bind(null, s.id, 3)}><button className="btn-ghost py-1 text-xs"><RefreshCcw size={12} /> +3m</button></form>
                  <form action={renewAction.bind(null, s.id, 6)}><button className="btn-ghost py-1 text-xs">+6m</button></form>
                </div>,
              ],
            }))}
          />
        </Card>

        <Card title="Notification log" icon={<Bell size={15} />}>
          <ul className="space-y-2 text-sm">
            {notifications.map((n) => (
              <li key={n.id} className="flex justify-between gap-2">
                <span>{name.get(n.student_id)} <span className="text-muted">· {titleCase(n.kind)} · {n.sent_at ? "emailed" : "not sent yet"}</span></span>
                <span className="text-xs whitespace-nowrap text-muted">{fmtDate(n.created_at)}</span>
              </li>
            ))}
            {!notifications.length && <li className="text-muted">No notifications yet — run the expiry check.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
