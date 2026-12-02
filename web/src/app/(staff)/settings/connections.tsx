import { headers } from "next/headers";
import { Badge, Card } from "@/components/ui";
import { FormActions, FormGrid, FormGroup, TextField } from "@/components/form-sections";
import { seenDevices } from "@/lib/integrations/adms";
import { fromCloudflare, integrationSettings } from "@/lib/integrations/settings";
import { istDateTime } from "@/lib/format";
import { saveIntegrationsAction, syncNowAction, testZoomAction } from "./integration-actions";

const step = "list-decimal space-y-1 pl-5 text-[12px] text-[#475569]";

/** Admin: connect Zoom (class approvals + attendance), TeamViewer (lab-system attendance) and biometric machines. */
export async function Connections() {
  const [s, devices, h] = await Promise.all([integrationSettings(), seenDevices(), headers()]);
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
              <li>Sign in at <b>marketplace.zoom.us</b> with the account that hosts the class meeting → <b>Develop → Build App → Server-to-Server OAuth</b>, name it “MasterVLSI ERP”.</li>
              <li>Copy the <b>Account ID</b>, <b>Client ID</b> and <b>Client Secret</b> into the boxes below.</li>
              <li><b>Scopes</b> → add: <i>meeting:read:list_registrants:admin</i>, <i>meeting:update:registrant_status:admin</i>, <i>meeting:read:list_past_instances:admin</i>, <i>report:read:list_meeting_participants:admin</i> → <b>Activate</b> the app.</li>
              <li>Save here, then press <b>Test Zoom</b>. From then on, every 10 minutes: registrants whose email matches an active admitted student are approved, on hold / validity completed are denied, and class attendance is pulled in.</li>
            </ol>
            <FormGrid cols={4}>
              <TextField label="Account ID" name="zoom_account_id" value={s.zoom_account_id ?? ""} readOnly={ro("zoom_account_id")} autoComplete="off" />
              <TextField label="Client ID" name="zoom_client_id" value={s.zoom_client_id ?? ""} readOnly={ro("zoom_client_id")} autoComplete="off" />
              <TextField label={`Client Secret${s.zoom_client_secret ? " (saved — leave blank to keep)" : ""}`} name="zoom_client_secret" type="password" placeholder={s.zoom_client_secret ? "••••••••" : ""} readOnly={ro("zoom_client_secret")} autoComplete="new-password" />
              <TextField label="Class meeting ID" name="zoom_meeting_id" value={s.zoom_meeting_id ?? ""} readOnly={ro("zoom_meeting_id")} />
            </FormGrid>
          </FormGroup>

          <FormGroup title={<span className="flex items-center gap-2">TeamViewer — lab system attendance {s.teamviewer_token ? <Badge tone="green">Connected</Badge> : <Badge tone="amber">Not connected</Badge>}</span>}>
            <ol className={step}>
              <li>In <b>TeamViewer Management Console</b> (web.teamviewer.com) → your profile → <b>Apps</b> → <b>Create script token</b>.</li>
              <li>Give it <b>Connection reporting: view connection entries</b> and <b>Computers &amp; Contacts: view entries</b>, then paste the token below.</li>
              <li>In <b>Lab systems</b>, enter each PC&apos;s TeamViewer ID and assign it to the student. Every connection to that PC then counts as the student&apos;s lab attendance (pulled every 10 minutes).</li>
            </ol>
            <FormGrid cols={2}>
              <TextField label={`Script token${s.teamviewer_token ? " (saved — leave blank to keep)" : ""}`} name="teamviewer_token" type="password" placeholder={s.teamviewer_token ? "••••••••" : ""} readOnly={ro("teamviewer_token")} autoComplete="new-password" />
            </FormGrid>
          </FormGroup>

          <FormGroup title={<span className="flex items-center gap-2">Biometric machine (eSSL / ZKTeco) {allowed.length ? <Badge tone="green">{allowed.length} allowed</Badge> : <Badge tone="amber">No machine allowed</Badge>}</span>}>
            <ol className={step}>
              <li>On the machine: <b>Menu → Comm. → Cloud Server Setting</b> (or <b>ADMS</b>). Server address <b className="font-mono">{host}</b>, port <b>443</b>, HTTPS on (older models without HTTPS: ask us for the plain-HTTP option). Domain name: on.</li>
              <li>Find the machine&apos;s serial number (Menu → System Info → Device Info, or the list below once it has connected) and add it here.</li>
              <li>Each student&apos;s machine user ID must be their biometric ID under the student&apos;s Access tab (default: the enrolment number; the number part alone also works, e.g. 2026001 for MVL2026001).</li>
            </ol>
            <FormGrid cols={2}>
              <TextField label="Allowed machine serial numbers (comma-separated)" name="biometric_devices" value={s.biometric_devices ?? ""} readOnly={ro("biometric_devices")} placeholder="e.g. CQZ7224460150" />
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
        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          <form action={testZoomAction}><button className="btn-ghost border border-line" disabled={!zoomOn}>Test Zoom</button></form>
          <form action={syncNowAction.bind(null, "zoom")}><button className="btn-ghost border border-line" disabled={!zoomOn}>Run Zoom approvals + attendance now</button></form>
          <form action={syncNowAction.bind(null, "teamviewer")}><button className="btn-ghost border border-line" disabled={!s.teamviewer_token}>Test TeamViewer + import attendance</button></form>
        </div>
        <p className="text-[11px] text-muted">
          Secrets are stored privately on the server and never shown again. {s.updated_at ? `Last changed ${istDateTime(s.updated_at)} by ${s.updated_by}.` : ""} Endpoints: Zoom events <span className="font-mono">{url}/api/webhooks/zoom</span> · biometric <span className="font-mono">{url}/iclock/cdata</span>.
        </p>
      </Card>
    </div>
  );
}
