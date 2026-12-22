import { cleanOptions, profileOptions } from "./options";
import { accessRows, applyRequestDecision, groupLinks, officeRemovalQueue } from "./model";
import { trainingPath } from "./training";
import { photoLinks, termsLinks } from "./terms";
import "server-only";
import { loadFiles } from "./files";
import { loadCatalog, type Write } from "./catalog";
import { loadLinks } from "./links";
import {
  admissionChanges,
  courseTerms,
  profileChanges,
  educationForm,
} from "./profile-sync";
import { approvePayment } from "@/lib/fees";
import type { Session } from "@/lib/session";

import { getSession, getServiceStore, getStore } from "@/lib/session";
import { getRepo } from "@/lib/server";
import { holdStudent, releaseStudent } from "@/lib/student-rules";
import { deviceHeld } from "@/lib/device-held";
import { supabaseAdmin } from "@/lib/supabase/clients";
import { addMonths, todayISO } from "@/lib/format";
import type {
  Student,
  Education,
  Batch,
  Course,
  Payment,
  AttendanceRecord,
} from "@/lib/types";
import { confidential, empty, studentView, applyStudent, instituteHistory, type Row } from "./model";

type Version = { revision: number; payload: Row };
const memory = globalThis as typeof globalThis & { erpWorkspace?: Version };
export async function read(demo: boolean): Promise<Version> {
  if (demo)
    return structuredClone(memory.erpWorkspace ?? { revision: 0, payload: {} });
  const { data, error } = await supabaseAdmin()
    .from("erp_workspace")
    .select("revision,payload")
    .eq("id", 1)
    .single();
  if (error) throw new Error("Apply the ERP workspace migration first");
  return data;
}
/** Demo only: stores the payload if nobody saved in between. */
export function saveDemo(revision: number, payload: Row) {
  if ((memory.erpWorkspace?.revision ?? 0) !== revision) return false;
  memory.erpWorkspace = structuredClone({ revision: revision + 1, payload });
  return true;
}
async function persist(
  user: Session,
  revision: number,
  payload: Row,
  changes: Write[],
  files: Row[],
  transitions: { record: Student; hold: boolean }[],
) {
  if (user.demo) {
    if ((memory.erpWorkspace?.revision ?? 0) !== revision) return false;
    const db = getServiceStore();
    for (const { table, values, where, conflict } of changes) {
      if (
        table === "payment_submissions" &&
        where &&
        values.status === "approved"
      ) {
        const result = await approvePayment(db, user, where.id);
        if (!result.ok) throw Error(result.message);
      } else if (conflict) await db.upsert(table, [values], conflict);
      else if (where) await db.update(table, where, values);
      else await db.insert(table, [values]);
    }
    for (const op of files) {
      if (op.action === "upload") {
        await db.insert("student_documents", [
          {
            id: op.id,
            student_id: op.student_id,
            kind: op.kind,
            storage_path: op.path,
            verified: false,
            uploaded_at: new Date().toISOString(),
          },
        ]);
        if (op.kind === "resume")
          await db.insert("student_resumes", [
            {
              student_id: op.student_id,
              document_id: op.id,
              title: op.title,
              domain: op.domain,
              version: op.version || "v1",
            },
          ]);
      } else if (op.action === "verify")
        await db.update(
          "student_documents",
          { id: op.id, student_id: op.student_id },
          { verified: true },
        );
      else if (op.action === "issue")
        await db.insert("issued_letters", [
          {
            id: op.id,
            student_id: op.student_id,
            serial_no: op.serial,
            template: op.template,
            data: op.data,
            revoked: false,
            issued_at: new Date().toISOString(),
          },
        ]);
    }
    const repo = await getRepo();
    for (const { record, hold } of transitions) {
      if (hold)
        await holdStudent(
          repo,
          record,
          "admin",
          "Student placed on hold",
          user.name,
        );
      else await releaseStudent(repo, record, "Reactivated by " + user.name);
    }
    memory.erpWorkspace = structuredClone({ revision: revision + 1, payload });
    return true;
  }
  const statusChanges = transitions.map(({ record, hold }) => ({
    table: "lifecycle",
    where: { id: record.id },
    values: {
      status: hold ? "on_hold" : "active",
      reason: hold ? "Student placed on hold" : "Reactivated by " + user.name,
      hold: {
        kind: "admin",
        reason: "Student placed on hold",
        on: new Date().toISOString(),
        by: user.name,
      },
    },
  }));
  const { data, error } = await supabaseAdmin().rpc(
    files.length ? "save_erp_workspace_files" : "save_erp_workspace",
    {
      ...(files.length ? { p_files: files } : {}),
      p_revision: revision,
      p_payload: payload,
      p_changes: [...changes, ...statusChanges],
    },
  );
  if (error) throw error;
  return data === true;
}
/** `links` adds the private picture links, which only a page being opened needs. */
export async function workspace(links = true) {
  const user = await getSession();
  if (!user || user.role === "college") return null;
  const student = user.role === "student",
    id = user.studentId;
  if (student && (!id || (await deviceHeld(id)))) return null;
  const db = student ? getServiceStore() : await getStore();
  const filter = student ? { eq: { student_id: id! } } : {};
  const [
    { revision, payload },
    students,
    courses,
    batches,
    education,
    payments,
    attendance,
    access,
    masterOptions,
    colleges,
  ] = await Promise.all([
    read(user.demo),
    db.select<Student>("students", student ? { eq: { id: id! } } : {}),
    db.select<Course>("courses"),
    db.select<Batch>("batches"),
    db.select<Education>("student_education", filter),
    db.select<Payment>("payments", filter),
    db.select<AttendanceRecord>("attendance_records", filter),
    db.select<Row>("student_access", filter),
    db.select<Row>("master_options", {order:{column:"sort"}}),
    db.select<Row>("colleges"),
  ]);
  if (student && !students.length) return null;
  const d: Row = { ...empty(), basicVideos: [], ...payload };
  const base: Row[] = students.map((s) => ({
    accessRows: accessRows({ id: s.id, Email: s.email }, access),
    "Hold reason": s.extra?.hold?.reason || "",
    lockedResumes: (s.extra as Row | undefined)?.locked_resumes || [],
    lifecycle:
      s.status === "on_hold"
        ? "On hold"
        : s.status === "completed"
          ? "Completed"
          : "Active",
    "Native place": s.native_place || "",
    District: s.extra?.native_district || s.address?.district || "",
    Nationality: s.nationality || "",
    Languages: s.languages?.join(", ") || "",
    "Blood group": s.blood_group || "",
    "Placement status": s.extra?.placement?.status || "",
    "Placed company": s.extra?.placement?.company || "",
    pg: {
      "Staying in PG": s.extra?.pg?.stay || "",
      "PG name": s.extra?.pg?.name || "",
      "Owner name": s.extra?.pg?.owner || "",
      "Owner mobile": s.extra?.pg?.phone || "",
      "Owner alternate mobile": s.extra?.pg?.alt || "",
    },
    family: ["Father", "Mother"].map((Relationship) => ({
      Relationship,
      Name:
        Relationship === "Father"
          ? s.family?.father_name
          : s.family?.mother_name,
      Mobile:
        Relationship === "Father"
          ? s.family?.father_phone
          : s.family?.mother_phone,
      Occupation:
        Relationship === "Father"
          ? s.family?.father_occupation
          : s.family?.mother_occupation,
    })),
    id: s.id,
    Name: s.full_name,
    Enrolment: s.enrollment_no,
    Mobile: s.phone || "",
    "Mobile country code": s.extra?.phone_cc || "+91",
    Email: s.email || "",
    Course: courses.find((c) => c.id === s.course_id)?.name || "",
    Batch: batches.find((b) => b.id === s.batch_id)?.name || "",
    Type: s.category || "",
    Status: s.status === "on_hold" ? "On Hold" : s.status,
    Joining: s.admission_date,
    ...courseTerms(
      s,
      courses.find((c) => c.id === s.course_id),
    ),
    Fee: s.total_fee,
    Location: s.address?.city || "",
    State: s.address?.state || "",
    Address: s.address?.line || "",
    Gender: s.gender || "",
    LinkedIn: s.linkedin || "",
    Company: s.professional?.company || "",
    "Date of birth": s.dob || "",
    "Alternate mobile": s.alt_phone || "",
    "Alternate email": s.alt_email || "",
    "Marital status": s.marital_status || "",
    "Training mode":
      s.training_mode?.replace(/^./, (c) => c.toUpperCase()) || "",
    locked: !!s.profile_verified_at,
    education: education
      .filter((e) => e.student_id === s.id)
      .map(educationForm),
    attendanceRows: ["Biometric", "Zoom", "TeamViewer"].map((Source) => {
      const sessions = attendance.filter(
        (a) => a.student_id === s.id && a.source === Source.toLowerCase(),
      );
      return {
        Source,
        Sessions: sessions.length,
        Attended: sessions.length,
        Hours: Number(
          (
            sessions.reduce((sum, a) => sum + (a.duration_minutes || 0), 0) / 60
          ).toFixed(2),
        ),
      };
    }),
    // One row per day and source, from the first in to the last out.
    dailyAttendance: [
      ...Map.groupBy(
        attendance.filter((a) => a.student_id === s.id),
        (a) => a.session_date + "|" + a.source,
      ).values(),
    ].map((day) => {
      const ins = day.map((a) => a.check_in).filter(Boolean).sort();
      const outs = day.map((a) => a.check_out).filter(Boolean).sort();
      return {
        Date: day[0].session_date,
        Source: day[0].source,
        In: ins[0] ?? null,
        Out: outs.length === day.length ? outs[outs.length - 1] : null,
        Hours: day.reduce((n, a) => n + (a.duration_minutes ?? 0), 0) / 60,
        Sessions: day.length,
        Status: "Present",
      };
    }),
  }));
  d.masters.Course = [
    ...new Set([...courses.map((c) => c.name), ...(d.masters.Course || [])]),
  ];
  const overrides: Row[] = d.students;
  // Taken from every saved profile before a student's view is cut down to their own record.
  const history = instituteHistory(overrides);
  const ids = new Set(base.map((x) => x.id));
  d.students = base.map((s) => {
    const extra = overrides.find((x) => x.id === s.id) ?? {};
    const ed: Row[] = extra.education ?? [];
    const known = new Set(s.education.map((e: Row) => e.id));
    return {
      ...s,
      ...extra,
      Enrolment: s.Enrolment,
      Status: s.Status,
      Fee: s.Fee,
      Joining: s.Joining,
      lockedResumes: s.lockedResumes,
      // "hybrid" and "Hybrid" are the same choice.
      "Training mode": String(
        extra["Training mode"] || s["Training mode"] || "",
      ).replace(/^./, (c) => c.toUpperCase()),
      "Mobile country code": s["Mobile country code"],
      validityEnd: s.validityEnd,
      "Course duration": s["Course duration"],
      "Mandatory months": s["Mandatory months"],
      "Complementary months": s["Complementary months"],
      "Renewed months": s["Renewed months"],
      "Validity months": s["Validity months"],
      accessRows: accessRows({ ...s, ...extra }, access),
      dailyAttendance: s.dailyAttendance,
      attendanceSessions: undefined,
      attendanceImportCompleteThrough: undefined,
      education: [
        ...s.education.map((e: Row) => ({
          ...ed.find((r) => r.id === e.id),
          ...e,
        })),
        ...ed.filter((e) => !known.has(e.id) && !e.synced),
      ],
      ...(s.Status === "On Hold" ? { lifecycle: "On hold" } : {}),
    };
  });
  const paid = payments.map((p, i) => ({
    id: p.id,
    sid: p.student_id,
    No: i + 1,
    Amount: p.amount,
    Mode: p.mode,
    Date: p.paid_at.slice(0, 10),
    Status: "Approved",
    UTR: p.reference,
  }));
  d.payments = [...paid, ...d.payments];
  d.mvReactivation = d.mvReactivation.map((r: Row) =>
    ids.has(r.sid) &&
    !d.students.some((s: Row) => s.id === r.sid && s.Status === "On Hold")
      ? { ...r, Status: "Closed" }
      : r,
  );
  const role = {
    super_admin: "Super Admin",
    admin: "Admin",
    staff: "Staff",
    student: "Student",
  }[user.role];
  const today = todayISO();
  const [saveCatalog, saveLinks] = await Promise.all([
    loadCatalog(db, role, d),
    loadLinks(db, user, d, courses),
  ]);
  const counts = new Map<string, number>();
  for (const payment of d.payments) {
    payment.No = (counts.get(payment.sid) ?? 0) + 1;
    counts.set(payment.sid, payment.No);
  }
  const priorRequests = new Map<string, Row>(
    d.requests.map((r: Row) => [r.id, r]),
  );
  const saveFiles = await loadFiles(db, user, d);
  const originals = new Map<string, Row>(
    d.students.map((s: Row) => [s.id, structuredClone(s)]),
  );
  const view = student ? studentView(d, d.students[0], today) : { ...d };
  view.groupLinks = groupLinks(payload.groupLinks);
  view.instituteHistory = history;
  const catalog=profileOptions(payload.profileOptions,masterOptions,colleges,payload.profileOptionsRemoved);
  view.profileOptions=catalog.choices;
  view.masters={...view.masters};
  for(const [field,values] of Object.entries(catalog.lists))
    view.masters[field]=[...new Set([...values,...(view.masters[field]||[])])];
  // Only public institution details are shared across accounts.
  view.profileInstitutes=catalog.institutes;
  if (!student && user.role !== "super_admin") {
    view.audit = [];
    view.vendors = [];
    // Vendor bank and UPI details are for Super Admin only.
    delete view.vendorMeta;
  }
  if (role === "Staff") {
    for (const k of [
      "payments",
      "certificates",
      "requests",
      "portalItems",
      "mvDailyAttendance",
      "mvPlacementReports",
      "mvReactivation",
      "mvHistory",
      "mvComplimentary",
    ])
      view[k] = d[k].filter((x: Row) => ids.has(x.sid));
    view.registers = { ...d.registers, Tenant: [], "Staff & Payroll": [] };
    delete view.tenant360;
    view.globalDirectory = {};
  }
  if (role !== "Super Admin" && !student)
    view.portalItems = view.portalItems.filter((x: Row) => !confidential(x));
  if (links) {
    view.termsImages = await termsLinks(d.termsImages || [], user.demo);
    await photoLinks(view.students, user.demo);
  }
  // Sign only resources visible to this session. Never persist a signed link.
  const paths = (view.basicVideos || [])
    .map((v: Row) => trainingPath(v.mediaKey))
    .filter(Boolean);
  if (!user.demo && paths.length) {
    const { data, error } = await supabaseAdmin()
      .storage.from("student-docs")
      .createSignedUrls(paths, 3600);
    if (error) throw error;
    view.trainingLinks = Object.fromEntries(
      (data || [])
        .filter((x) => x.path && x.signedUrl)
        .map((x) => [x.path!.slice(9), x.signedUrl]),
    );
  }
  async function save(input: Row) {
    const changes: Write[] = [];
    const transitions: { record: Student; hold: boolean }[] = [];
    if (
      !input ||
      ![
        "students",
        "mvContent",
        "mvReactivation",
        "payments",
        "requests",
        "portalItems",
        "mvPlacementReports",
      ].every((k) => Array.isArray(input[k]))
    )
      return false;
    if (student) {
      if (input.students.length !== 1 || input.students[0]?.id !== id)
        return false;
      applyStudent(d, d.students[0], input, today);
    } else {
      if (
        input.students.some((s: Row) => !ids.has(s.id)) ||
        new Set(input.students.map((s: Row) => s.id)).size !== ids.size
      )
        return false;
      if (role === "Staff") {
        for (const k of [
          "payments",
          "certificates",
          "requests",
          "portalItems",
          "mvDailyAttendance",
          "mvPlacementReports",
          "mvReactivation",
          "mvHistory",
          "mvComplimentary",
        ]) {
          input[k] = [
            ...input[k].filter((x: Row) => ids.has(x.sid)),
            ...d[k].filter((x: Row) => !ids.has(x.sid)),
          ];
        }
        for (const k of ["Tenant", "Staff & Payroll"])
          input.registers[k] = d.registers[k] ?? [];
        input.globalDirectory = d.globalDirectory;
        input.tenant360 = d.tenant360;
      }
      if (role !== "Super Admin") {
        // These are not shown to other office users, so their saves must not drop or add any.
        input.portalItems = [
          ...input.portalItems.filter((x: Row) => !confidential(x)),
          ...d.portalItems.filter(confidential),
        ];
        for (const r of d.mvContent) {
          const changed = input.mvContent.find((x: Row) => x.id === r.id);
          if (!changed || changed.removed !== r.removed) return false;
          changed.progress = r.progress;
        }
        input.audit = d.audit;
        input.vendors = d.vendors;
        input.vendorMeta = d.vendorMeta;
        const queue = officeRemovalQueue(d.mvDeleteQueue ?? [], input, role);
        if (!queue) return false;
        input.mvDeleteQueue = queue;
        input.mvRequiredActivities = d.mvRequiredActivities;
        // Office users may submit a request. Only Super Admin can decide it.
        const requests = [...d.mvComplimentary];
        for (const r of input.mvComplimentary ?? []) {
          if (requests.some((q) => q.id === r.id)) continue;
          if (
            !ids.has(r.sid) ||
            typeof r.id !== "string" ||
            !/^[\w-]+$/.test(r.id) ||
            r.Status !== "Pending" ||
            !Number.isInteger(r.months) ||
            r.months < 1 ||
            r.months > 6 ||
            requests.some(
              (q) =>
                q.sid === r.sid && ["Pending", "Approved"].includes(q.Status),
            )
          )
            return false;
          requests.push({
            id: r.id,
            sid: r.sid,
            months: r.months,
            Status: "Pending",
            by: role,
            at: new Date().toISOString(),
          });
        }
        input.mvComplimentary = requests;
      }
      for (const record of students) {
        const prev = d.students.find((x: Row) => x.id === record.id);
        const next = input.students.find((x: Row) => x.id === record.id);
        if (!next || prev.lifecycle === next.lifecycle) continue;
        if (
          role === "Staff" ||
          (role !== "Super Admin" &&
            [prev.lifecycle, next.lifecycle].includes("Terminated"))
        )
          return false;
        if (next.lifecycle === "On hold" && record.status === "active")
          transitions.push({ record, hold: true });
        if (next.lifecycle === "Active" && record.status === "on_hold") {
          if (record.extra?.hold && record.extra.hold.kind !== "admin")
            return false;
          transitions.push({ record, hold: false });
        }
      }
      for (const key of Object.keys(input)) {
        if (
          ![
            "__proto__",
            "constructor",
            "prototype",
            "demoMode",
            "trainingLinks",
            "profileOptions",
            "profileOptionsRemoved",
            "profileInstitutes",
            "admissionCourses",
            "courseBatches",
          ].includes(key)
        )
          d[key] = input[key];
      }
      // Keep only valid WhatsApp invite links; a cleared link stays cleared.
      d.groupLinks = groupLinks(input.groupLinks);
      // Admins manage dropdown options from the dropdown itself.
      if (role !== "Staff") {
        const options = cleanOptions(input.profileOptions),
          removed = cleanOptions(input.profileOptionsRemoved ?? {}, 0);
        if (options && removed) {
          d.profileOptions = { ...d.profileOptions, ...options };
          d.profileOptionsRemoved = removed;
        }
      }
    }
    saveLinks(d, changes);
    if (!student) {
      for (const r of d.requests) {
        const prior = priorRequests.get(r.id);
        if (
          prior &&
          ["Pending", "In progress"].includes(prior.Status) &&
          ["Approved", "Rejected"].includes(r.Status)
        )
          applyRequestDecision(d, prior, r);
      }
      saveCatalog(d, changes);
      for (const a of d.mvDailyAttendance) {
        if (
          !ids.has(a.sid) ||
          !["Biometric", "Zoom", "TeamViewer"].includes(a.Source) ||
          !(Number(a.Hours) > 0 && Number(a.Hours) <= 24) ||
          a.Date > today
        )
          continue;
        if (
          !attendance.some(
            (x) =>
              x.student_id === a.sid &&
              x.session_date === a.Date &&
              x.source === a.Source.toLowerCase(),
          )
        )
          changes.push({
            table: "attendance_records",
            values: {
              student_id: a.sid,
              session_date: a.Date,
              source: a.Source.toLowerCase(),
              duration_minutes: Math.round(60 * a.Hours),
              external_ref: "workspace",
            },
          });
      }
      d.mvDailyAttendance = d.mvDailyAttendance.filter(
        (r: Row) => !ids.has(r.sid),
      );
    }
    for (const s of d.students) {
      const record = students.find((x) => x.id === s.id);
      if (!record) continue;
      const original = originals.get(s.id)!;
      const admission =
        user!.role === "admin" || user!.role === "super_admin"
          ? admissionChanges(record, original, s, courses, batches, addMonths)
          : {};
      profileChanges(
        record,
        original,
        s,
        education,
        changes,
        user!.role === "admin" || user!.role === "super_admin",
        admission,
      );
      if (admission.course_id) delete s.Course;
      if (admission.batch_id || s.Batch === "") delete s.Batch;
      if (admission.training_mode) delete s["Training mode"];
      for (const k of [
        "Mobile country code",
        "validityEnd",
        "Course duration",
        "Mandatory months",
        "Complementary months",
        "Renewed months",
        "Validity months",
        "Fee",
        "Status",
        "dailyAttendance",
        "attendanceSessions",
        "attendanceImportCompleteThrough",
        "Joining",
        "Hold reason",
      ])
        delete s[k];
    }
    const { files, clean } = await saveFiles(d);
    // Keep ERP-owned values fresh on subsequent reads.
    d.students = d.students.map((s: Row) => {
      const original = base.find((x) => x.id === s.id);
      if (!original) return s;
      return Object.fromEntries(
        Object.entries(s).filter(
          ([k, v]) =>
            k === "id" || JSON.stringify(original[k]) !== JSON.stringify(v),
        ),
      );
    });
    d.payments = d.payments.filter(
      (p: Row) => !paid.some((x) => x.id === p.id),
    );
    d.students.push(...overrides.filter((x) => !ids.has(x.id)));
    try {
      const success = await persist(
        user!,
        revision,
        d,
        changes,
        files,
        transitions,
      );
      if (!success) await clean();
      return success;
    } catch (error) {
      // A transport failure can occur after commit. Only remove files whose
      // metadata is confirmed absent by a subsequent service read.
      if (files.length) {
        const uploaded = files
          .filter((f) => f.action === "upload")
          .map((f) => f.id);
        if (
          uploaded.length &&
          !(
            await getServiceStore().select("student_documents", {
              in: { id: uploaded },
            })
          ).length
        )
          await clean();
      }
      throw error;
    }
  }
  if (!student) {
    view.admissionCourses = courses.map((c) => c.name).sort();
    view.courseBatches = courses.map((c) => ({
      course: c.name,
      fee: Number(c.fee) || 0,
      batches: batches.filter((b) => b.course_id === c.id).map((b) => b.name),
    }));
  }
  view.demoMode = user.demo;
  return { view, role, revision, save };
}

export async function portalChoices(demo:boolean){
  const [{payload},colleges]=await Promise.all([read(demo),getServiceStore().select<Row>("colleges")]);
  return profileOptions(payload.profileOptions,[],colleges,payload.profileOptionsRemoved);
}
