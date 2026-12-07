import Link from "@/components/link";
import { UploadForm } from "@/components/documents-card";
import { Badge, Card, PageHeader } from "@/components/ui";
import { DOC_KINDS, docFileName } from "@/lib/types";
import { portalStageUploadAction, portalUploadAction } from "../actions";
import { fmtDate } from "@/lib/format";
import { templateMeta } from "@/lib/letters";
import { getStudentReadRepo } from "@/lib/server";
import { requireStudent } from "@/lib/session";

export const metadata = { title: "My documents" };

export default async function PortalDocuments() {
  const s = await requireStudent();
  const p = await (await getStudentReadRepo()).profile(s.studentId);
  const PROFILE_KINDS = ["photo", "id_proof", "address_proof", "payment_proof"];
  const mine = (p?.documents ?? []).filter((d) => !PROFILE_KINDS.includes(d.kind));
  return (
    <>
      <PageHeader title="My Documents" subtitle="Letters issued by the institute, and the files you upload for verification." />
      <Card bodyClass="p-0">
        <table className="table">
          <thead><tr><th>Document</th><th>Serial no.</th><th>Issued</th><th></th></tr></thead>
          <tbody>
            {p?.letters.map((l) => (
              <tr key={l.id}>
                <td>{templateMeta(l.template)?.title}</td>
                <td className="font-mono text-xs">{l.serial_no}</td>
                <td>{fmtDate(l.issued_at)}</td>
                <td><Link href={`/portal/documents/${l.serial_no}`} className="text-navy underline">View / download</Link></td>
              </tr>
            ))}
            {!p?.letters.length && <tr><td colSpan={4} className="text-center text-muted">Nothing issued yet</td></tr>}
          </tbody>
        </table>
      </Card>

      {/* Photo, ID proof and address proof are uploaded in My Profile (Personal Information); payment screenshots in Fees. */}
      <Card title="My uploads" className="mt-5 max-w-2xl">
        <ul className="space-y-2 text-sm">
          {mine.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0">
                <a href={`/api/documents/${d.id}`} target="_blank" className="font-medium text-navy hover:text-brand">{DOC_KINDS[d.kind] ?? d.kind}</a>
                <span className="block truncate text-xs text-muted">{docFileName(d.storage_path)}</span>
              </span>
              <Badge tone={d.verified ? "green" : "amber"}>{d.verified ? "Verified" : "Awaiting verification"}</Badge>
            </li>
          ))}
          {!mine.length && <li className="text-muted">Upload your resumes and certificates here.</li>}
        </ul>
        <p className="mt-3 text-[12px] text-muted">Your photo and ID proof are in <Link href="/portal/profile" className="font-medium text-navy underline">My Profile</Link>.</p>
        <UploadForm action={portalUploadAction} stage={portalStageUploadAction} kinds={["resume", "certificate"]} />
      </Card>
    </>
  );
}
