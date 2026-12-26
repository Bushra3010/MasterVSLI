import { redirect } from "next/navigation";
import { Badge, Card, PageHeader } from "@/components/ui";
import Link from "@/components/link";
import { istDateTime } from "@/lib/format";
import { isSuperAdmin, requireStaff, getServiceStore } from "@/lib/session";
import { listFolder } from "@/lib/storage";
import { biometricConnected, teamviewerConnected, zoomConnected, type ConnectedRow } from "@/lib/integrations/connected-ids";

export const metadata = { title: "All connected IDs" };

const TABS = { zoom: "Zoom", teamviewer: "TeamViewer", biometric: "Biometric" } as const;
type Tab = keyof typeof TABS;
const PERIODS = [1, 7, 15, 30];
const SHOW = { all: "Everyone", no: "Not linked to a student", yes: "Linked to a student" } as const;
type Show = keyof typeof SHOW;

const hm = (m: number) => (m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : "—");
const when = (t: string) => (t ? istDateTime(t) : "—");

function csv(tab: Tab, rows: ConnectedRow[]) {
  const head = ["S.No", TABS[tab] === "Zoom" ? "Name in Zoom" : TABS[tab] === "TeamViewer" ? "Name in TeamViewer" : "Name in OnTime", ref(tab), "Student", "Enrolment no.", "Linked", count(tab), "Days", "Time", "First seen", "Last seen", where(tab)];
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const body = rows.map((r, i) => [i + 1, r.name, r.ref, r.student, r.enrollment, r.student_id ? "Yes" : "No", r.times, r.days, hm(r.minutes), when(r.first), when(r.last), r.where]);
  return "data:text/csv;charset=utf-8," + encodeURIComponent("\ufeff" + [head, ...body].map((l) => l.map(cell).join(",")).join("\r\n"));
}
const ref = (tab: Tab) => (tab === "zoom" ? "Zoom email" : tab === "teamviewer" ? "TeamViewer ID" : "Card number");
const count = (tab: Tab) => (tab === "zoom" ? "Classes" : tab === "teamviewer" ? "Sessions" : "Punches");
const where = (tab: Tab) => (tab === "zoom" ? "Registration / class" : tab === "teamviewer" ? "Lab PCs" : "Machine");

