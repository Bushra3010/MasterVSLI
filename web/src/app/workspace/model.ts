// The supplied form builder uses display labels as dynamic JSON keys.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;
export const collections =
  "students collegeDirectory instituteCourseMasterV1 leads payments trainers staff requests certificates audit vendors portalItems mvContent mvReactivation mvDailyAttendance mvPlacementReports mvComplimentary mvHistory".split(
    " ",
  );
export function empty(): Row {
  return {
    ...Object.fromEntries(collections.map((k) => [k, []])),
    masters: {},
    registers: {},
    realisticSeed2026: true,
    completeFieldSeedV3: true,
    linkedSeedV1: true,
    collegeLinkV2: true,
  };
}
export function matches(r: Row, s: Row, payments: Row[], today: string) {
  if (r.removed || r.hold || r.start > today || (r.end && r.end < today))
    return false;
  if (r.target === "All students") return true;
  if (r.target === "Fees pending")
    return (
      s.Fee >
      payments
        .filter((x) => x.sid === s.id && x.Status === "Approved")
        .reduce((sum, x) => sum + Number(x.Amount), 0)
    );
  const ed: Row[] = s.education || [];
  const fields: Record<string, unknown[]> = {
    "Student type": [s.Type, s["Student type"]],
    Branch: ed.map((e) => e.Branch),
    College: ed.map((e) => e.Institute),
    Company: [
      s.Company,
      s["Placed company"],
      ...(s.professional || []).map((e: Row) => e.Company),
    ],
    Course: [s.Course],
    Batch: [s.Batch],
    "Passed-out year": ed.map((e) => e["Passing year"]),
    "Placement status": [s["Placement status"]],
    "Student status": [s.Status],
    "Individual students": [s.id],
  };
  return fields[r.target]?.some((x) => x && r.values.includes(String(x)));
}
const personal =
  "Native place|District|Name|Mobile|Mobile country code|Email|Alternate mobile|Alternate email|Date of birth|Gender|Location|State|Address|Emergency contact|Local guardian|Local guardian name|Local guardian relation|Local guardian mobile|LinkedIn|Company|Designation|Experience|Work from|Work to|Skills|Career gap|Career objective|Employment status|education|previous|previousEvaluation|previousEvaluations|professional|family|addresses|references|gaps|pg|identity|photo|locked|profileSubmittedClean|Marital status|Blood group|Nationality|Languages|Aadhaar|PAN|WhatsApp|Resume".split(
    "|",
  );
