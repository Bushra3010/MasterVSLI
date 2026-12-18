import "server-only";
import { integrationSettings } from "./settings";
import { addDays } from "../format";

// Device availability and incoming connection reports require different permissions.
export async function incomingReport(date: string) {
  const token = (await integrationSettings()).teamviewer_token;
  if (!token) return "Token missing";
  const start = Date.parse(date + "T00:00:00+05:30");
  const end = Date.parse(addDays(date, 1) + "T00:00:00+05:30") - 1;
  const params = new URLSearchParams({
    from_date: new Date(start).toISOString(),
    to_date: new Date(end).toISOString(),
  });
  try {
    const r = await fetch(
      "https://webapi.teamviewer.com/api/v1/reports/devices?" + params,
      {
        headers: { authorization: "Bearer " + token },
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      },
    );
    if (r.status === 403)
      return "Incoming reports denied (403). Check the TeamViewer licence, reporting policy and token permissions.";
    if (!r.ok) return "Incoming reports unavailable (" + r.status + ")";
    const data = await r.json();
    if (!Array.isArray(data.records))
      return "Incoming report format unavailable";
    return (
      "Incoming connection records for this date: " +
      (data.records.length + Number(data.records_remaining || 0))
    );
  } catch {
    return "Incoming connection check unavailable";
  }
}
