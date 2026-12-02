import { allowedDevice, text } from "@/lib/integrations/adms";

/** Biometric machine polling for commands: none to send. */
export async function GET(req: Request) {
  return (await allowedDevice(new URL(req.url).searchParams.get("SN") ?? "")) ? text("OK") : text("Device not allowed", 403);
}