const ownLists = [
  "payments",
  "requests",
  "certificates",
  "portalItems",
  "mvReactivation",
  "mvPlacementReports",
  "mvDailyAttendance",
  "mvComplimentary",
  "mvHistory",
];
/** Confidential reports reach only the student who wrote them and Super Admin. */
export const confidential = (x: Row) => x.kind === "Confidential report";
function eligible(d: Row, s: Row) {
  const y = Number(
    s.education?.find((x: Row) => x.Level === "UG")?.["Passing year"],
  );
  return (
    (!d["Maximum UG passing year"] ||
      (y > 1900 && y <= Number(d["Maximum UG passing year"]))) &&
    (d.Audience !== "Eligible students only" ||
      (Number(s.Hours || s["Training hours"] || 0) >= 250 &&
        Number(s.Attendance || 0) >= 50))
  );
}
export function studentView(d: Row, s: Row, today: string) {
  const view = empty();
  view.students = [s];
  view.approvedOptions = d.approvedOptions || {};
  view.groupLinks = groupLinks(d.groupLinks);
  view.termsImages = d.termsImages || [];
  view.learning = (d.learning || []).filter(
    (x: Row) => !x.Course || x.Course === s.Course,
  );
  if (d.basicVideos)
    view.basicVideos = d.basicVideos
      .filter(
        (v: Row) =>
          v.active &&
          (v.scope === "All Students" ||
            v.targets.includes(
              v.scope === "Course"
                ? s.Course
                : v.scope === "Batch"
                  ? s.Batch
                  : v.scope === "Student Type"
                    ? s["Student type"] || "Normal"
                    : s.id,
            )),
      )
      .map((v: Row) => ({ ...v, scope: "All Students", targets: [] }));
  view.sharedDrives = (d.sharedDrives || [])
    .filter((x: Row) => eligible(x, s))
    .map((x: Row) => ({ ...x, responses: { [s.id]: x.responses[s.id] } }));
  for (const k of ownLists) view[k] = d[k].filter((x: Row) => x.sid === s.id);
  for (const k of [
    "earningRules",
    "certificateTypes",
    "mvRequiredActivities",
    "instituteCourseMasterV1",
  ])
    if (d[k]) view[k] = d[k];
  view.mvContent = d.mvContent
    .filter((r: Row) => matches(r, s, d.payments, today))
    .map((r: Row) => ({
      ...r,
      history: [],
      target: "All students",
      values: [],
      progress: { [s.id]: r.progress[s.id] },
    }));
  return view;
}
export function applyStudent(d: Row, s: Row, input: Row, today: string) {
  const id = s.id,
    now = new Date().toISOString();
  const current = studentView(d, s, today);
  for (const item of current.mvContent) {
    const p = input.mvContent.find((r: Row) => r.id === item.id)?.progress?.[
      id
    ];
    if (!p?.viewed) continue;
    const r = d.mvContent.find((r: Row) => r.id === item.id);
    const progress = (r.progress[id] ??= { viewed: now });
    if (p.completed) progress.completed ??= now;
  }
  if (/hold/i.test(s.Status)) {
    for (const r of input.mvReactivation.slice(current.mvReactivation.length)) {
      if (typeof r.reason === "string" && r.reason.trim())
        d.mvReactivation.push({
          sid: id,
          reason: r.reason,
          at: now,
          Status: "Pending",
        });
    }
  }
  for (const k of [
    "requests",
    "payments",
    "portalItems",
    "mvPlacementReports",
  ]) {
    const known = new Set(current[k].map((r: Row) => r.id));
    for (const x of input[k]) {
      if (known.has(x.id) || x.native) continue;
      // A stored file that is no longer in the record was removed; an old page must not bring it back.
      if (k === "portalItems" && String(x.file || "").startsWith("/api/documents/")) continue;
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          x.id,
        ) ||
        d[k].some((r: Row) => r.id === x.id)
      )
        continue;
      if (k === "payments" && !(Number(x.Amount) > 0)) continue;
      d[k].push({
        ...x,
        sid: id,
        Status: k === "payments" ? "Pending staff" : "Pending",
        reward: 0,
        submittedAt: now,
      });
    }
  }
  const profile = input.students[0];
  if (profile?.id === id) {
    for (const i of [0, 2]) {
      const row = s.accessRows?.[i];
      const value = profile.accessRows?.[i]?.Number;
      if (
        row &&
        !row.Number &&
        typeof value === "string" &&
        /^[a-z0-9 ._-]{1,80}$/i.test(value) &&
        value.trim()
      ) {
        row.Number = value.trim();
        row.Status = "Pending";
        s[i === 0 ? "Biometric ID" : "TeamViewer ID"] = row.Number;
      }
    }
    for (const r of input.dropdownRequests || []) {
      const value = typeof r.value === "string" ? r.value.trim() : "";
      if (
        !value ||
        value.length > 150 ||
        !directoryFields.includes(r.field) ||
        d.requests.some(
          (x: Row) => x.sid === id && x.field === r.field && x.value === value,
        )
      )
        continue;
      d.requests.push({
        id: crypto.randomUUID(),
        sid: id,
        Kind: "Directory",
        Reason: r.field + " — " + value,
        field: r.field,
        value,
        Status: "Pending",
        submittedAt: now,
      });
    }
  }
  for (const k of ["learningProgress", "basicProgress"])
    if (profile?.[k]) s[k] = profile[k];
  // A contact the student adds on the drive card is saved to the profile in this same request (below), so it
  // counts as theirs here too, unless the profile is locked.
  const mine = (...keys: string[]) =>
    keys.flatMap((k) => [
      s[k],
      ...(!s.locked && profile?.id === id && typeof profile[k] === "string"
        ? [profile[k]]
        : []),
    ]).filter(Boolean);
  for (const drive of current.sharedDrives) {
    const r = input.sharedDrives?.find((x: Row) => x.id === drive.id)
      ?.responses?.[id];
    if (
      !r ||
      drive.closed ||
      !(Date.now() < Date.parse(drive["Application deadline"] + "+05:30"))
    )
      continue;
    const old = drive.responses[id];
    const target = d.sharedDrives.find((x: Row) => x.id === drive.id);
    if (old?.value === "Withdrawn" || old?.value === r.value) continue;
    if (old?.value === "Interested") {
      if (r.value === "Withdrawn" && r.withdrawalReason?.trim())
        target.responses[id] = {
          ...old,
          value: r.value,
          withdrawalReason: r.withdrawalReason,
          withdrawnAt: now,
        };
    } else if (r.value === "Not Interested")
      target.responses[id] = { value: r.value, at: now };
    else if (
      r.value === "Interested" &&
      r.email &&
      r.mobile &&
      mine("Email", "Alternate email").includes(r.email) &&
      mine("Mobile", "Alternate mobile").includes(r.mobile)
    ) {
      const resume = current.portalItems.find(
        (x: Row) => x.kind === "Resume" && x.file && x.id === r.resumeId,
      );
      if (resume)
        target.responses[id] = {
          value: r.value,
          at: now,
          mobile: r.mobile,
          // The other number: the one on the profile, else a second number typed on the drive card.
          mobile2:
            mine("Mobile", "Alternate mobile").find(
              (v: unknown) => v && v !== r.mobile,
            ) || (/^[6-9]\d{9}$/.test(String(r.mobile2 || "")) ? r.mobile2 : ""),
          email: r.email,
          email2:
            mine("Email", "Alternate email").find(
              (v: unknown) => v && v !== r.email,
            ) ||
            (/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(String(r.email2 || ""))
              ? String(r.email2).slice(0, 120)
              : ""),
          resumeId: resume.id,
          resumeName: resume.filename,
        };
    }
  }
  if (!s.locked && profile?.id === id) {
    for (const key of ["Government ID", "Profile photo"]) {
      const f = profile.identityDocs?.[key];
      if (f?.data && f.data !== s.identityDocs?.[key]?.data)
        (s.identityDocs ??= {})[key] = {
          id: f.id,
          name: f.name,
          type: f.type,
          data: f.data,
          status: "Pending",
        };
    }
    for (const k of personal) if (Object.hasOwn(profile, k)) s[k] = profile[k];
  }
}

