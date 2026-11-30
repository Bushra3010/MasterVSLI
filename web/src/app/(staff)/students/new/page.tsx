import { PageHeader } from "@/components/ui";
import { getRepo } from "@/lib/server";
import { getSession, isSuperAdmin } from "@/lib/session";
import type { Branch, Client, College, Lead } from "@/lib/types";
import { AdmissionForm, type AdmissionDefaults } from "./admission-form";

export const metadata = { title: "New admission" };

export default async function NewStudentPage({ searchParams }: PageProps<"/students/new">) {
  const sp = await searchParams;
  const repo = await getRepo();
  const [courses, batches, vendors, enquiries] = await Promise.all([repo.courses(), repo.batches(), repo.vendors(), repo.enquiries()]);
  const e = typeof sp.enquiry === "string" ? enquiries.find((x) => x.id === sp.enquiry) : undefined;
  const lead = typeof sp.lead === "string" ? await repo.one<Lead>("leads", sp.lead) : null;
  const [branches, colleges, clients] = await Promise.all([repo.list<Branch>("branches"), repo.list<College>("colleges", { order: { column: "name" } }), repo.list<Client>("clients", { order: { column: "name" } })]);
  const { createProfileRepo } = await import("@/lib/profile");
  const { getStore } = await import("@/lib/session");
  const [options, me, staff] = await Promise.all([createProfileRepo(await getStore()).options(), getSession(), repo.staff()]);
  const meStaff = await repo.staffForUser(me?.userId, me?.email);
  const defaults: AdmissionDefaults = lead
    ? {
        lead_id: lead.id, full_name: lead.full_name, email: lead.email ?? undefined, phone: lead.phone ?? undefined, city: lead.city ?? undefined, course_code: lead.course_code ?? undefined, source: lead.source,
        // Filled in on the lead's "Admission Conversion" tab.
        category: (["normal", "college", "corporate"] as const).find((c) => c === sp.category),
        admission_date: typeof sp.joining === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.joining) ? sp.joining : undefined,
        total_fee: typeof sp.fee === "string" && Number(sp.fee) > 0 ? Number(sp.fee) : undefined,
        counsellor_id: typeof sp.by === "string" ? staff.find((x) => x.full_name === sp.by)?.id : undefined,
      }
    : e
      ? { enquiry_id: e.id, full_name: e.full_name, email: e.email ?? undefined, phone: e.phone ?? undefined, city: e.city ?? undefined, course_code: e.course_code ?? undefined, source: "Website" }
      : {};
  return (
    <>
      <PageHeader title="Student Management 360°" subtitle="New admission · creates the student, fee split, installments and all access channels in one step." />
      <AdmissionForm courses={courses} batches={batches} vendors={vendors} defaults={defaults} branches={branches} colleges={colleges} clients={clients} kacha={isSuperAdmin(me)} designations={options.designation} canRemove={me?.role === "super_admin" || me?.role === "admin"} hrStaff={staff} meStaffId={meStaff?.id} />
    </>
  );
}
