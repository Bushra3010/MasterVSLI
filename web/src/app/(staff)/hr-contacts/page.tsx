import { Plus } from "lucide-react";
import Link from "@/components/link";
import type { ReactNode } from "react";
import { CheckField, FormActions, FormGrid, FormGroup, FormSection, RecordHeader, SelectField, TextAreaField, TextField } from "@/components/form-sections";
import { FormTabs, type FormTab } from "@/components/form-tabs";
import { Badge, ModuleTabs, PageHeader } from "@/components/ui";
import { Flash } from "@/components/student360";
import { nowMs } from "@/lib/calendar";
import { todayISO } from "@/lib/format";
import { createHrRepo } from "@/lib/hr";
import { getRepo } from "@/lib/server";
import { getStore, isAdmin, requireStaff } from "@/lib/session";
import { createHrDriveRepo } from "@/lib/hr-drives";
import {
  HIRING_STATUSES,
  HR_SOURCES,
  CONTACT_MODES,
  RELATIONSHIP_STATUSES,
  relationshipTone,
  type Drive,
  type DriveResponse,
  type HrCall,
  type HrContact,
  type HrHistory,
  type HrRequirement,
  type Staff,
  type StudentApplication,
} from "@/lib/types";
import { saveRowAction } from "../crm-actions";
import { addHrAction } from "./actions";
import { Database, HR_TABS, HrProfile, type HCtx } from "./tabs";
import { activities, companyProfile, drives as drivesTab, feedback as feedbackTab, interest, placements, reports } from "./tabs2";
import { refAdd, refAlumni, refBulk, refCompanies, refCreateDrive, refDashboard, refDatabase, refFollowups, refRelations, refReminders, refReports, refSettings } from "./tabs3";

export const metadata = { title: "HR management" };

/** The menu, in the ERP 360 reference order. */
const TABS: [string, string][] = [
  ["dashboard", "Dashboard"], ["database", "HR Database"], ["companies", "Companies"], ["add", "Add HR"], ["bulk", "Bulk Import"],
  ["relations", "Staff Relations"], ["followups", "Follow-ups"], ["requirements", "Hiring Requirements"], ["drives", "Upcoming Drives"],
  ["create-drive", "Create Drive"], ["interest", "Profile Sharing"], ["placements", "Placement History"], ["reminders", "Reminders"],
  ["reports", "Reports"], ["alumni", "Alumni"], ["feedback", "HR Feedback"], ["settings", "Settings"],
];
/** Sections that left the menu but keep working at their old URLs. */
const UNLISTED = ["pipeline", "activities"];
/** The older per-HR page used these tab names. */
const ALIAS: Record<string, string> = { overview: "database", history: "database", calls: "database", opps: "database", notes: "database", edit: "database" };

/** Every section's body, by tab key. `database` is handled in the page (add / profile / edit sub-views). */
const VIEWS: Record<string, (c: HCtx) => ReactNode> = {
  dashboard: (c) => <>{refDashboard(c)}{HR_TABS.dashboard(c)}</>,
  companies: (c) => <div className="space-y-5">{refCompanies(c)}{companyProfile(c)}</div>,
  add: refAdd,
  bulk: () => refBulk(),
  relations: refRelations,
  followups: refFollowups,
  requirements: HR_TABS.requirements,
  drives: drivesTab,
  "create-drive": refCreateDrive,
  interest,
  placements,
  reminders: (c) => <div className="space-y-5">{refReminders(c)}{HR_TABS.reminders(c)}</div>,
  reports: (c) => <div className="space-y-5">{refReports(c)}{reports(c)}</div>,
  alumni: refAlumni,
  feedback: feedbackTab,
  settings: refSettings,
  pipeline: HR_TABS.pipeline,
  activities,
};

