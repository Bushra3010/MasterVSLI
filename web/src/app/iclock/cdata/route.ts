import { allowedDevice, noteDevice, parseAttlog, text } from "@/lib/integrations/adms";
import { recordPunches } from "@/lib/integrations/attendance-import";
import { getServiceRepo } from "@/lib/server";
import { getServiceStore } from "@/lib/session";

/** Biometric machine handshake: tells the machine to send attendance logs in real time. */
export async function GET(req: Request) {
  const sn = new URL(req.url).searchParams.get("SN") ?? "";
  const ok = await allowedDevice(sn);
  await noteDevice(sn, ok);
  if (!ok) return text("Device not allowed", 403);
  return text(
    [`GET OPTION FROM: ${sn}`, "ATTLOGStamp=None", "OPERLOGStamp=9999", "ATTPHOTOStamp=None", "ErrorDelay=60", "Delay=30", "TransTimes=00:00;14:05", "TransInterval=1",
      "TransFlag=TransData AttLog", "TimeZone=5.5", "Realtime=1", "Encrypt=None"].join("\n"),
  );
}

/** Biometric machine upload: ATTLOG punches become attendance; anything else is acknowledged. */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const sn = url.searchParams.get("SN") ?? "";
  const table = (url.searchParams.get("table") ?? "").toUpperCase();
  const body = await req.text();
  if (!(await allowedDevice(sn))) {
    await noteDevice(sn, false);
    return text("Device not allowed", 403);
  }
  if (table !== "ATTLOG") return text("OK");
  const punches = parseAttlog(body, sn);
  if (punches.length) await recordPunches(getServiceStore(), getServiceRepo(), punches);
  await noteDevice(sn, true, punches.length);
  return text(`OK: ${punches.length}`);
}
