"use client";
import { useFormStatus } from "react-dom";

export function SyncButton({ enabled }: { enabled: boolean }) {
  const { pending } = useFormStatus();
  return <button className="btn-primary mt-2" disabled={!enabled || pending}>
    {pending ? "Importing…" : "Sync attendance only"}
  </button>;
}