export default async function ConnectedIds({ searchParams }: { searchParams: Promise<{ tab?: string; days?: string; show?: string; q?: string }> }) {
  if (!isSuperAdmin(await requireStaff())) redirect("/dashboard");
  const sp = await searchParams;
  const tab: Tab = sp.tab && sp.tab in TABS ? (sp.tab as Tab) : "zoom";
  const days = PERIODS.includes(Number(sp.days)) ? Number(sp.days) : 7;
  const show: Show = sp.show && sp.show in SHOW ? (sp.show as Show) : "all";
  const q = (sp.q ?? "").trim().toLowerCase().slice(0, 80);
  const db = getServiceStore();

  let rows: ConnectedRow[] = [];
  let note = "";
  let problem = "";
  let tv: Awaited<ReturnType<typeof teamviewerConnected>> | null = null;
  try {
    if (tab === "zoom") {
      const z = await zoomConnected(db, days);
      rows = z.rows;
      note = z.connected ? `${z.classes} class(es) in this period · host left out · registrations included` : "";
      if (!z.connected) problem = "Zoom is not connected. Add the Zoom details in Settings.";
    } else if (tab === "teamviewer") {
      const t = await teamviewerConnected(db, days, (await listFolder("settings/lab-pcs")).map((f) => f.name));
      tv = t;
      rows = t.rows;
      note = `${t.reporting} of ${t.pcs} lab PCs sent a report in this period${t.devices ? ` · TeamViewer account shows ${t.devices.length} devices` : ""}`;
      if (!t.reporting) problem = "No lab PC has sent its TeamViewer log yet. Run the setup line from Settings on each lab PC (PowerShell as Administrator); IDs appear here within 10 minutes.";
    } else {
      const b = await biometricConnected(db, days);
      rows = b.rows;
      note = `${b.punches} punch(es) in this period`;
      if (!b.punches) problem = "No punches received yet. Punches appear here within a minute once the attendance software at the institute is connected (Settings → Biometric: address and token).";
    }
  } catch (e) {
    problem = `Could not read ${TABS[tab]}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
  }
  const linked = rows.filter((r) => r.student_id).length;
  const shown = rows
    .filter((r) => show === "all" || (show === "yes") === Boolean(r.student_id))
    .filter((r) => !q || [r.name, r.ref, r.student, r.enrollment].some((v) => v.toLowerCase().includes(q)));
  const url = (o: Partial<{ tab: string; days: number; show: string; q: string }>) => {
    const p = new URLSearchParams({ tab, days: String(days), show, ...(q ? { q } : {}) });
    for (const [k, v] of Object.entries(o)) { if (v === "" || v === undefined) p.delete(k); else p.set(k, String(v)); }
    return `/integrations/ids?${p}`;
  };
  const linkHelp = tab === "zoom" ? { href: "/student-desk?tab=zoom&view=import", text: "Link Zoom emails / add to admissions" }
    : tab === "teamviewer" ? { href: "/lab", text: "Link TeamViewer IDs to students" }
    : { href: "/students", text: "Set card numbers on each student's Access tab" };

  return <>
    <PageHeader title="All connected IDs" subtitle="Everyone who connected on Zoom, TeamViewer or the biometric machine — student or not · All times in India"
      actions={<><Link className="btn-ghost bg-white" href="/integrations">Integration Dashboard</Link><a className="btn-primary" href={csv(tab, shown)} download={`MasterVLSI-${TABS[tab]}-IDs-${days}-days.csv`}>Download Excel (CSV)</a></>} />
    <div className="space-y-4 text-xs leading-6 text-slate-700">
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(TABS) as Tab[]).map((t) => <Link key={t} href={url({ tab: t })} className={t === tab ? "btn-primary" : "btn-ghost bg-white"}>{TABS[t]}</Link>)}
        <span className="mx-2 text-slate-400">|</span>
        {PERIODS.map((d) => <Link key={d} href={url({ days: d })} className={d === days ? "btn-primary" : "btn-ghost bg-white"}>{d === 1 ? "Today" : `Last ${d} days`}</Link>)}
      </div>
      <Card title={`${TABS[tab]} · ${rows.length} ID${rows.length === 1 ? "" : "s"}`} actions={<Link className="underline" href={linkHelp.href}>{linkHelp.text}</Link>}>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Badge tone="green">{linked} linked to a student</Badge>
          <Badge tone={rows.length - linked ? "amber" : "slate"}>{rows.length - linked} not linked</Badge>
          {note && <span>{note}</span>}
        </div>
        {problem && <p className="mb-3 rounded bg-amber-50 px-3 py-2 text-[#9a3412]">{problem}</p>}
        <form className="mb-3 flex flex-wrap items-center gap-2" action="/integrations/ids">
          <input type="hidden" name="tab" value={tab} /><input type="hidden" name="days" value={days} />
          <select name="show" defaultValue={show} className="input w-auto">
            {(Object.keys(SHOW) as Show[]).map((k) => <option key={k} value={k}>{SHOW[k]}</option>)}
          </select>
          <input name="q" defaultValue={q} placeholder={`Search name, ${ref(tab).toLowerCase()}, student or enrolment`} className="input w-72" />
          <button className="btn-ghost bg-white" type="submit">Show</button>
          <span>{shown.length} shown</span>
        </form>
        <div className="overflow-x-auto">
          <table className="table whitespace-nowrap">
            <thead><tr>{["#", tab === "zoom" ? "Name in Zoom" : tab === "teamviewer" ? "Name in TeamViewer" : "Name in OnTime", ref(tab), "Student", "Enrolment no.", count(tab), "Days", "Time", "First seen", "Last seen", where(tab)].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((r, i) => <tr key={r.key}>
                <td>{i + 1}</td>
                <td>{r.name || "—"}</td>
                <td className="font-mono">{r.ref}</td>
                <td>{r.student_id ? <Link className="underline" href={`/students/${r.student_id}`}>{r.student}</Link> : <Badge tone="amber">Not linked</Badge>}</td>
                <td>{r.enrollment || "—"}</td>
                <td>{r.times || "—"}</td><td>{r.days || "—"}</td><td>{hm(r.minutes)}</td>
                <td>{when(r.first)}</td><td>{r.last ? when(r.last) : <span className="text-slate-400">Not connected in this period</span>}</td><td>{r.where || "—"}</td>
              </tr>)}
              {!shown.length && <tr><td colSpan={11} className="py-6 text-center text-slate-500">No IDs in this period.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      {tv && <Card title="Lab PCs in the TeamViewer account">
        {!tv.devices ? <p className="text-[#9a3412]">Could not read the device list. Check the script token in Settings.</p> :
          <div className="overflow-x-auto"><table className="table whitespace-nowrap">
            <thead><tr>{["#", "Lab PC", "TeamViewer ID", "Now"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{tv.devices.map((d, i) => <tr key={i}>
              <td>{i + 1}</td><td>{d.alias || "—"}</td><td className="font-mono">{(d.remotecontrol_id ?? "").replace(/\D/g, "") || "—"}</td>
              <td><Badge tone={d.online_state === "Online" ? "green" : "slate"}>{d.online_state || "Unknown"}</Badge></td>
            </tr>)}</tbody>
          </table></div>}
      </Card>}
      {tv && <Card title="Connections made from the MasterVLSI TeamViewer account">
        <p className="mb-3">Read from TeamViewer. This report covers only the company&apos;s own account. Students who connect from their own TeamViewer appear in the list above, from the lab PC logs.</p>
        {tv.account.error ? <p className="break-words text-[#9a3412]">TeamViewer did not give this report: {tv.account.error.slice(0, 250)}</p> :
          <div className="overflow-x-auto"><table className="table whitespace-nowrap">
            <thead><tr>{["#", "Account", "Connected to", "TeamViewer ID", "Start", "End"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {tv.account.records.map((c, i) => <tr key={c.id || i}>
                <td>{i + 1}</td><td>{c.username || "—"}</td><td>{c.devicename || "—"}</td><td className="font-mono">{(c.deviceid ?? "").replace(/^[dr]/, "") || "—"}</td>
                <td>{when(c.start_date ?? "")}</td><td>{when(c.end_date ?? "")}</td>
              </tr>)}
              {!tv.account.records.length && <tr><td colSpan={6} className="py-6 text-center text-slate-500">No connections from this account in this period.</td></tr>}
            </tbody>
          </table></div>}
        {tv.account.more && <p className="mt-2">Only the first {tv.account.records.length} are shown. Choose a shorter period to see the rest.</p>}
      </Card>}
      <p className="text-slate-500">
        Zoom is read live from Zoom. TeamViewer IDs come from each lab PC&apos;s log (kept 30 days). Biometric punches are listed from the day this page went live (20 Dec 2026) onward.
        &quot;Not linked&quot; means the ERP could not tell which student it is: link it once and its entries are counted for that student from then on (lab PCs resend the last 3 days, so those are counted too).
      </p>
    </div>
  </>;
}
