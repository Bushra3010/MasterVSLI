// OpenNext copies .env.local into its Worker fallback module. Keep private
// settings in Wrangler bindings so they can rotate without rebuilding.
import { writeFileSync } from "node:fs";

const file = new URL("../.open-next/cloudflare/next-env.mjs", import.meta.url);
const env = await import(file.href);
const modes = ["production", "development", "test"];
const output = modes.map((mode) => {
  const entries = Object.entries(env[mode]).filter(([key]) =>
    key.startsWith("NEXT_PUBLIC_"),
  );
  return `export const ${mode} = ${JSON.stringify(Object.fromEntries(entries))};\n`;
});
writeFileSync(file, output.join(""));
if (
  !env.production.NEXT_PUBLIC_SUPABASE_URL ||
  !env.production.NEXT_PUBLIC_SUPABASE_ANON_KEY
) {
  throw new Error("Missing public Supabase configuration for the ERP Worker");
}
