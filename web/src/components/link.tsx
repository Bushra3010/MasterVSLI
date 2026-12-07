import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * next/link with background prefetching off. Every visible link used to preload its page on the server; on the
 * Cloudflare free plan those preloads used up the CPU allowance (pages failed with 503) and several at once raced to
 * renew the login cookie (users were signed out). Pages now load only when clicked. Pass prefetch to opt back in.
 */
export default function Link({ prefetch = false, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
