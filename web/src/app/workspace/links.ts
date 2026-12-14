import type { Store } from "@/lib/store/types";
import type { Row } from "./model";
import type { Write } from "./catalog";
import type { Session } from "@/lib/session";
import type { Course } from "@/lib/types";

const byId = (rows: Row[]) => new Map(rows.map((r) => [r.id, r]));
const status = (r: Row) =>
  ({
    open: "Pending",
    in_progress: "In progress",
    approved: "Approved",
    rejected: "Rejected",
    closed: "Closed",
  })[String(r.status)] || r.status;
const response = (s: string) =>
  s === "yes" ? "Interested" : s === "no" ? "Not Interested" : "Pending";
const localDate = (iso: string) =>
  iso ? new Date(Date.parse(iso) + 330 * 60000).toISOString().slice(0, 16) : "";
export async function loadLinks(
  db: Store,
  user: Session,
  d: Row,
  courses: Course[],
) {
  const own = user.role === "student";
  const filter = own ? { eq: { student_id: user.studentId! } } : {};
  const [
    requests,
    pending,
    letters,
    modules,
    progress,
    drives,
    answers,
    installments,
  ] = await Promise.all([
    db.select<Row>("student_requests", filter),
    db.select<Row>("payment_submissions", filter),
    db.select<Row>("issued_letters", filter),
    db.select<Row>("course_modules"),
    db.select<Row>("module_progress", filter),
    db.select<Row>("placement_drives"),
    db.select<Row>("drive_responses", filter),
    db.select<Row>("installments", filter),
  ]);
  const students = byId(d.students);
  const merge = (key: string, rows: Row[]) => {
    const extras = byId(d[key] ?? []);
    const mapped = rows.map((r) => {
      const old = extras.get(r.id);
      extras.delete(r.id);
      return { ...old, ...r };
    });
    d[key] = [
      ...mapped,
      ...[...extras.values()].filter(
        (x) => !x.native || (own && x.sid !== user.studentId),
      ),
    ];
  };
  const requestDetails = byId(d.requests);
  merge(
    "requests",
    requests.map((r) => ({
      native: true,
      id: r.id,
      sid: r.student_id,
      Kind: requestDetails.get(r.id)?.Kind || r.kind,
      Reason: r.details || r.subject,
      Status: status(r),
      Date: r.created_at?.slice(0, 10),
      appliedAt: r.created_at,
      decidedAt: r.decided_at,
      decidedBy: r.decided_by,
    })),
  );
  merge(
    "certificates",
    letters
      .filter((r) => r.student_id && !r.revoked)
      .map((r) => ({
        native: true,
        id: r.id,
        sid: r.student_id,
        Type: r.data?.workspace_type || r.template,
        Number: r.serial_no,
        Start: r.data?.start || r.data?.start_date,
        End: r.data?.end || r.data?.end_date,
        Issue: r.issued_at?.slice(0, 10),
        Serial: r.serial_no,
      })),
  );
  const existing = byId(d.payments);
  for (const r of pending) {
    const p = existing.get(r.id);
    if (r.status === "approved") {
      existing.delete(r.id);
      continue;
    }
    existing.set(r.id, {
      ...p,
      id: r.id,
      native: true,
      sid: r.student_id,
      Date: r.paid_on,
      Amount: r.amount,
      Mode: r.mode,
      UTR: r.reference,
      Status:
        r.status === "rejected"
          ? "Rejected"
          : r.decided_by
            ? "Staff verified"
            : "Pending staff",
      VerifiedBy: r.decided_by,
      appliedAt: r.created_at,
    });
  }
  d.payments = [...existing.values()];
  const courseName = (id: string) => courses.find((c) => c.id === id)?.name;
  merge(
    "learning",
    modules.map((r) => ({
      native: true,
      id: r.id,
      Topic: r.name,
      Course: courseName(r.course_id),
      Total: r.total_videos,
    })),
  );
  for (const r of progress) {
    const s = students.get(r.student_id);
    if (s) {
      s.learningProgress ??= {};
      s.learningProgress[r.module_id] = {
        ...s.learningProgress[r.module_id],
        count: r.videos_done,
      };
    }
  }
  const previous = byId(d.sharedDrives ?? []);
  merge(
    "sharedDrives",
    drives.map((r) => {
      const responses = { ...previous.get(r.id)?.responses };
      for (const a of answers.filter((a) => a.drive_id === r.id)) {
        const prev = responses[a.student_id];
        responses[a.student_id] = {
          ...prev,
          value:
            prev?.value === "Withdrawn" && a.response === "no"
              ? "Withdrawn"
              : response(a.response),
          at: a.updated_at,
        };
      }
      return {
        native: true,
        id: r.id,
        Company: r.company,
        Designation: r.job_role,
        Location: r.location,
        "Interview date": r.drive_date,
        "Application deadline":
          localDate(r.interest_close_at) ||
          (r.drive_date ? r.drive_date + "T23:59" : ""),
        closed: r.status === "closed",
        responses,
      };
    }),
  );
  const before = structuredClone(d);
  const ids = byId(requests),
    mods = byId(modules),
    priorDrives = byId(drives),
    submissions = byId(pending);
  const now = new Date().toISOString();
  return (input: Row, writes: Write[]) => {
    for (const x of input.requests) {
      if (!students.has(x.sid)) continue;
      const old = ids.get(x.id);
      if (!old && !x.native && x.Reason) {
        writes.push({
          table: "student_requests",
          values: {
            id: x.id,
            student_id: x.sid,
            kind:
              x.Kind === "Validity extension"
                ? "validity_extension"
                : x.Kind === "Certificate application"
                  ? "certificate"
                  : "support",
            subject: String(x.Reason).slice(0, 160),
            details: x.Reason,
            status: "open",
          },
        });
      } else if (
        !own &&
        old &&
        status(old) !== x.Status &&
        ["open", "in_progress"].includes(old.status) &&
        ["Approved", "Rejected"].includes(x.Status)
      ) {
        writes.push({
          table: "student_requests",
          where: { id: old.id, status: old.status },
          values: {
            status: x.Status.toLowerCase(),
            decided_at: now,
            decided_by: user.name,
          },
        });
      }
    }
    for (const x of input.payments) {
      if (!students.has(x.sid)) continue;
      const old = submissions.get(x.id);
      if (!old) {
        if (
          x.Status !== "Pending staff" ||
          x.native ||
          before.payments.some((p: Row) => p.id === x.id)
        )
          continue;
        const inst = installments
          .filter(
            (i) =>
              i.student_id === x.sid &&
              Number(i.amount) > Number(i.paid_amount),
          )
          .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
        writes.push({
          table: "payment_submissions",
          values: {
            id: x.id,
            student_id: x.sid,
            installment_id: inst?.id ?? null,
            amount: Number(x.Amount),
            mode: x.Mode || "UPI",
            reference: x.UTR || null,
            paid_on: x.Date || now.slice(0, 10),
            status: "pending",
          },
        });
      } else if (
        !own &&
        old.status === "pending" &&
        x.Status !== before.payments.find((p: Row) => p.id === x.id)?.Status
      ) {
        if (
          !["Staff verified", "Rejected", "Approved"].includes(x.Status) ||
          (x.Status === "Approved" && user.role !== "super_admin")
        )
          throw Error("Invalid payment approval");
        const values: Row = {
          decided_by: user.name,
          decided_at: now,
          status:
            x.Status === "Staff verified" ? "pending" : x.Status.toLowerCase(),
        };
        if (x.Status === "Approved") {
          if (!old.installment_id)
            throw Error("Select the correct installment in Fees first");
          values.payment_id = crypto.randomUUID();
        }
        writes.push({
          table: "payment_submissions",
          where: { id: x.id, status: "pending" },
          values,
        });
      }
    }
    for (const m of input.learning ?? []) {
      if (!own && !mods.has(m.id) && m.Topic) {
        const course = courses.find((c) => c.name === m.Course);
        if (course)
          writes.push({
            table: "course_modules",
            values: {
              id: m.id,
              course_id: course.id,
              seq:
                1 +
                Math.max(
                  0,
                  ...modules
                    .filter((x) => x.course_id === course.id)
                    .map((x) => x.seq),
                ),
              name: m.Topic,
              total_videos: Number(m.Total) || 0,
            },
          });
      }
    }
    const original = byId(before.students);
    for (const s of input.students) {
      if (!original.has(s.id)) continue;
      for (const [module_id, p] of Object.entries<Row>(
        s.learningProgress ?? {},
      )) {
        const m = mods.get(module_id),
          count = Number(p.count);
        if (
          !m ||
          !Number.isInteger(count) ||
          count < 0 ||
          count > m.total_videos ||
          courseName(m.course_id) !== s.Course ||
          count ===
            Number(
              original.get(s.id)?.learningProgress?.[module_id]?.count ?? 0,
            )
        )
          continue;
        writes.push({
          table: "module_progress",
          conflict: "student_id,module_id",
          values: {
            student_id: s.id,
            module_id,
            videos_done: count,
            updated_at: now,
          },
        });
      }
    }
    const driveBefore = byId(before.sharedDrives);
    for (const x of input.sharedDrives ?? []) {
      const old = priorDrives.get(x.id);
      if (!own && !old && x.Company && x.Designation)
        writes.push({
          table: "placement_drives",
          values: {
            id: x.id,
            company: x.Company,
            job_role: x.Designation,
            location: x.Location,
            drive_date: x["Interview date"],
            interest_close_at: x["Application deadline"] + "+05:30",
            status: "open",
          },
        });
      if (!own && old && x.closed && old.status !== "closed")
        writes.push({
          table: "placement_drives",
          where: { id: x.id },
          values: { status: "closed" },
        });
      if (!old || old.status === "closed") continue;
      for (const [student_id, r] of Object.entries<Row>(x.responses ?? {})) {
        if (
          !students.has(student_id) ||
          r.value === driveBefore.get(x.id)?.responses?.[student_id]?.value ||
          !["Interested", "Not Interested", "Withdrawn"].includes(r.value)
        )
          continue;
        writes.push({
          table: "drive_responses",
          conflict: "drive_id,student_id",
          values: {
            student_id,
            drive_id: x.id,
            response: r.value === "Interested" ? "yes" : "no",
            updated_at: now,
          },
        });
      }
    }
    // The native copy is reloaded next time. Retain only extra fields such as uploaded proofs.
    for (const key of [
      "requests",
      "certificates",
      "payments",
      "sharedDrives",
      "learning",
    ]) {
      input[key] = input[key].filter(
        (x: Row) =>
          !x.native ||
          // Keep the original form category and its decision metadata even
          // when an unrelated save happens before the reviewer opens it.
          (key === "requests" && x.Kind && x.Kind !== ids.get(x.id)?.kind) ||
          key === "sharedDrives" ||
          key === "learning" ||
          x.Proof ||
          x.proof ||
          x.months ||
          x.Vendor,
      );
    }
  };
}
