import { Bell, Mail, MessageCircle, Send } from "lucide-react";
import Link from "@/components/link";
import { DataGrid } from "@/components/data-grid";
import { FormSection } from "@/components/form-sections";
import { Badge, Card, PageHeader, Stat } from "@/components/ui";
import { fmtDate, titleCase } from "@/lib/format";
import { AUDIENCES, emailConfigured, whatsappConfigured } from "@/lib/messaging";
import { getRepo } from "@/lib/server";
import { BroadcastForm } from "./broadcast-form";

export const metadata = { title: "Communication" };

export default async function CommunicationPage() {
  const repo = await getRepo();
  const [messages, notifications, batches, students] = await Promise.all([repo.messages(), repo.notifications(), repo.batches(), repo.students()]);
  const name = new Map(students.map((s) => [s.id, s.full_name]));
  const email = emailConfigured();
  const wa = whatsappConfigured();

  return (
    <>
      <PageHeader title="Communication Management 360°" subtitle="WhatsApp and email broadcasts to students, plus the automatic validity notifications." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="WhatsApp API" value={wa ? "Connected" : "Not set up"} tone={wa ? "green" : "amber"} icon={<MessageCircle size={16} />} hint={wa ? undefined : "Click-to-chat links used instead"} />
        <Stat label="Email (Resend)" value={email ? "Connected" : "Not set up"} tone={email ? "green" : "amber"} icon={<Mail size={16} />} />
        <Stat label="Broadcasts sent" value={messages.length} tone="blue" icon={<Send size={16} />} />
        <Stat label="Pending notifications" value={notifications.filter((n) => !n.sent_at).length} tone="red" icon={<Bell size={16} />} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <FormSection title="New message">
          <BroadcastForm audiences={AUDIENCES} batches={batches.map((b) => ({ id: b.id, name: b.name }))} />
        </FormSection>

        <Card title="Message history" className="xl:col-span-2" bodyClass="p-3">
          <DataGrid
            fileName="message-history"
            minWidth="min-w-[44rem]"
            empty="No broadcasts yet."
            footer={<>{messages.reduce((t, m) => t + Number(m.sent || 0), 0)} delivered of {messages.reduce((t, m) => t + Number(m.recipients || 0), 0)}</>}
            columns={[{ key: "d", label: "Date" }, { key: "c", label: "Channel" }, { key: "a", label: "Audience" }, { key: "m", label: "Message" }, { key: "r", label: "Delivered" }, { key: "s", label: "Status" }]}
            rows={messages.map((m) => ({
              key: m.id,
              values: [m.created_at, m.channel === "whatsapp" ? "WhatsApp" : "Email", m.audience, [m.subject, m.body].filter(Boolean).join(" — "), `${m.sent} / ${m.recipients}`, m.status],
              cells: [
                <span key="d" className="whitespace-nowrap">{fmtDate(m.created_at)}</span>,
                <Badge key="c" tone={m.channel === "whatsapp" ? "green" : "blue"}>{m.channel === "whatsapp" ? "WhatsApp" : "Email"}</Badge>,
                m.audience,
                <span key="m" className="block max-w-80">{m.subject && <span className="block font-medium">{m.subject}</span>}<span className="line-clamp-2 text-muted">{m.body}</span></span>,
                <span key="r" className="whitespace-nowrap tabular-nums">{m.sent} / {m.recipients}</span>,
                <span key="s" className="text-[11px] text-muted">{m.status}</span>,
              ],
            }))}
          />
        </Card>
      </div>

      <Card title="Automatic notifications (validity reminders & expiry)" icon={<Bell size={15} />} className="mt-5" bodyClass="p-3">
        <DataGrid
          fileName="automatic-notifications"
          empty="No notifications yet. They are created by the daily expiry run (Training validity page)."
          columns={[{ key: "d", label: "Created" }, { key: "s", label: "Student" }, { key: "n", label: "Notice" }, { key: "c", label: "Channel" }, { key: "st", label: "Status" }]}
          rows={notifications.map((n) => {
            const notice = n.kind === "expired" ? "Access expired" : titleCase(n.kind).replace("Expiry ", "Expires in ") + " days";
            return {
              key: String(n.id),
              values: [n.created_at, name.get(n.student_id) ?? "", notice, n.channel, n.sent_at ? `Sent ${fmtDate(n.sent_at)}` : "Pending"],
              cells: [
                fmtDate(n.created_at),
                name.get(n.student_id) ? <Link key="s" href={`/students/${n.student_id}`} className="text-navy hover:text-brand">{name.get(n.student_id)}</Link> : "—",
                notice,
                <span key="c" className="capitalize">{n.channel}</span>,
                n.sent_at ? <Badge key="st" tone="green">Sent {fmtDate(n.sent_at)}</Badge> : <Badge key="st" tone="amber">Pending</Badge>,
              ],
            };
          })}
        />
      </Card>
    </>
  );
}
