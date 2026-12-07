import { Lock } from "lucide-react";
import { Badge, Card, PageHeader, StatusBadge } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import Link from "@/components/link";
import { getServiceRepo, getStudentReadRepo } from "@/lib/server";
import { getServiceStore, requireStudent } from "@/lib/session";
import { createStudent360Repo } from "@/lib/student360";
import { placementGateFor } from "@/lib/student-rules";
import { answerDriveAction, respondAction } from "../actions";
import { DriveAnswer } from "./drive-answer";

export const metadata = { title: "Placement drives" };

const MESSAGES: Record<string, string> = {
  blocked: "Placement applications are blocked for your account. Please contact the admin office.",
  terms: "Accept the Placement Terms & Conditions first (Placement Agreement in the menu).",
  closed: "That drive is no longer accepting answers.",
  placed: "You are already placed, so further placement drives are closed for you.",
  fees: "Placement opens once the required share of your course fee is paid. Please clear the dues.",
};

export default async function PortalDrives({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const s = await requireStudent();
  const p = await (await getStudentReadRepo()).profile(s.studentId);
  // Placed, on hold, fee below the unlock %, or terms not accepted → no drives (see lib/student-rules).
  const gate = await placementGateFor(getServiceRepo(), getServiceStore(), s.studentId);
  const agreed = gate?.reason !== "terms";
  const placed = gate?.placed ?? null;
  const allowed = Boolean(gate?.open);
  const drives = allowed ? (await getServiceRepo().drives()).filter((d) => d.status !== "closed") : [];
  const mine = new Map(p?.responses.map((r) => [r.drive_id, r]) ?? []);
  const resumes = allowed ? await createStudent360Repo(getServiceStore()).resumes(s.studentId) : [];
  const def = resumes.find((r) => r.is_default)?.id ?? resumes[0]?.id;
  // Name · domain · version · date added (+ default), so two similar resumes can be told apart.
  const resumeLabel = (x: (typeof resumes)[number]) =>
    [x.title, x.domain, x.version, fmtDate(x.created_at)].filter(Boolean).join(" · ") + (x.is_default ? " (default)" : "");

  return (
    <>
      <PageHeader title="Placement Drives" subtitle="Tell us if you want to be considered — your “Yes” goes straight to the placement team's sheet." />
      {sp.saved === "yes" && <div role="status" className="mb-4 rounded-[5px] border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">Saved — you&apos;re marked as interested and shared with the placement team.</div>}
      {sp.saved === "no" && <div role="status" className="mb-4 rounded-[5px] border border-line bg-slate-50 p-3 text-sm">Saved — you&apos;re marked as not interested in that drive.</div>}
      {typeof sp.error === "string" && MESSAGES[sp.error] && <div role="alert" className="mb-4 rounded-[5px] border border-red-200 bg-red-50 p-3 text-sm text-red-800">{MESSAGES[sp.error]}</div>}
      {placed ? (
        <div className="flex items-center gap-3 rounded-[9px] border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-800">
          <Lock size={18} />
          <span>Placement completed — congratulations, you are placed at <b>{placed}</b>. Further placement drives are closed for your account.</span>
        </div>
      ) : !allowed ? (
        <div className="flex items-center gap-3 rounded-[9px] border border-red-200 bg-red-50 p-5 text-sm text-red-800">
          <Lock size={18} />
          {agreed ? gate?.message || "Placement applications are blocked for your account. Please contact the admin office." : <span>Your placement profile is not active yet. <Link href="/portal/agreement" className="font-medium underline">Accept the Placement Terms &amp; Conditions</Link> to apply for drives.</span>}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {drives.map((d) => {
            const r = mine.get(d.id);
            return (
              <div key={d.id} id={`drive-${d.id}`} className="scroll-mt-24">
              <Card title={d.company} actions={<StatusBadge status={d.status} />}>
                <div className="font-medium">{d.job_role}</div>
                <div className="mt-1 text-sm text-muted">{[d.location, d.drive_date && fmtDate(d.drive_date), d.interview_mode].filter(Boolean).join(" · ")}</div>
                <div className="mt-1 text-sm">CTC: {d.ctc ?? "—"}</div>
                <div className="mt-1 text-xs text-muted">Eligibility: {d.eligibility ?? "—"}</div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {d.status === "open" ? (
                    <DriveAnswer
                      driveId={d.id}
                      save={answerDriveAction}
                      yes={respondAction.bind(null, d.id, "yes")}
                      no={respondAction.bind(null, d.id, "no")}
                      current={r?.response === "yes" || r?.response === "no" ? r.response : undefined}
                      resumes={resumes.map((x) => ({ id: x.id, label: resumeLabel(x) }))}
                      resumeId={r?.resume_id ?? def}
                    />
                  ) : (
                    <Badge tone="blue">Opens soon</Badge>
                  )}
                </div>
                {r?.response === "yes" && (
                  <div className="mt-3 text-xs text-muted">
                    Stage: <b>{r.stage ?? "Applied"}</b> · {r.synced_to_sheet ? "Shared with placement team" : "Waiting to sync"}
                    {r.resume_id && <> · Resume: <b>{(() => { const x = resumes.find((y) => y.id === r.resume_id); return x ? resumeLabel(x) : "—"; })()}</b></>}
                  </div>
                )}
                {d.status === "open" && !resumes.length && <div className="mt-2 text-[11px] text-muted"><Link href="/portal/resumes" className="underline">Add a resume</Link> to choose which one is sent.</div>}
              </Card>
              </div>
            );
          })}
          {!drives.length && <p className="text-sm text-muted">No drives right now.</p>}
        </div>
      )}
    </>
  );
}
