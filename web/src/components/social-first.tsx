import Link from "@/components/link";
import { SOCIAL_LINKS } from "@/lib/social";

/** Shown instead of a terms form until the student has followed every official MasterVLSI social page. */
export function SocialFirst({ opened = 0 }: { opened?: number }) {
  return (
    <div className="rounded-[9px] border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-semibold">Step 1 first: follow MasterVLSI on social media</p>
      <p className="mt-1">Admission and enrollment continue only after you follow and subscribe to all {SOCIAL_LINKS.length} official MasterVLSI pages ({SOCIAL_LINKS.map((l) => l.label).join(", ")}). {opened ? `${opened} of ${SOCIAL_LINKS.length} opened so far.` : ""}</p>
      <Link href="/portal/profile" className="btn-primary mt-3 inline-flex">Follow our pages →</Link>
    </div>
  );
}
