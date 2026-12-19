import Link from "@/components/link";

/** No email box here: the reset link is asked for from the sign-in form, for the email typed there. */
export function ForgotForm({ expired }: { expired?: boolean }) {
  return (
    <div className="space-y-4">
      {expired && <p className="rounded-md bg-amber-50 p-3 text-xs text-amber-900">That reset link has expired or was already used.</p>}
      <p className="text-sm text-muted">
        On the sign-in page, type your email and press <b>Forgot password?</b> The link to set a new password goes only to that account&apos;s own email, works once and expires in 1 hour.
      </p>
      <Link href="/login" className="btn-primary block w-full text-center">Back to sign in</Link>
    </div>
  );
}