/** WhatsApp invite links by group. Opening one sends the join request to that group's admins. */
const defaultGroupLinks: Record<string, string> = {
  "Placement Group": "https://chat.whatsapp.com/LuYandVxrTj9s4Mq3ndTCj",
};
export function groupLinks(saved: unknown) {
  const links: Record<string, string> = { ...defaultGroupLinks };
  if (saved && typeof saved === "object" && !Array.isArray(saved))
    for (const name of accessNames.slice(3)) {
      const url = (saved as Row)[name];
      // An empty value means an admin cleared the link on purpose.
      if (url === "") links[name] = "";
      else if (
        typeof url === "string" &&
        /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}$/.test(url)
      )
        links[name] = url;
    }
  return links;
}

const accessNames = [
  "Biometric Access",
  "Zoom Access",
  "TeamViewer Access",
  "MasterVLSI Main Group",
  "New Batch Group",
  "Online Group",
  "Placement Group",
  "Call Letter Group",
];
export function accessRows(student: Row, native: Row[]) {
  return accessNames.map((Name, i) => {
    const channel = ["biometric", "zoom", "teamviewer"][i];
    const old = student.accessRows?.find((r: Row) => r.Name === Name);
    const linked = !!channel
      ? native.find((r) => r.student_id === student.id && r.channel === channel)
      : undefined;
    const registered = old?.Number === student.id && i === 0 ? "" : old?.Number;
    return {
      Name,
      Number:
        registered ||
        linked?.external_ref ||
        (i === 1 ? student.Email : "") ||
        "",
      Status:
        old?.Status ||
        (linked?.external_ref && linked.enabled ? "Approved" : "Pending"),
    };
  });
}
const directoryFields = [
  "PG name",
  "Institute",
  "College",
  "Company",
  "Previous institute",
  "Course",
  "PIN",
];
export function applyRequestDecision(d: Row, prior: Row, request: Row) {
  const s = d.students.find((x: Row) => x.id === prior.sid);
  if (!s || request.sid !== prior.sid) return;
  if (prior.Kind === "Profile correction" && request.Status === "Approved")
    s.locked = false;
  if (prior.Kind === "Access") {
    const row = s.accessRows?.find((r: Row) => r.Name === prior.accessName);
    if (row) row.Status = request.Status;
  }
  if (
    prior.Kind === "Directory" &&
    request.Status === "Approved" &&
    directoryFields.includes(prior.field)
  ) {
    const list = ((d.approvedOptions ??= {})[prior.field] ??= []);
    if (!list.includes(prior.value)) list.push(prior.value);
  }
}

