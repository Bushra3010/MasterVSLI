import "server-only";
import { addDays, addMonths, daysBetween, todayISO } from "./format";
import type { Store } from "./store/types";
import { createCrmRepo } from "./repo-crm";
import type {
  AccessEvent,
  AccessRow,
  Allocation,
  AttendanceInput,
  AttendanceRecord,
  AttendanceSource,
  Batch,
  Channel,
  Course,
  DashboardStats,
  Drive,
  DriveResponse,
  DriveResponseValue,
  DriveStatus,
  Education,
  FinanceEntry,
  Installment,
  LabSystem,
  LeaveRequest,
  MessageRow,
  PayrollRow,
  PaymentRequest,
  ProfileRow,
  StaffTask,
  AdmissionEnquiry,
  Role,
  StaffAttendance,
  StaffAttStatus,
  Letter,
  LetterTemplate,
  NewDriveInput,
  NewStudentInput,
  NotificationRow,
  Payment,
  Staff,
  Student,
  StudentListItem,
  StudentProfile,
  StudentStatus,
  StudentDocument,
  Vendor,
} from "./types";
import { SINGLE_DOC_KINDS } from "./types";

const WINDOW_DAYS = 30;
export const IRREGULAR_THRESHOLD = 75;
const emptySources = (): Record<AttendanceSource, number> => ({ zoom: 0, teamviewer: 0, biometric: 0, manual: 0 });

/** Attendance % over the last 30 days: distinct days present ÷ distinct class days held. */
function attendancePct(records: AttendanceRecord[]) {
  const since = addDays(todayISO(), -WINDOW_DAYS);
  const recent = records.filter((r) => r.session_date >= since);
  const classDays = new Set(recent.map((r) => r.session_date)).size || 1;
  const byStudent = new Map<string, Set<string>>();
  for (const r of recent) {
    if (!byStudent.has(r.student_id)) byStudent.set(r.student_id, new Set());
    byStudent.get(r.student_id)!.add(r.session_date);
  }
  return (studentId: string) => Math.round((1000 * (byStudent.get(studentId)?.size ?? 0)) / classDays) / 10;
}

/** The students row for a new admission (shared by the admission form and the Zoom import). */
function newStudentRow(input: NewStudentInput, course: Course | undefined, enrollmentNo: string): Partial<Student> {
  return {
    enrollment_no: enrollmentNo,
    status: "active",
    full_name: input.full_name,
    email: input.email || null,
    phone: input.phone || null,
    gender: input.gender || null,
    dob: input.dob || null,
    course_id: input.course_id,
    batch_id: input.batch_id || null,
    training_mode: input.training_mode,
    admission_date: input.admission_date,
    // The catalogue's optional period is only granted by the office later.
    validity_end: course ? addMonths(input.admission_date, course.duration_months) : null,
    extra: {
      ...(course ? { validity_months: course.duration_months, complementary_months: 0 } : {}),
      ...(input.phone_cc ? { phone_cc: input.phone_cc } : {}),
    },
    total_fee: input.total_fee,
    payment_plan: String(Math.max(1, ...input.allocations.filter((a) => a.amount > 0).map((a) => a.installments))),
    lead_source: input.lead_source || null,
    referred_by: input.referred_by || null,
    address: { city: input.city, state: input.state },
    family: {},
    spouse: {},
    emergency: {},
    professional: {},
    placement_consent: true,
    placement_eligible: false,
    category: input.category ?? "normal",
    branch_id: input.branch_id || null,
    college_id: input.college_id || null,
    client_id: input.client_id || null,
  };
}

