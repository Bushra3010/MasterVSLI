"use client";

import { PageError } from "@/components/page-error";

export default function StaffError(props: { error: unknown; retry: () => void }) {
  return <PageError {...props} />;
}