export default async function HrContactsPage({ searchParams }: PageProps<"/hr-contacts">) {
  const sp = await searchParams;
  const raw = typeof sp.tab === "string" ? ALIAS[sp.tab] ?? sp.tab : "dashboard";
  const tab = TABS.some(([k]) => k === raw) || UNLISTED.includes(raw) ? raw : "dashboard";
  const session = await requireStaff();
  const repo = await getRepo();
  const db = await getStore();

  const [contacts, history, calls, drives, staff] = await Promise.all([
    repo.list<HrContact>("hr_contacts", { order: { column: "full_name" } }),
    repo.list<HrHistory>("hr_company_history", { order: { column: "from_date", ascending: false } }),
    repo.list<HrCall>("hr_calls", { order: { column: "call_date", ascending: false } }),
    repo.drives(),
    repo.staff(),
  ]);
  const dr = createHrDriveRepo(db);
  const [acts, reqs, tasks, subs, feedbackRows, responses, apps, students] = await Promise.all([
    createHrRepo(db).activities(),
    db.select<HrRequirement>("hr_requirements", { order: { column: "created_at", ascending: false } }),
    dr.tasks(),
    dr.submissions(),
    dr.feedback(),
    db.select<DriveResponse>("drive_responses"),
    db.select<StudentApplication>("student_applications"),
    repo.students({ status: "all" }),
  ]);

  const me = (await repo.staffForUser(session.userId, session.email))?.full_name ?? session.name;
  const c: HCtx = {
    sp, admin: isAdmin(session), me, now: nowMs(), today: todayISO(),
    contacts, history, calls, acts, reqs, drives: drives as Drive[], staff: staff as Staff[],
    tasks, subs, feedback: feedbackRows, responses, apps, students,
  };

  const adding = sp.add === "1";
  const selected = typeof sp.id === "string" ? contacts.find((h) => h.id === sp.id) : undefined;

  return (
    <>
      <PageHeader
        title="HR Management 360°"
        subtitle="HR database with permanent IDs, relationship pipeline, employment history, company-wise current and previous HRs, staff relationships and hiring requirements."
        actions={<Link href="/hr-contacts?tab=add" className="btn-primary"><Plus size={15} /> Add HR</Link>}
        tabs={<ModuleTabs label="HR management sections" items={TABS.map(([k, l]) => ({ href: `/hr-contacts?tab=${k}`, label: l, active: tab === k }))} />}
      />
      <Flash sp={sp} />

      {tab === "database" ? (
        adding ? <AddHrForm staff={staff as Staff[]} />
          : selected ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <Link href="/hr-contacts?tab=database" className="text-[13px] text-brand hover:underline">← Back to the HR database</Link>
                <span className="flex gap-2">
                  <Link href={`/hr-contacts/${selected.id}`} className="btn-ghost">Open HR record</Link>
                  <Link href={`/hr-contacts?tab=database&id=${selected.id}&edit=1`} className="btn-ghost">Edit</Link>
                </span>
              </div>
              {sp.edit === "1" ? <EditHrForm hr={selected} staff={staff as Staff[]} /> : <HrProfile c={c} hr={selected} />}
            </div>
          ) : <div className="space-y-5">{refDatabase(c)}<Database c={c} hideSearch /></div>
      ) : VIEWS[tab]?.(c)}
    </>
  );
}