// A pending request must never acquire final approval from an office save.
export function officeRemovalQueue(prior: Row[], input: Row, role: string) {
  const submitted = input.mvDeleteQueue ?? [];
  if (!Array.isArray(submitted)) return null;
  const result = structuredClone(prior);
  const seen = new Set();
  for (const q of submitted) {
    if (
      !q ||
      typeof q.id !== "string" ||
      !/^[\w-]+$/.test(q.id) ||
      seen.has(q.id)
    )
      return null;
    seen.add(q.id);
    const old = result.find((x) => x.id === q.id);
    if (old) {
      if (q.Status === old.Status) continue;
      if (
        old.Status !== "Pending staff" ||
        !["Staff verified", "Rejected"].includes(q.Status)
      )
        return null;
      old.Status = q.Status;
      old.decidedBy = role;
      old.decidedAt = new Date().toISOString();
      if (q.Status === "Staff verified") {
        old.verifiedBy = role;
        old.verifiedAt = old.decidedAt;
      }
      continue;
    }
    const { kind, sid, key, index, id } = q;
    if (
      q.Status !== "Pending staff" ||
      typeof key !== "string" ||
      !Number.isSafeInteger(index) ||
      index < 0
    )
      return null;
    const owner =
      kind === "student"
        ? input.students.find((s: Row) => s.id === sid)
        : kind === "register" && !sid
          ? input.registers
          : null;
    if (
      !owner ||
      !Object.hasOwn(owner, key) ||
      !Array.isArray(owner[key]) ||
      !owner[key][index] ||
      JSON.stringify(owner[key][index]) !== q.snapshot
    )
      return null;
    result.push({
      id,
      kind,
      sid,
      key,
      index,
      snapshot: q.snapshot,
      Status: "Pending staff",
      requestedBy: role,
      requestedAt: new Date().toISOString(),
    });
  }
  return result;
}

const facts =
  "location course fees mode hours validity placementStart screening opportunities gapSupport lab jobSupport".split(
    " ",
  );
/** What earlier students recorded about each previous institute, per training year: only the plain
 * facts that every record of that year agrees on. No names, ratings or feedback leave a student's record. */
export function instituteHistory(students: Row[]) {
  const groups = new Map<
    string,
    { institute: string; year: number; count: number; seen: Record<string, Set<string>> }
  >();
  for (const s of students || [])
    for (const r of (s?.previousEvaluations?.length
      ? s.previousEvaluations
      : [s?.previousEvaluation]) as Row[]) {
      if (!r || r.previousTraining !== "Yes" || !String(r.institute || "").trim())
        continue;
      const year = String(
        r.trainingYear || r.start || r.end || r.exportedAt || "",
      ).slice(0, 4);
      if (!/^\d{4}$/.test(year)) continue;
      const institute = String(r.institute).trim().slice(0, 120);
      const key = institute.toLowerCase() + "|" + year;
      const g = groups.get(key) || { institute, year: +year, count: 0, seen: {} };
      g.count++;
      for (const k of facts) {
        const v = String(r[k] ?? "").trim().slice(0, 120);
        if (v) (g.seen[k] ||= new Set()).add(v);
      }
      groups.set(key, g);
    }
  return [...groups.values()].map((g) => ({
    institute: g.institute,
    year: g.year,
    count: g.count,
    facts: Object.fromEntries(
      Object.entries(g.seen)
        .filter(([, v]) => v.size === 1)
        .map(([k, v]) => [k, [...v][0]]),
    ),
  }));
}
