import { headers } from "next/headers";
import { Badge, Card } from "@/components/ui";
import { FormActions, FormGrid, FormGroup, TextField } from "@/components/form-sections";
import { seenDevices } from "@/lib/integrations/adms";
import { fromCloudflare, integrationSettings } from "@/lib/integrations/settings";
import { istDateTime } from "@/lib/format";
import { newLabPcKeyAction, ontimeNowAction, saveIntegrationsAction, syncNowAction, testZoomAction } from "./integration-actions";
import { ONTIME_DEFAULT_URL } from "@/lib/integrations/ontime";
import { punchStatus, punchWarning } from "@/lib/integrations/punches";
import { PunchToken } from "./punch-token";

const step = "list-decimal space-y-1 pl-5 text-[12px] text-[#475569]";

/** Admin: connect Zoom (class approvals + attendance), TeamViewer (lab-system attendance) and biometric machines. */
export async function Connections() {
  const [s, devices, h, punches] = await Promise.all([integrationSettings(), seenDevices(), headers(), punchStatus().catch(() => ({}) as Awaited<ReturnType<typeof punchStatus>>)]);
  const punchWarn = punchWarning(punches);
  const cf = fromCloudflare();
  const host = h.get("host") ?? "your-erp-domain";
  const url = `https://${host}`;
  const zoomOn = Boolean(s.zoom_account_id && s.zoom_client_id && s.zoom_client_secret && s.zoom_meeting_id);
  const ro = (k: Parameters<typeof cf.includes>[0]) => cf.includes(k);
  const allowed = (s.biometric_devices ?? "").split(/[\s,;]+/).filter(Boolean);
  return (
    <div id="connections" className="mb-5 scroll-mt-20">
      <Card title="Attendance & Zoom connections" bodyClass="p-4 space-y-4">
        <form action={saveIntegrationsAction} className="space-y-4">
          <FormGroup title={<span className="flex items-center gap-2">Zoom — class registrations &amp; attendance {zoomOn ? <Badge tone="green">Connected</Badge> : <Badge tone="amber">Not connected</Badge>}</span>} first>
            <ol className={step}>
              <li>Sign in at <b>marketplace.zoom.us</b> as the <b>owner or an admin</b> of the Zoom account that hosts the class meeting (a <b>paid plan</b> — Pro or above — is needed for attendance reports) → <b>Develop → Build App → Server-to-Server OAuth App</b>, name it “MasterVLSI ERP”. <span className="text-muted">(Option missing? The account owner enables it under Zoom web portal → User Management → Roles → “Server-to-Server OAuth app”.)</span></li>
              <li><b>Scopes</b> → add: <i>meeting:read:list_past_instances:admin</i> and <i>report:read:list_meeting_participants:admin</i> (attendance), <i>meeting:read:meeting:admin</i> (shows the meeting&apos;s name here), and for automatic approvals <i>meeting:read:list_registrants:admin</i>, <i>meeting:update:registrant_status:admin</i> → <b>Activate</b> the app.</li>
              <li>From <b>App Credentials</b>, copy the <b>Account ID</b>, <b>Client ID</b> and <b>Client Secret</b> into the boxes below, with the class meeting&apos;s ID (Zoom → Meetings).</li>
              <li><b>Save</b>, then press <b>Test Zoom</b> and fix anything marked ✗. From then on, every 10 minutes: class attendance is pulled in, registrants who are active admitted students are approved and those on hold / validity completed are denied.</li>
            </ol>
            <FormGrid cols={4}>
              <TextField label="Account ID" name="zoom_account_id" value={s.zoom_account_id ?? ""} readOnly={ro("zoom_account_id")} autoComplete="off" data-optional="" />
              <TextField label="Client ID" name="zoom_client_id" value={s.zoom_client_id ?? ""} readOnly={ro("zoom_client_id")} autoComplete="off" data-optional="" />
              <TextField label={`Client Secret${s.zoom_client_secret ? " (saved — leave blank to keep)" : ""}`} name="zoom_client_secret" type="password" placeholder={s.zoom_client_secret ? "••••••••" : ""} readOnly={ro("zoom_client_secret")} autoComplete="new-password" data-optional="" />
              <TextField label="Class meeting ID" name="zoom_meeting_id" value={s.zoom_meeting_id ?? ""} readOnly={ro("zoom_meeting_id")} data-optional="" />
            </FormGrid>
            {s.zoom_meeting_id && (
              <p className={`mt-2 rounded-[7px] px-3 py-2 text-xs ${s.zoom_meeting_topic ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                {s.zoom_meeting_topic
                  ? <>Zoom says meeting <b className="font-mono">{s.zoom_meeting_id}</b> is <b>“{s.zoom_meeting_topic}”</b>. Make sure this is the meeting students attend.</>
                  : <>Meeting <b className="font-mono">{s.zoom_meeting_id}</b> not confirmed yet — save the Zoom details and press <b>Test Zoom</b> to see its name.</>}
              </p>
            )}
            {s.zoom_last_test && (
              <div className="mt-3">
                <div className="mb-1 text-xs font-semibold text-navy">Last Zoom test · {istDateTime(s.zoom_last_test.at)}</div>
                <ul className="space-y-1 text-xs">
                  {s.zoom_last_test.checks.map((c) => (
                    <li key={c.label} className="flex gap-2">
                      <span className={c.status === "ok" ? "text-emerald-600" : c.status === "warn" ? "text-amber-600" : "text-red-600"}>{c.status === "ok" ? "✓" : c.status === "warn" ? "!" : "✗"}</span>
                      <span><b>{c.label}:</b> {c.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {s.zoom_last_sync && (
              <p className={`mt-3 rounded-[7px] px-3 py-2 text-xs ${s.zoom_last_sync.ok && !s.zoom_last_sync.error ? "bg-slate-50 text-[#334155]" : "bg-red-50 text-red-800"}`}>
                <b>Last Zoom import</b> · {istDateTime(s.zoom_last_sync.at)} ({s.zoom_last_sync.by}):{" "}
                {s.zoom_last_sync.saved !== undefined ? `${s.zoom_last_sync.saved} attendance record${s.zoom_last_sync.saved === 1 ? "" : "s"} from ${s.zoom_last_sync.meetings ?? 0} class(es), ${s.zoom_last_sync.unknown ?? 0} participant(s) not matched to a student` : "no attendance read"}
                {s.zoom_last_sync.approved !== undefined ? ` · ${s.zoom_last_sync.approved} approved, ${s.zoom_last_sync.denied ?? 0} denied` : ""}
                {s.zoom_last_sync.error ? <><br />Problem: {s.zoom_last_sync.error}</> : null}
              </p>
            )}
          </FormGroup>

          <FormGroup title={<span className="flex items-center gap-2">Zoom — real-time attendance (optional) {s.zoom_webhook_secret ? <Badge tone="green">Secret saved</Badge> : <Badge tone="slate">Not set</Badge>}</span>}>
            <ol className={step}>
              <li>Not needed for attendance — the 10-minute import above already brings it in. Set this up only if you want join / leave times the moment they happen.</li>
              <li>In the same Zoom app → <b>Features → Event Subscriptions</b> → add one. Endpoint URL: <b className="font-mono">{url}/api/webhooks/zoom</b>. Events: <i>Meeting → Participant/Host joined meeting</i>, <i>Participant/Host left meeting</i> and (for instant approvals) <i>Registration → Registration created</i>.</li>
              <li>Copy the subscription&apos;s <b>Secret Token</b> into the box below, <b>Save</b>, then press <b>Validate</b> next to the endpoint in Zoom.</li>
            </ol>
            <FormGrid cols={2}>
              <TextField label={`Secret Token${s.zoom_webhook_secret ? " (saved — leave blank to keep)" : ""}`} name="zoom_webhook_secret" type="password" placeholder={s.zoom_webhook_secret ? "••••••••" : ""} autoComplete="new-password" data-optional="" />
              <TextField label="Meeting name(s) that count for attendance" name="zoom_attendance_meetings" value={s.zoom_attendance_meetings ?? ""} placeholder="Regular Meeting" hint="Comma-separated. The class meeting ID above always counts." data-optional="" />
            </FormGrid>
          </FormGroup>

          <FormGroup title={<span className="flex items-center gap-2">TeamViewer — lab attendance {s.lab_pc_key ? <Badge tone="green">Lab PC key created</Badge> : <Badge tone="amber">No lab PC key yet</Badge>}</span>}>
            <p className="mb-2 text-[12px] text-[#475569]">Lab PCs are shared: students connect to any free PC from their own laptop&apos;s TeamViewer. TeamViewer only reports those connections to other software on a Corporate licence, so a small tool on each lab PC sends the PC&apos;s own TeamViewer log to the ERP every 10 minutes.</p>
            <ol className={step}>
              <li>Press <b>Create lab PC key</b> below (once). A setup line appears.</li>
              <li>On each lab PC (102 – 113): right-click <b>Start → Windows PowerShell (Admin)</b> / <b>Terminal (Admin)</b>, paste the setup line, press Enter. It ends with “Done”. Takes under a minute per PC.</li>
              <li>In <b>Lab systems</b>, link the TeamViewer IDs that connected to a student (or add each student&apos;s TeamViewer ID on their Access tab). From then on their lab sessions are counted automatically.</li>
            </ol>
            {s.lab_pc_key && (
              <div className="mt-2 rounded-[7px] bg-slate-50 p-3 text-xs">
                <div className="mb-1 font-semibold text-navy">Setup line for each lab PC (keep it within the office — it contains the key)</div>
                <code className="block select-all break-all rounded bg-white p-2 font-mono text-[11px] text-[#0f172a] ring-1 ring-line">{`$k='${s.lab_pc_key}'; irm ${url}/api/public/lab-pc-setup | iex`}</code>
              </div>
            )}
            <p className="mt-3 text-[12px] text-[#475569]">Optional — TeamViewer script token (Management Console → profile → Apps → Create script token, with <i>Computers &amp; Contacts: view entries</i>). Only used to check the connection and list the lab PCs.</p>
            <FormGrid cols={2}>
              <TextField label={`Script token${s.teamviewer_token ? " (saved — leave blank to keep)" : ""}`} name="teamviewer_token" type="password" placeholder={s.teamviewer_token ? "••••••••" : ""} readOnly={ro("teamviewer_token")} autoComplete="new-password" data-optional="" />
            </FormGrid>
          </FormGroup>

          <FormGroup title={<span className="flex items-center gap-2">Biometric — OnTime Employee Manager {s.ontime_on === "yes" ? <Badge tone="green">Importing every 10 min</Badge> : <Badge tone="amber">Off</Badge>}</span>}>
            <ol className={step}>
              <li>OnTime&apos;s attendance API is web based. They allow one <b>static IP</b>: the ERP&apos;s server has no fixed IP, so either they allow access without an IP check, or run the small <b>office bridge</b> (<span className="font-mono">web/scripts/ontime-bridge.mjs</span>) on a computer or server with the static IP — it reads OnTime and sends the punches here.</li>
              <li>Paste the API address OnTime gave (processed <i>…/DataAPI/…</i> or raw punches <i>…/RawDataAPI/…</i> — both work), and the access key if they issued one.</li>
              <li>Each student&apos;s OnTime <b>card number</b> must be their biometric ID under the student&apos;s Access tab (or their enrolment number&apos;s digits).</li>
              <li>Save, press <b>Test OnTime + import 7 days</b>, then tick “Import every 10 minutes”.</li>
            </ol>
            <FormGrid cols={2}>
              <TextField label="OnTime API address" name="ontime_url" value={s.ontime_url ?? ""} placeholder={ONTIME_DEFAULT_URL} data-optional="" />
              <TextField label={`Access key${s.ontime_key ? " (saved — leave blank to keep)" : " (if OnTime issued one)"}`} name="ontime_key" type="password" placeholder={s.ontime_key ? "••••••••" : ""} autoComplete="new-password" data-optional="" />
            </FormGrid>
            <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" name="ontime_on" defaultChecked={s.ontime_on === "yes"} data-optional="" /> Import every 10 minutes</label>
            {s.ontime_last_sync && (
              <p className={`mt-2 rounded-[7px] px-3 py-2 text-xs ${s.ontime_last_sync.ok ? "bg-slate-50 text-[#334155]" : "bg-red-50 text-red-800"}`}>
                <b>Last OnTime import</b> · {istDateTime(s.ontime_last_sync.at)} ({s.ontime_last_sync.by}):{" "}
                {s.ontime_last_sync.ok
                  ? <>{s.ontime_last_sync.rows ?? 0} rows read, {s.ontime_last_sync.saved ?? 0} attendance day(s) saved{s.ontime_last_sync.unknown?.length ? <>, card numbers not linked to a student: {s.ontime_last_sync.unknown.join(", ")}</> : null}</>
                  : <>Problem: {s.ontime_last_sync.error}</>}
              </p>
            )}
          </FormGroup>

          <FormGroup title={<span className="flex items-center gap-2">Biometric machine (eSSL / ZKTeco) {allowed.length ? <Badge tone="green">{allowed.length} allowed</Badge> : <Badge tone="amber">No machine allowed</Badge>}</span>}>
            <ol className={step}>
              <li>On the machine: <b>Menu → Comm. → Cloud Server Setting</b> (or <b>ADMS</b>). Server address <b className="font-mono">{host}</b>, port <b>443</b>, HTTPS on (older models without HTTPS: ask us for the plain-HTTP option). Domain name: on.</li>
              <li>Find the machine&apos;s serial number (Menu → System Info → Device Info, or the list below once it has connected) and add it here.</li>
              <li>Each student&apos;s machine user ID must be their biometric ID under the student&apos;s Access tab (default: the enrolment number; the number part alone also works, e.g. 2026001 for MVL2026001).</li>
            </ol>
            <FormGrid cols={2}>
              <TextField label="Allowed machine serial numbers (comma-separated)" name="biometric_devices" value={s.biometric_devices ?? ""} readOnly={ro("biometric_devices")} placeholder="e.g. CQZ7224460150" data-optional="" />
            </FormGrid>
            {devices.length > 0 && (
              <table className="table mt-2 text-xs">
                <thead><tr><th>Machine serial</th><th>Last contact</th><th>Last upload</th><th>Status</th></tr></thead>
                <tbody>
                  {devices.map((d) => (
                    <tr key={d.sn}>
                      <td className="font-mono">{d.sn}</td>
                      <td>{istDateTime(d.last_seen)}</td>
                      <td>{d.last_upload ? `${istDateTime(d.last_upload)} · ${d.punches ?? 0} punches` : "—"}</td>
                      <td>{allowed.map((x) => x.toUpperCase()).includes(d.sn.toUpperCase()) ? <Badge tone="green">Allowed</Badge> : <Badge tone="red">Not allowed — add the serial above</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </FormGroup>
          {cf.length > 0 && <p className="text-[11px] text-muted">Greyed boxes are set on the Cloudflare server and can only be changed there.</p>}
          <FormActions><button className="btn-primary">Save connections</button></FormActions>
        </form>
        <FormGroup title={<span className="flex items-center gap-2">Biometric — attendance software at the institute {s.punch_token_hash ? <Badge tone="green">Token created</Badge> : <Badge tone="amber">No token yet</Badge>}</span>}>
          <ol className={step}>
            <li>The attendance software at the institute sends new punches to the ERP every minute. The ERP never connects to the institute.</li>
            <li>Address to type into the attendance software: <b className="select-all font-mono">{url}/api/webhooks/punches</b></li>
            <li>Create the token below and type it into the attendance software yourself. It can only add punches; it cannot read, change or delete anything.</li>
            <li>Download the <a className="underline" href={`/api/export/biometric-students?v=1`} download>student list (CSV)</a> and load it into the attendance software. Each student&apos;s biometric number is under the student&apos;s Access tab, and one number belongs to one student only.</li>
          </ol>
          <p className={`mt-2 rounded-[7px] px-3 py-2 text-xs ${punchWarn ? "bg-red-50 text-red-800" : "bg-slate-50 text-[#334155]"}`}>
            {punches.received_at
              ? <><b>Last punch received at</b> {istDateTime(punches.received_at)} · latest punch time {punches.last_punch} · {punches.total ?? 0} punches stored{punches.unmatched?.length ? <> · {punches.unmatched.length} day(s) have punches of numbers <a className="underline" href={`/integrations/ids?tab=biometric&show=no&days=30`}>not registered</a></> : null}{punchWarn ? <><br /><b>{punchWarn}</b></> : null}</>
              : <>No punch received yet.</>}
          </p>
          <PunchToken exists={Boolean(s.punch_token_hash)} />
        </FormGroup>
        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          <form action={testZoomAction}><button className="btn-ghost border border-line" disabled={!zoomOn}>Test Zoom</button></form>
          <form action={syncNowAction.bind(null, "zoom")}><button className="btn-ghost border border-line" disabled={!zoomOn}>Run Zoom approvals + attendance now</button></form>
          <form action={ontimeNowAction}><button className="btn-ghost border border-line">Test OnTime + import 7 days</button></form>
          <form action={syncNowAction.bind(null, "teamviewer")}><button className="btn-ghost border border-line" disabled={!s.teamviewer_token}>Test TeamViewer + lab PCs</button></form>
          {s.lab_pc_key ? (
            <details className="text-xs">
              <summary className="btn-ghost cursor-pointer border border-line">Replace lab PC key…</summary>
              <form action={newLabPcKeyAction} className="mt-2 flex items-center gap-2 rounded-[7px] bg-amber-50 p-2 text-amber-900">
                Every lab PC set up with the old key stops sending until you run the new setup line on it.
                <button className="btn-primary py-1">Replace key</button>
              </form>
            </details>
          ) : <form action={newLabPcKeyAction}><button className="btn-primary">Create lab PC key</button></form>}
        </div>
        <p className="text-[11px] text-muted">
          Secrets are stored privately on the server and never shown again. {s.updated_at ? `Last changed ${istDateTime(s.updated_at)} by ${s.updated_by}.` : ""} Endpoints: Zoom events <span className="font-mono">{url}/api/webhooks/zoom</span> · biometric <span className="font-mono">{url}/iclock/cdata</span>.
        </p>
      </Card>
    </div>
  );
}
