import type { Row } from "./model";
import type { Write } from "./catalog";
import type { Student, Education, Course, Batch } from "@/lib/types";
const fields: Record<string, string> = {
  Name: "full_name",
  Mobile: "phone",
  Email: "email",
  "Alternate mobile": "alt_phone",
  "Alternate email": "alt_email",
  "Date of birth": "dob",
  Gender: "gender",
  "Marital status": "marital_status",
  "Blood group": "blood_group",
  Nationality: "nationality",
  "Native place": "native_place",
  LinkedIn: "linkedin",
};
const eduFields: Record<string, string> = {
  Level: "level",
  Institute: "institution",
  Branch: "stream",
  "Board / University": "board",
  "Passing year": "year_of_passing",
  "Start year": "start_year",
  "Percentage / CGPA": "score",
  State: "state",
  Location: "location",
};
export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function educationForm(e: Education) {
  return {
    id: e.id,
    ...Object.fromEntries(
      Object.entries(eduFields).map(([k, col]) => [k, (e as Row)[col] ?? ""]),
    ),
  };
}
function text(v: unknown) {
  if (v == null) return "";
  if (!["number", "string"].includes(typeof v)) throw Error("Invalid field");
  return String(v).trim();
}
export function profileChanges(
  record: Student,
  original: Row,
  s: Row,
  education: Education[],
  writes: Write[],
  office: boolean,
  admission: Row = {},
) {
  const patch: Row = office ? { ...admission } : {};
  if (!original.locked || office) {
    for (const [key, col] of Object.entries(fields)) {
      if (key in s && text(s[key]) !== text(original[key])) {
        if (key === "Name" && !text(s[key])) throw Error("Name required");
        patch[col] = text(s[key]) || null;
      }
      delete s[key];
    }
    const code = s["Mobile country code"];
    if (code && code !== original["Mobile country code"]) {
      if (!/^\+[1-9]\d{0,2}$/.test(code))
        throw Error("Invalid mobile country code");
      patch.extra = { ...record.extra, ...patch.extra, phone_cc: code };
    }
    if (s.Languages !== original.Languages && typeof s.Languages === "string")
      patch.languages = s.Languages.split(",")
        .map((x: string) => x.trim())
        .filter(Boolean);
    delete s.Languages;
    for (const [label, key] of [
      ["Address", "line"],
      ["Location", "city"],
      ["State", "state"],
    ]) {
      if (label in s && text(s[label]) !== text(original[label]))
        patch.address = {
          ...record.address,
          ...patch.address,
          [key]: text(s[label]),
        };
      delete s[label];
    }
    if ("Company" in s && text(s.Company) !== text(original.Company))
      patch.professional = { ...record.professional, company: text(s.Company) };
    delete s.Company;
    const family: Row = { ...record.family };
    for (const member of s.family || []) {
      const who =
        member.Relationship === "Father"
          ? "father"
          : member.Relationship === "Mother"
            ? "mother"
            : "";
      if (!who) continue;
      for (const [k, col] of [
        ["Name", "name"],
        ["Mobile", "phone"],
        ["Occupation", "occupation"],
      ]) {
        if (k in member && text(member[k]) !== text(family[who + "_" + col]))
          family[who + "_" + col] = text(member[k]);
      }
    }
    if (JSON.stringify(family) !== JSON.stringify(record.family ?? {}))
      patch.family = family;
    if (s.pg && JSON.stringify(s.pg) !== JSON.stringify(original.pg)) {
      const p = s.pg;
      patch.extra = {
        ...record.extra,
        ...patch.extra,
        pg: {
          ...record.extra?.pg,
          stay: text(p["Staying in PG"]),
          name: text(p["PG name"]),
          owner: text(p["Owner name"]),
          phone: text(p["Owner mobile"]),
          alt: text(p["Owner alternate mobile"]),
        },
      };
    }
    for (const row of s.education ?? []) {
      const prior = education.find(
        (e) => e.student_id === record.id && e.id === row.id,
      );
      if (!prior && (!uuidPattern.test(row.id) || !text(row.Level))) continue;
      const values: Row = {};
      for (const [label, col] of Object.entries(eduFields)) {
        if (!(label in row)) continue;
        const value = text(row[label]);
        if (prior && value === text((prior as Row)[col])) continue;
        if (col === "level" && !value) continue;
        if (col === "year_of_passing" || col === "start_year") {
          if (value && !/^\d{4}$/.test(value)) continue;
          values[col] = value ? Number(value) : null;
        } else values[col] = value || null;
      }
      if (Object.keys(values).length)
        writes.push({
          table: "student_education",
          where: prior ? { id: prior.id, student_id: record.id } : undefined,
          values: prior
            ? values
            : { ...values, id: row.id, student_id: record.id },
        });
    }
  }
  if (Object.keys(patch).length)
    writes.push({
      table: "students",
      where: {
        id: record.id,
        ...(record.updated_at ? { updated_at: record.updated_at } : {}),
      },
      values: { ...patch, updated_at: new Date().toISOString() },
    });
}

export function courseTerms(record: Student, course?: Course) {
  const duration = course?.duration_months;
  const base = Number(record.extra?.validity_months || duration || 0);
  const complimentary = Number(record.extra?.complementary_months || 0);
  const renewed = Number(record.extra?.renewed_months || 0);
  return {
    "Course duration": duration,
    "Mandatory months": base,
    "Complementary months": complimentary,
    "Renewed months": renewed,
    "Validity months": base ? base + complimentary + renewed : undefined,
    validityEnd: record.validity_end || "",
  };
}

export function admissionChanges(
  record: Student,
  original: Row,
  s: Row,
  courses: Course[],
  batches: Batch[],
  addMonths: (iso: string, months: number) => string,
) {
  const admission: Row = {};

  if (s.Joining && s.Joining !== original.Joining) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.Joining))
      throw Error("Invalid admission date");
    admission.admission_date = s.Joining;
  }
  const base = Number(s["Mandatory months"]);
  const bonus = Number(s["Complementary months"] ?? 0);
  const changed =
    s["Mandatory months"] != null &&
    (base !== Number(original["Mandatory months"]) ||
      bonus !== Number(original["Complementary months"] ?? 0));
  const months = changed
    ? base + bonus + Number(record.extra?.renewed_months ?? 0)
    : Number(s["Validity months"]);
  if (changed) {
    if (
      !Number.isInteger(base) ||
      base < 1 ||
      !Number.isInteger(bonus) ||
      bonus < 0 ||
      months > 1200 ||
      !s.Joining
    )
      throw Error("Invalid validity period");
    admission.extra = {
      ...record.extra,
      validity_months: base,
      complementary_months: bonus,
    };
  }
  if (
    (changed ||
      admission.admission_date ||
      months !== Number(original["Validity months"])) &&
    Number.isInteger(months) &&
    months >= 0 &&
    months <= 1200 &&
    s.Joining
  ) {
    admission.validity_end = addMonths(s.Joining, months);
  }
  const mode = String(s["Training mode"] || "").toLowerCase();
  if (
    mode !== String(original["Training mode"] || "").toLowerCase() &&
    ["online", "offline", "hybrid"].includes(mode)
  )
    admission.training_mode = mode;
  const course = courses.find((c) => c.name === s.Course);
  if (course && s.Course !== original.Course) admission.course_id = course.id;
  if (s.Batch !== original.Batch || admission.course_id) {
    const batch = batches.find(
      (b) =>
        b.course_id === (admission.course_id || record.course_id) &&
        b.name === s.Batch,
    );
    if (batch || !s.Batch || admission.course_id)
      admission.batch_id = batch?.id ?? null;
  }

  return admission;
}
