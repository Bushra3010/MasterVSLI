import Link from "@/components/link";
import { Badge, Card, PageHeader } from "@/components/ui";
import { requireStudent } from "@/lib/session";
import { getStudent360 } from "@/lib/student360";

export const metadata = { title: "Access & groups" };

const CHANNEL: Record<string, string> = { zoom: "Zoom live classes", teamviewer: "TeamViewer lab access", biometric: "Biometric entry", placement: "Placement applications", portal: "Student portal" };

export default async function PortalAccess() {
  const s = await requireStudent();
  const d = await getStudent360(s.studentId);
  if (!d) return <p>Profile not found.</p>;
  const st = d.p.student;
  const myTv = d.p.access.find((a) => a.channel === "teamviewer")?.external_ref;
  const group = st.placement_group ?? "none";

  return (
    <>
      <PageHeader title="Access & Groups" subtitle="WhatsApp groups, training access and lab PCs. Access is managed by the office." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Training access" bodyClass="p-0">
          <table className="table">
            <thead><tr><th>Access</th><th>Status</th></tr></thead>
            <tbody>
              {d.p.access.map((a) => (
                <tr key={a.channel}><td>{CHANNEL[a.channel] ?? a.channel}</td><td>{a.enabled ? <Badge tone="green">Active</Badge> : <Badge tone="red">Paused</Badge>}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
        <div className="space-y-5">
          <Card title="WhatsApp groups" bodyClass="p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span>MasterVLSI Placement Group</span>
              {group === "added" ? <Badge tone="green">Added</Badge> : group === "requested" ? <Badge tone="blue">Join requested</Badge> : <Badge tone="slate">Not joined</Badge>}
            </div>
            {group !== "added" && <Link href="/portal/agreement" className="mt-3 inline-block text-xs font-medium text-brand underline">Join from the Placement Agreement page →</Link>}
          </Card>
          <Card title="Lab PCs" bodyClass="p-4 text-sm space-y-2">
            <p>All lab PCs are shared. Connect to any free PC with TeamViewer from your own laptop, and the time counts as your lab attendance.</p>
            <p>
              Your TeamViewer ID{myTv && myTv.includes(",") ? "s" : ""} on record:{" "}
              {myTv ? <b className="font-mono">{myTv}</b> : <span className="text-amber-700">none yet — send the office the TeamViewer ID of the laptop you connect from.</span>}
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