export function createRepo(db: Store) {
  const recentAttendance = () =>
    db.select<AttendanceRecord>("attendance_records", { gte: { session_date: addDays(todayISO(), -WINDOW_DAYS) } });

  const repo = {
    mode: db.kind,
    ...createCrmRepo(db),

    courses: () => db.select<Course>("courses", { order: { column: "code" } }),
    batches: () => db.select<Batch>("batches", { order: { column: "name" } }),
    vendors: () => db.select<Vendor>("vendors", { order: { column: "name" } }),
    staff: () => db.select<Staff>("staff", { order: { column: "employee_code" } }),

    async students(filter: { q?: string; status?: StudentStatus | "all"; batch?: string } = {}): Promise<StudentListItem[]> {
      const [students, courses, batches, att, inst] = await Promise.all([
        db.select<Student>("students", { order: { column: "enrollment_no" } }),
        repo.courses(),
        repo.batches(),
        recentAttendance(),
        db.select<Installment>("installments"),
      ]);
      const pct = attendancePct(att);
      const today = todayISO();
      const q = filter.q?.trim().toLowerCase();
      // One pass over the installments, not one per student: with thousands of rows the old way ran out of time.
      const paidBy = new Map<string, number>();
      for (const i of inst) paidBy.set(i.student_id, (paidBy.get(i.student_id) ?? 0) + Number(i.paid_amount));
      const courseName = new Map(courses.map((c) => [c.id, c.name]));
      const batchName = new Map(batches.map((b) => [b.id, b.name]));
      return students
        .filter((s) => !filter.status || filter.status === "all" || s.status === filter.status)
        .filter((s) => !filter.batch || s.batch_id === filter.batch)
        .filter((s) => !q || [s.full_name, s.enrollment_no, s.email, s.phone].some((v) => v?.toLowerCase().includes(q)))
        .map((s) => {
          const paid = paidBy.get(s.id) ?? 0;
          return {
            ...s,
            course_name: s.course_id ? courseName.get(s.course_id) : undefined,
            batch_name: s.batch_id ? batchName.get(s.batch_id) : undefined,
            attendance_pct: pct(s.id),
            paid,
            balance: Number(s.total_fee) - paid,
            days_left: s.validity_end ? daysBetween(today, s.validity_end) : null,
          };
        });
    },

    async dashboard(): Promise<DashboardStats> {
      const [list, drives, responses, att] = await Promise.all([
        repo.students(),
        db.select<Drive>("placement_drives"),
        db.select<DriveResponse>("drive_responses", { eq: { response: "yes" } }),
        recentAttendance(),
      ]);
      const lastClassDay = att.reduce((m, r) => (r.session_date > m ? r.session_date : m), "");
      const by = emptySources();
      for (const r of att) by[r.source]++;
      const active = list.filter((s) => s.status === "active");
      return {
        total: list.length,
        active: active.length,
        on_hold: list.filter((s) => s.status === "on_hold").length,
        expired: list.filter((s) => s.status === "expired").length,
        expiring_month: list.filter((s) => s.days_left !== null && s.days_left >= 0 && s.days_left <= 30 && s.status !== "expired").length,
        pending_fees: list.reduce((a, s) => a + Math.max(0, s.balance), 0),
        collected: list.reduce((a, s) => a + s.paid, 0),
        open_drives: drives.filter((d) => d.status === "open").length,
        interested: responses.length,
        // present on the most recent class day (today, if classes ran today)
        today_present: new Set(att.filter((r) => r.session_date === lastClassDay).map((r) => r.student_id)).size,
        attendance_by_source: by,
        irregular: active.filter((s) => s.attendance_pct < IRREGULAR_THRESHOLD).length,
      };
    },

    async profile(id: string, opts: { kacha?: boolean } = {}): Promise<StudentProfile | null> {
      const [student] = await db.select<Student>("students", { eq: { id } });
      if (!student) return null;
      const [courses, batches, vendors, education, access, events, allocationsAll, installmentsAll, paymentsAll, responses, drives, letters, documents, att, allAtt] =
        await Promise.all([
          repo.courses(),
          repo.batches(),
          repo.vendors(),
          db.select<Education>("student_education", { eq: { student_id: id } }),
          db.select<AccessRow>("student_access", { eq: { student_id: id } }),
          db.select<AccessEvent>("access_events", { eq: { student_id: id }, order: { column: "created_at", ascending: false } }),
          db.select<Allocation>("fee_allocations", { eq: { student_id: id } }),
          db.select<Installment>("installments", { eq: { student_id: id }, order: { column: "due_date" } }),
          db.select<Payment>("payments", { eq: { student_id: id }, order: { column: "paid_at", ascending: false } }),
          db.select<DriveResponse>("drive_responses", { eq: { student_id: id } }),
          db.select<Drive>("placement_drives"),
          db.select<Letter>("issued_letters", { eq: { student_id: id } }),
          db.select<StudentDocument>("student_documents", { eq: { student_id: id }, order: { column: "uploaded_at", ascending: false } }),
          db.select<AttendanceRecord>("attendance_records", { eq: { student_id: id }, order: { column: "session_date", ascending: false } }),
          recentAttendance(),
        ]);
      let allocations = allocationsAll, installments = installmentsAll, payments = paymentsAll;
      const bySource = emptySources();
      for (const r of att) bySource[r.source]++;
      if (!opts.kacha) {
        const hidden = new Set(allocationsAll.filter((a) => a.account === "kacha").map((a) => a.id));
        allocations = allocationsAll.filter((a) => !hidden.has(a.id));
        installments = installmentsAll.filter((i) => !hidden.has(i.allocation_id));
        const keepInst = new Set(installments.map((i) => i.id));
        payments = paymentsAll.filter((p) => keepInst.has(p.installment_id));
      }
      const paid = installments.reduce((a, i) => a + Number(i.paid_amount), 0);
      const visibleTotal = allocations.length && allocations.length < allocationsAll.length ? allocations.reduce((a, x) => a + Number(x.amount), 0) : Number(student.total_fee);
      return {
        student,
        course: courses.find((c) => c.id === student.course_id),
        batch: batches.find((b) => b.id === student.batch_id),
        education,
        access,
        events,
        allocations: allocations.map((a) => ({ ...a, vendor: vendors.find((v) => v.id === a.vendor_id)! })),
        installments: installments.map((i) => ({ ...i, sub_vendor: vendors.find((v) => v.id === i.sub_vendor_id) })),
        payments,
        responses: responses
          .map((r) => ({ ...r, drive: drives.find((d) => d.id === r.drive_id)! }))
          .filter((r) => r.drive),
        letters,
        documents,
        attendance: { pct: attendancePct(allAtt)(id), bySource, recent: att.slice(0, 15) },
        fee: {
          total: visibleTotal,
          paid,
          balance: visibleTotal - paid,
          next_due: installments.find((i) => i.status !== "paid")?.due_date ?? null,
        },
      };
    },

    async createStudent(input: NewStudentInput): Promise<Student> {
      // Independent reads and writes run together: each database round trip from the server costs time.
      const [[course], existing] = await Promise.all([
        db.select<Course>("courses", { eq: { id: input.course_id } }),
        db.select<Student>("students", { order: { column: "enrollment_no", ascending: false }, limit: 1 }),
      ]);
      const lastNo = Number(existing[0]?.enrollment_no?.replace(/\D/g, "") || "2026000");
      const [student] = await db.insert<Student>("students", [newStudentRow(input, course, `MVL${lastNo + 1}`)]);
      const addAllocation = async (a: NewStudentInput["allocations"][number]) => {
        const [alloc] = await db.insert<Allocation>("fee_allocations", [{ student_id: student.id, vendor_id: a.vendor_id, amount: a.amount, account: a.account ?? "paka" }]);
        const n = Math.max(1, a.installments);
        const per = Math.round(a.amount / n);
        await db.insert<Installment>(
          "installments",
          Array.from({ length: n }, (_, k) => ({
            allocation_id: alloc.id,
            student_id: student.id,
            sub_vendor_id: a.sub_vendor_id || null,
            seq: k + 1,
            due_date: addDays(input.admission_date, 30 * k),
            amount: k === n - 1 ? a.amount - per * (n - 1) : per,
            paid_amount: 0,
            status: "pending" as const,
          })),
        );
      };
      await Promise.all([
        ...input.allocations.filter((x) => x.amount > 0).map(addAllocation),
        input.email ? db.update<AccessRow>("student_access", { student_id: student.id, channel: "zoom" }, { external_ref: input.email }) : null,
        db.update<AccessRow>("student_access", { student_id: student.id, channel: "biometric" }, { external_ref: student.enrollment_no }),
      ]);
      return student;
    },

    /**
     * Many admissions in one go (Zoom import): one insert for all students, then their Zoom email and biometric code
     * under Access. No fee plan — the office adds fees on each profile later.
     */
    async createStudentsBulk(inputs: NewStudentInput[]): Promise<Student[]> {
      if (!inputs.length) return [];
      const [courses, existing] = await Promise.all([
        db.select<Course>("courses"),
        db.select<Student>("students", { order: { column: "enrollment_no", ascending: false }, limit: 1 }),
      ]);
      const lastNo = Number(existing[0]?.enrollment_no?.replace(/\D/g, "") || "2026000");
      const students = await db.insert<Student>("students", inputs.map((i, k) => newStudentRow(i, courses.find((c) => c.id === i.course_id), `MVL${lastNo + 1 + k}`)));
      await db.upsert<AccessRow>("student_access", students.flatMap((s) => [
        ...(s.email ? [{ student_id: s.id, channel: "zoom" as const, enabled: true, external_ref: s.email }] : []),
        { student_id: s.id, channel: "biometric" as const, enabled: true, external_ref: s.enrollment_no },
      ]), "student_id,channel");
      return students;
    },

    setStatus: (id: string, status: StudentStatus, reason?: string) =>
      db.rpc<void>("set_student_status", { p_student: id, p_status: status, p_reason: reason ?? null }),

    setChannel: (id: string, channel: Channel, enabled: boolean) =>
      db.update<AccessRow>("student_access", { student_id: id, channel }, { enabled }),

    async renew(id: string, months: number) {
      const [s] = await db.select<Student>("students", { eq: { id } });
      if (!s) return;
      const base = s.validity_end && s.validity_end > todayISO() ? s.validity_end : todayISO();
      await db.update<Student>("students", { id }, { validity_end: addMonths(base, months), extra: { ...(s.extra ?? {}), renewed_months: Number(s.extra?.renewed_months ?? 0) + months } });
      await repo.setStatus(id, "active", `Renewed for ${months} months`);
    },

    accessOverview: () => db.select<AccessRow>("student_access"),
    accessEvents: () => db.select<AccessEvent>("access_events", { order: { column: "created_at", ascending: false }, limit: 30 }),

    attendance: (from: string, to: string) =>
      db.select<AttendanceRecord>("attendance_records", {
        gte: { session_date: from },
        lte: { session_date: to },
        order: { column: "session_date", ascending: false },
      }),

    /** Resolve an external identity (zoom email, biometric code, teamviewer id, enrollment no) to a student. */
    async findByRef(channel: Channel, ref: string): Promise<Student | null> {
      const rows = await db.select<AccessRow>("student_access", { eq: { channel, external_ref: ref } });
      const id = rows[0]?.student_id;
      if (id) return (await db.select<Student>("students", { eq: { id } }))[0] ?? null;
      const byEnroll = await db.select<Student>("students", { eq: { enrollment_no: ref } });
      if (byEnroll[0]) return byEnroll[0];
      const byEmail = await db.select<Student>("students", { eq: { email: ref } });
      return byEmail[0] ?? null;
    },

    /** Central sync point for all three attendance channels. Blocked channels are rejected. */
    async recordAttendance(input: AttendanceInput) {
      if (input.source !== "manual") {
        const [acc] = await db.select<AccessRow>("student_access", { eq: { student_id: input.student_id, channel: input.source } });
        if (acc && !acc.enabled) return { ok: false as const, reason: `${input.source} access is blocked for this student` };
      }
      try {
        await db.insert<AttendanceRecord>("attendance_records", [input]);
        return { ok: true as const };
      } catch (e) {
        if (String(e).includes("duplicate")) {
          await db.update<AttendanceRecord>(
            "attendance_records",
            { student_id: input.student_id, source: input.source, session_date: input.session_date, external_ref: input.external_ref ?? "" },
            { check_out: input.check_out, duration_minutes: input.duration_minutes },
          );
          return { ok: true as const, updated: true };
        }
        throw e;
      }
    },

    /** Fee ledger. account "paka" (default) hides Kacha rows; "kacha" returns only Kacha; "all" both. */
    async ledger(account: "paka" | "kacha" | "all" = "paka") {
      const [vendors, allAllocations, allInstallments, allPayments, students] = await Promise.all([
        repo.vendors(),
        db.select<Allocation>("fee_allocations"),
        db.select<Installment>("installments", { order: { column: "due_date" } }),
        db.select<Payment>("payments", { order: { column: "paid_at", ascending: false } }),
        db.select<Student>("students"),
      ]);
      const keep = (a?: Allocation) => account === "all" || (a?.account ?? "paka") === account;
      const allocations = allAllocations.filter(keep);
      const ids = new Set(allocations.map((a) => a.id));
      const installments = allInstallments.filter((i) => ids.has(i.allocation_id));
      const instIds = new Set(installments.map((i) => i.id));
      const payments = allPayments.filter((p) => instIds.has(p.installment_id));
      return { vendors, allocations, installments, payments, students };
    },

    async recordPayment(installment_id: string, amount: number, mode: string, reference?: string) {
      const [inst] = await db.select<Installment>("installments", { eq: { id: installment_id } });
      if (!inst) throw new Error("Installment not found");
      const [p] = await db.insert<Payment>("payments", [{ installment_id, student_id: inst.student_id, amount, mode, reference: reference || null, paid_at: new Date().toISOString() }]);
      await repo.rebalanceInstallments(inst.student_id);
      return p as Payment | undefined;
    },

    /**
     * Spreads what a student has paid over their installments, so paying more in one installment and less in another
     * doesn't leave an installment "due" while the student is ahead. Payments stay as recorded (receipts unchanged);
     * only each installment's paid amount / status is worked out again:
     *  1. each vendor's payments fill that vendor's installments, earliest due first;
     *  2. anything left over fills the other vendors' unpaid installments, earliest due first;
     *  3. money beyond the whole fee stays on the installment it was paid against.
     */
    async rebalanceInstallments(student_id: string) {
      const [insts, pays] = await Promise.all([
        db.select<Installment>("installments", { eq: { student_id } }),
        db.select<Payment>("payments", { eq: { student_id } }),
      ]);
      if (!insts.length) return;
      const r2 = (n: number) => Math.round(n * 100) / 100;
      const order = (a: Installment, b: Installment) => a.due_date.localeCompare(b.due_date) || a.seq - b.seq || a.allocation_id.localeCompare(b.allocation_id);
      const allocOf = new Map(insts.map((i) => [i.id, i.allocation_id]));
      const paidBy = new Map<string, number>();
      let orphan = 0;
      for (const p of pays) {
        const a = allocOf.get(p.installment_id);
        if (a) paidBy.set(a, (paidBy.get(a) ?? 0) + Number(p.amount)); else orphan += Number(p.amount);
      }
      const fill = new Map(insts.map((i) => [i.id, 0]));
      let spare = orphan;
      for (const alloc of new Set(insts.map((i) => i.allocation_id))) {
        let left = paidBy.get(alloc) ?? 0;
        for (const i of insts.filter((x) => x.allocation_id === alloc).sort(order)) {
          const take = Math.min(left, Number(i.amount));
          fill.set(i.id, take);
          left = r2(left - take);
        }
        spare += left;
      }
      for (const i of [...insts].sort(order)) {
        if (spare <= 0) break;
        const take = Math.min(spare, Number(i.amount) - fill.get(i.id)!);
        if (take > 0) { fill.set(i.id, fill.get(i.id)! + take); spare = r2(spare - take); }
      }
      if (spare > 0) {
        // More than the whole fee: keep the extra on the installment of the latest payment.
        const last = [...pays].sort((a, b) => b.paid_at.localeCompare(a.paid_at)).find((p) => fill.has(p.installment_id)) ;
        const target = last?.installment_id ?? [...insts].sort(order).at(-1)!.id;
        fill.set(target, fill.get(target)! + spare);
      }
      for (const i of insts) {
        const paid = r2(fill.get(i.id)!);
        const status = paid >= Number(i.amount) ? "paid" : paid > 0 ? "partial" : "pending";
        if (r2(Number(i.paid_amount)) !== paid || i.status !== status) await db.update<Installment>("installments", { id: i.id }, { paid_amount: paid, status });
      }
    },

    drives: () => db.select<Drive>("placement_drives", { order: { column: "drive_date" } }),
    async createDrive(input: NewDriveInput) {
      const [d] = await db.insert<Drive>("placement_drives", [input]);
      return d;
    },
    setDriveStatus: (id: string, status: DriveStatus) => db.update<Drive>("placement_drives", { id }, { status }),
    responses: (driveId?: string) => db.select<DriveResponse>("drive_responses", driveId ? { eq: { drive_id: driveId } } : {}),
    async respond(drive_id: string, student_id: string, response: DriveResponseValue) {
      const [prev] = await db.select<DriveResponse>("drive_responses", { eq: { drive_id, student_id } });
      await db.upsert<DriveResponse>(
        "drive_responses",
        [{
          drive_id,
          student_id,
          response,
          // keep an existing stage when re-confirming "yes"; a fresh "yes" starts at Applied
          stage: response === "yes" ? (prev?.response === "yes" ? prev.stage ?? "Applied" : "Applied") : null,
          // a changed answer must be re-exported to the sheet
          synced_to_sheet: prev?.response === response ? prev.synced_to_sheet : false,
          updated_at: new Date().toISOString(),
        }],
        "drive_id,student_id",
      );
    },
    async markSynced(drive_id: string, studentIds: string[]) {
      const now = new Date().toISOString();
      for (const student_id of studentIds)
        await db.update<DriveResponse>("drive_responses", { drive_id, student_id }, { synced_to_sheet: true, synced_at: now });
    },
    setStage: (drive_id: string, student_id: string, stage: string) =>
      db.update<DriveResponse>("drive_responses", { drive_id, student_id }, { stage }),

    letters: () => db.select<Letter>("issued_letters", { order: { column: "issued_at", ascending: false } }),
    async letter(serial: string) {
      return (await db.select<Letter>("issued_letters", { eq: { serial_no: serial } }))[0] ?? null;
    },
    async issueLetter(template: LetterTemplate, target: { student_id?: string; staff_id?: string }, data: Record<string, string> = {}) {
      const year = new Date().getFullYear();
      const prefix = `MV-${LETTER_CODES[template]}-${year}-`;
      const all = await db.select<Letter>("issued_letters", { eq: { template } });
      // Next number after the highest used (not the count), so a removed letter can't cause a duplicate serial.
      const used = all.filter((l) => l.serial_no.startsWith(prefix)).map((l) => Number(l.serial_no.slice(prefix.length)) || 0);
      let n = Math.max(0, ...used) + 1;
      for (let attempt = 0; ; attempt++) {
        try {
          const [l] = await db.insert<Letter>("issued_letters", [
            { serial_no: prefix + String(n).padStart(4, "0"), template, student_id: target.student_id ?? null, staff_id: target.staff_id ?? null, data, revoked: false, issued_at: new Date().toISOString() },
          ]);
          return l;
        } catch (e) {
          // Two people generating at the same moment: take the next number once.
          if (attempt < 2 && /duplicate|unique/i.test(e instanceof Error ? e.message : "")) { n++; continue; }
          throw e;
        }
      }
    },

    // ---- profile editing --------------------------------------------------
    async updateStudent(id: string, patch: Partial<Student>) {
      await db.update<Student>("students", { id }, { ...patch, updated_at: new Date().toISOString() } as Partial<Student>);
    },
    async replaceEducation(student_id: string, rows: Omit<Education, "id" | "student_id">[]) {
      await db.remove("student_education", { student_id });
      const keep = rows.filter((r) => r.institution || r.board || r.stream || r.year_of_passing || r.score);
      if (keep.length) await db.insert<Education>("student_education", keep.map((r) => ({ ...r, student_id })));
    },
    async setExternalRefs(student_id: string, refs: Partial<Record<Channel, string | null>>) {
      // A biometric number belongs to one student only.
      const bio = refs.biometric?.trim().toLowerCase();
      if (bio) {
        const taken = (await db.select<AccessRow>("student_access", { eq: { channel: "biometric" } })).find((a) => a.student_id !== student_id && a.external_ref?.trim().toLowerCase() === bio);
        if (taken) throw new Error("This biometric number is already given to another student.");
      }
      for (const [channel, ref] of Object.entries(refs))
        await db.update<AccessRow>("student_access", { student_id, channel }, { external_ref: ref || null });
      // Earlier punches of this number now count for this student.
      if (bio) await import("./integrations/punches").then((m) => m.relinkPunches(db)).catch(() => null);
    },

    // ---- documents ----------------------------------------------------------
    async document(id: string) {
      return (await db.select<StudentDocument>("student_documents", { eq: { id } }))[0] ?? null;
    },
    async addDocument(student_id: string, kind: string, storage_path: string) {
      const [d] = await db.insert<StudentDocument>("student_documents", [
        { student_id, kind, storage_path, verified: false, uploaded_at: new Date().toISOString() },
      ]);
      // One photo, one ID proof and one address proof per student: the newest upload replaces the older ones
      // (their records and stored files are removed).
      if (SINGLE_DOC_KINDS.includes(kind)) {
        const older = (await db.select<StudentDocument>("student_documents", { eq: { student_id, kind } })).filter((x) => x.storage_path !== storage_path && x.id !== d?.id);
        for (const o of older) await db.remove("student_documents", { id: o.id });
        if (older.length) {
          const { deleteFile } = await import("./storage");
          await Promise.all(older.map((o) => deleteFile(o.storage_path).catch(() => null)));
        }
      }
      return d;
    },
    setDocumentVerified: (id: string, verified: boolean) => db.update<StudentDocument>("student_documents", { id }, { verified }),
    removeDocument: (id: string) => db.remove("student_documents", { id }),

    // ---- master data (settings) -------------------------------------------
    async saveCourse(c: Partial<Course> & { id?: string }) {
      if (c.id) await db.update<Course>("courses", { id: c.id }, c);
      else await db.insert<Course>("courses", [c]);
    },
    async saveBatch(b: Partial<Batch> & { id?: string }) {
      if (b.id) await db.update<Batch>("batches", { id: b.id }, b);
      else await db.insert<Batch>("batches", [b]);
    },
    async saveVendor(v: Partial<Vendor> & { id?: string }) {
      if (v.id) await db.update<Vendor>("vendors", { id: v.id }, v);
      else await db.insert<Vendor>("vendors", [v]);
    },
    async saveStaff(s: Partial<Staff> & { id?: string }) {
      if (s.id) await db.update<Staff>("staff", { id: s.id }, s);
      else await db.insert<Staff>("staff", [s]);
    },

    // ---- system / lab ----------------------------------------------------------
    labSystems: () => db.select<LabSystem>("lab_systems", { order: { column: "code" } }),
    async saveLabSystem(l: Partial<LabSystem> & { id?: string }) {
      if (l.id) await db.update<LabSystem>("lab_systems", { id: l.id }, l);
      else await db.insert<LabSystem>("lab_systems", [{ status: "available", ...l }]);
    },
    /** Adds a TeamViewer ID to a student's Access tab (students may have several devices, kept comma-separated). */
    async linkTeamViewerId(student_id: string, tvId: string) {
      const id = tvId.replace(/\D/g, "");
      if (id.length < 6) throw new Error("That is not a TeamViewer ID");
      // One ID belongs to one student: remove it from anyone else first.
      for (const a of await db.select<AccessRow>("student_access", { eq: { channel: "teamviewer" } })) {
        const ids = (a.external_ref ?? "").split(/[,;/]+/).map((x) => x.replace(/\D/g, "")).filter(Boolean);
        if (a.student_id !== student_id && ids.includes(id))
          await db.update<AccessRow>("student_access", { student_id: a.student_id, channel: "teamviewer" }, { external_ref: ids.filter((x) => x !== id).join(", ") || null });
      }
      const [mine] = await db.select<AccessRow>("student_access", { eq: { student_id, channel: "teamviewer" } });
      const ids = (mine?.external_ref ?? "").split(/[,;/]+/).map((x) => x.replace(/\D/g, "")).filter(Boolean);
      const next = [...new Set([...ids, id])].join(", ");
      if (mine) await db.update<AccessRow>("student_access", { student_id, channel: "teamviewer" }, { external_ref: next });
      else await db.upsert<AccessRow>("student_access", [{ student_id, channel: "teamviewer", enabled: true, external_ref: next } as AccessRow], "student_id,channel");
    },
    setLabStatus: (id: string, status: "available" | "maintenance") =>
      db.update<LabSystem>("lab_systems", { id }, { status, student_id: null, assigned_at: null }),
    removeLabSystem: (id: string) => db.remove("lab_systems", { id }),

    // ---- staff & HR ------------------------------------------------------------
    staffAttendance: (from: string, to: string) =>
      db.select<StaffAttendance>("staff_attendance", { gte: { att_date: from }, lte: { att_date: to } }),
    async markStaffAttendance(att_date: string, marks: { staff_id: string; status: StaffAttStatus }[]) {
      if (marks.length) await db.upsert<StaffAttendance>("staff_attendance", marks.map((m) => ({ ...m, att_date })), "staff_id,att_date");
    },
    leaveRequests: () => db.select<LeaveRequest>("leave_requests", { order: { column: "from_date", ascending: false } }),
    async addLeave(l: Omit<LeaveRequest, "id" | "status" | "created_at">) {
      await db.insert<LeaveRequest>("leave_requests", [{ ...l, status: "pending", created_at: new Date().toISOString() }]);
    },
    /** Approving a leave marks those days as "leave" in staff attendance. */
    async decideLeave(id: string, status: "approved" | "rejected") {
      const [l] = await db.select<LeaveRequest>("leave_requests", { eq: { id } });
      if (!l) return;
      await db.update<LeaveRequest>("leave_requests", { id }, { status });
      if (status === "approved")
        for (let d = l.from_date; d <= l.to_date; d = addDays(d, 1))
          await db.upsert<StaffAttendance>("staff_attendance", [{ staff_id: l.staff_id, att_date: d, status: "leave" }], "staff_id,att_date");
    },
    payroll: (month?: string) =>
      db.select<PayrollRow>("payroll", month ? { eq: { month } } : { order: { column: "month", ascending: false } }),
    /**
     * Payroll for a month: working days = Mon–Sat; absent days are unpaid, half days count ½,
     * approved leave is paid. Days with no mark count as present. Already-paid rows are kept.
     */
    async generatePayroll(month: string) {
      const first = `${month}-01`;
      const last = addDays(addMonths(first, 1), -1);
      let working = 0;
      for (let d = first; d <= last; d = addDays(d, 1)) if (new Date(d + "T00:00:00Z").getUTCDay() !== 0) working++;
      const [staff, att, existing] = await Promise.all([repo.staff(), repo.staffAttendance(first, last), repo.payroll(month)]);
      const rows: Partial<PayrollRow>[] = [];
      for (const s of staff) {
        if (existing.find((p) => p.staff_id === s.id && p.status === "paid")) continue;
        const mine = att.filter((a) => a.staff_id === s.id);
        const lost = mine.filter((a) => a.status === "absent").length + 0.5 * mine.filter((a) => a.status === "half_day").length;
        const gross = Number(s.monthly_salary ?? 0);
        const paid_days = Math.max(0, working - lost);
        const deductions = working ? Math.round((gross * lost) / working) : 0;
        rows.push({ staff_id: s.id, month, working_days: working, paid_days, gross, deductions, net: gross - deductions, status: "pending" });
      }
      if (rows.length) await db.upsert<PayrollRow>("payroll", rows, "staff_id,month");
      return rows.length;
    },
    async markPayrollPaid(id: string) {
      await db.update<PayrollRow>("payroll", { id }, { status: "paid", paid_at: new Date().toISOString() });
    },

    // ---- accounts & finance ----------------------------------------------------
    financeEntries: () => db.select<FinanceEntry>("finance_entries", { order: { column: "entry_date", ascending: false } }),
    async addFinanceEntry(e: Omit<FinanceEntry, "id" | "created_at">) {
      await db.insert<FinanceEntry>("finance_entries", [{ ...e, created_at: new Date().toISOString() }]);
    },
    removeFinanceEntry: (id: string) => db.remove("finance_entries", { id }),

    // ---- communication ---------------------------------------------------------
    messages: () => db.select<MessageRow>("messages", { order: { column: "created_at", ascending: false }, limit: 50 }),
    async logMessage(m: Omit<MessageRow, "id" | "created_at">) {
      await db.insert<MessageRow>("messages", [{ ...m, created_at: new Date().toISOString() }]);
    },

    // ---- staff self-service ------------------------------------------------------
    /** The staff record for a login: linked by user_id, else matched by email. */
    async staffForUser(userId?: string, email?: string) {
      const all = await repo.staff();
      return (
        all.find((s) => userId && s.user_id === userId) ??
        all.find((s) => email && s.email?.toLowerCase() === email.toLowerCase()) ??
        null
      );
    },
    tasks: (staff_id?: string) =>
      db.select<StaffTask>("staff_tasks", staff_id ? { eq: { staff_id }, order: { column: "created_at", ascending: false } } : { order: { column: "created_at", ascending: false } }),
    async addTask(t: { staff_id: string; title: string; due_date?: string | null }) {
      await db.insert<StaffTask>("staff_tasks", [{ ...t, done: false, created_at: new Date().toISOString() }]);
    },
    setTaskDone: (id: string, done: boolean) =>
      db.update<StaffTask>("staff_tasks", { id }, { done, done_at: done ? new Date().toISOString() : null }),
    removeTask: (id: string) => db.remove("staff_tasks", { id }),

    // ---- online payments ------------------------------------------------------------
    paymentRequests: (student_id?: string) =>
      db.select<PaymentRequest>("payment_requests", student_id ? { eq: { student_id }, order: { column: "created_at", ascending: false } } : { order: { column: "created_at", ascending: false } }),
    async createPaymentRequest(r: Omit<PaymentRequest, "id" | "created_at" | "status">) {
      const [row] = await db.insert<PaymentRequest>("payment_requests", [{ ...r, status: "created", created_at: new Date().toISOString() }]);
      return row;
    },
    /** Marks a request paid and books the payment against its installment (idempotent). */
    async completePaymentRequest(id: string, reference: string, mode: string) {
      const [r] = await db.select<PaymentRequest>("payment_requests", { eq: { id } });
      if (!r || r.status === "paid") return r ?? null;
      await db.update<PaymentRequest>("payment_requests", { id }, { status: "paid", paid_reference: reference, paid_at: new Date().toISOString() });
      await repo.recordPayment(r.installment_id, Number(r.amount), mode, reference);
      return r;
    },
    async paymentRequestByExternal(external_id: string) {
      return (await db.select<PaymentRequest>("payment_requests", { eq: { external_id } }))[0] ?? null;
    },
    async payment(id: string) {
      return (await db.select<Payment>("payments", { eq: { id } }))[0] ?? null;
    },

    // ---- website admissions ----------------------------------------------------------
    enquiries: () => db.select<AdmissionEnquiry>("admission_enquiries", { order: { column: "created_at", ascending: false } }),
    async addEnquiry(e: Omit<AdmissionEnquiry, "id" | "created_at" | "status" | "student_id">) {
      await db.insert<AdmissionEnquiry>("admission_enquiries", [{ ...e, status: "new", created_at: new Date().toISOString() }]);
    },
    setEnquiry: (id: string, patch: Partial<AdmissionEnquiry>) => db.update<AdmissionEnquiry>("admission_enquiries", { id }, patch),

    // ---- users & roles -----------------------------------------------------------
    profiles: () => db.select<ProfileRow>("profiles", { order: { column: "created_at" } }),
    setRole: (id: string, role: Role) => db.update<ProfileRow>("profiles", { id }, { role }),

    markNotificationSent: (id: number) => db.update<NotificationRow>("notifications", { id }, { sent_at: new Date().toISOString() }),
    studentNotifications: (student_id: string) =>
      db.select<NotificationRow>("notifications", { eq: { student_id }, order: { column: "created_at", ascending: false } }),
    notifications: () => db.select<NotificationRow>("notifications", { order: { column: "created_at", ascending: false }, limit: 50 }),
    processExpiry: () => db.rpc<{ student_id: string; kind: string }[]>("process_expiry", {}),
  };
  return repo;
}

export type Repo = ReturnType<typeof createRepo>;

export const LETTER_CODES: Record<LetterTemplate, string> = {
  training_certificate: "CRT",
  internship_offer: "INO",
  internship_completion: "INC",
  admission_confirmation: "ADM",
  placement_confirmation: "PLC",
  student_id_card: "IDC",
  visiting_card: "VC",
  staff_offer: "SOF",
  payslip: "PAY",
  service_agreement: "SAG",
  experience_letter: "EXP",
};