/** The labelled HR fields shared by the add and edit forms, as section tabs; `hr` pre-fills them. */
function hrTabs({ hr, staff }: { hr?: HrContact; staff: Staff[] }): FormTab[] {
  const active = staff.filter((s) => s.active !== false);
  const f = (k: keyof HrContact) => (hr ? ((hr[k] as string) ?? "") : undefined);
  const staffOpts = active.map((s) => <option key={s.id}>{s.full_name}</option>);
  return [
    {
      id: "personal",
      label: "Personal Information",
      content: (
        <FormGroup title="Personal information" first>
          <FormGrid cols={3}>
            <TextField label="Full name" name="full_name" value={f("full_name")} required />
            <TextField label="Designation" name="designation" value={f("designation")} />
            <TextField label="Department" name="department" value={f("department")} />
            <TextField label="Location" name="city" value={f("city")} />
            <TextField label="Joining date" name="joined_on" type="date" value={f("joined_on")} max={todayISO()} />
          </FormGrid>
        </FormGroup>
      ),
    },
    {
      id: "company",
      label: "Company Information",
      content: (
        <FormGroup title="Company information" first>
          <FormGrid cols={3}>
            <TextField label="Current company" name="current_company" value={f("current_company")} />
            <TextField label="Previous company" name="previous_company" value={f("previous_company")} />
            <TextField label="Company type" name="company_type" value={f("company_type")} />
          </FormGrid>
        </FormGroup>
      ),
    },
    {
      id: "contact",
      label: "Contact Details",
      content: (
        <FormGroup title="Contact details" first>
          <FormGrid cols={3}>
            <TextField label="Mobile number" name="phone" value={f("phone")} />
            <TextField label="Official email" name="email" value={f("email")} />
            <TextField label="Personal email" name="personal_email" value={f("personal_email")} />
            <TextField label="LinkedIn profile" name="linkedin" value={f("linkedin")} />
            <SelectField label="Preferred contact" name="preferred_contact" value={f("preferred_contact")} blank>
              {CONTACT_MODES.map(([, l]) => <option key={l}>{l}</option>)}
            </SelectField>
          </FormGrid>
        </FormGroup>
      ),
    },
    {
      id: "relationship",
      label: "Relationship & Ownership",
      content: (
        <FormGroup title="Relationship & ownership" first>
          <FormGrid cols={3}>
            <SelectField label="Contact source" name="source" value={f("source")} blank options={Object.entries(HR_SOURCES)} />
            <TextField label="Introduced by" name="introduced_by" value={f("introduced_by")} />
            <SelectField label="Assigned staff" name="assigned_to" value={f("assigned_to")} blank="Unassigned">{staffOpts}</SelectField>
            <SelectField label="Alternative staff" name="alt_assigned_to" value={f("alt_assigned_to")} blank>{staffOpts}</SelectField>
            <SelectField label="Relationship status" name="relationship_status" value={f("relationship_status")} options={RELATIONSHIP_STATUSES} />
            <SelectField label="Hiring status" name="hiring_status" value={f("hiring_status")} options={HIRING_STATUSES} />
          </FormGrid>
        </FormGroup>
      ),
    },
  ];
}

/** §4 Individual HR registration. Duplicates are refused unless the user ticks the override. */
function AddHrForm({ staff }: { staff: Staff[] }) {
  return (
    <form action={addHrAction}>
      <FormSection title="HR registration" note="A permanent HR ID is issued on save. Mobile, email and LinkedIn are checked against every HR on file, including the companies they used to work at.">
        <FormTabs
          tabs={[
            ...hrTabs({ staff }),
            {
              id: "notes",
              label: "Notes",
              content: (
                <FormGroup title="Notes" first>
                  <FormGrid cols={3}>
                    <TextAreaField label="Reference / hiring insight" name="reference_note" rows={3} placeholder="How do we know this HR? Past hiring, batches, references…" />
                    <div className="col-span-full"><CheckField label="Add anyway even if an HR with these details already exists" name="confirm_duplicate" value="1" inline /></div>
                  </FormGrid>
                </FormGroup>
              ),
            },
          ]}
        />
        <FormActions>
          <Link href="/hr-contacts?tab=database" className="btn-ghost">Cancel</Link>
          <button className="btn-primary">Add HR</button>
        </FormActions>
      </FormSection>
    </form>
  );
}

/** Edit an HR already on file. The permanent HR ID and employment history are not editable here. */
function EditHrForm({ hr, staff }: { hr: HrContact; staff: Staff[] }) {
  const f = (k: keyof HrContact) => (hr[k] as string) ?? "";
  return (
    <>
      <RecordHeader
        name={hr.full_name}
        code={hr.hr_code ?? "—"}
        status={<Badge tone={relationshipTone(hr.relationship_status)}>{RELATIONSHIP_STATUSES.find(([k]) => k === hr.relationship_status)?.[1] ?? "New"}</Badge>}
      />
      <form action={saveRowAction.bind(null, "hr_contacts")}>
        <input type="hidden" name="id" value={hr.id} />
        <input type="hidden" name="hr_code" value={f("hr_code")} />
        <input type="hidden" name="stage" value={f("stage")} />
        <input type="hidden" name="reference_note" value={f("reference_note")} />
        <FormSection title={`Edit ${hr.full_name}`} note={`${hr.hr_code} · changing the current company here does not create a history entry — use “Record a company change” on the profile for that.`}>
          <FormTabs tabs={hrTabs({ hr, staff })} />
          <FormActions>
            <Link href={`/hr-contacts?tab=database&id=${hr.id}`} className="btn-ghost">Cancel</Link>
            <button className="btn-primary">Save changes</button>
          </FormActions>
        </FormSection>
      </form>
    </>
  );
}
