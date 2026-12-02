import { text } from "@/lib/integrations/adms";

/** Biometric machine reporting command results: acknowledged. */
export async function POST() {
  return text("OK");
}
