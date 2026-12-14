import type { Store, TableName } from "@/lib/store/types";
import type { Row } from "./model";

// Only the fields shown in the client forms cross the server boundary.
type Binding = {
  table: TableName;
  section: string;
  fields: Record<string, string>;
  required: string;
  register?: boolean;
  admin?: boolean;
  root?: boolean;
};
export const bindings: Binding[] = [
  {
    section: "leads",
    table: "leads",
    required: "Name",
    fields: {
      Name: "full_name",
      Mobile: "phone",
      Email: "email",
      Location: "city",
      Course: "course_code",
      Status: "stage",
      studentId: "student_id",
    },
  },
  {
    section: "Staff & Payroll",
    table: "staff",
    required: "Name",
    register: true,
    admin: true,
    fields: {
      Name: "full_name",
      Mobile: "phone",
      Email: "email",
      Role: "designation",
    },
  },
  {
    section: "College",
    table: "colleges",
    required: "Institute",
    register: true,
    fields: {
      Institute: "name",
      Location: "city",
      State: "state",
      "Board / University": "affiliation",
    },
  },
  {
    section: "HR & Placement",
    table: "hr_contacts",
    required: "Contact name",
    register: true,
    fields: {
      "Contact name": "full_name",
      Company: "current_company",
      Designation: "designation",
      Mobile: "phone",
      Email: "email",
    },
  },
  {
    section: "Lab & IT",
    table: "lab_systems",
    required: "System ID",
    register: true,
    fields: { "System ID": "code", Status: "status", Notes: "notes" },
  },
  {
    section: "Corporate & Projects",
    table: "projects",
    required: "Project",
    register: true,
    fields: { Project: "name", Status: "status" },
  },
  {
    section: "Tenant",
    table: "tenants",
    required: "Name",
    register: true,
    admin: true,
    fields: { Name: "full_name", Mobile: "phone" },
  },
  {
    section: "Documents & Tasks",
    table: "staff_tasks",
    required: "Document / Task",
    register: true,
    fields: { "Document / Task": "title", "Due date": "due_date" },
  },
  {
    section: "vendors",
    table: "vendors",
    required: "Name",
    root: true,
    fields: { Name: "name" },
  },
];
export type Write = {
  table: TableName;
  where?: Row;
  values: Row;
  conflict?: string;
};
const list = (data: Row, b: Binding): Row[] =>
  ((b.register ? data.registers : data)[b.section] ??= []);
const indexById = (a: Row[]) => new Map(a.map((x) => [x.id, x]));
export async function loadCatalog(db: Store, role: string, d: Row) {
  const enabled = bindings.filter(
    (b) =>
      role !== "Student" &&
      (!b.root || role === "Super Admin") &&
      (!b.admin || role !== "Staff"),
  );
  const records = new Map(
    await Promise.all(
      enabled.map(
        async (b) => [b.table, await db.select<Row>(b.table)] as const,
      ),
    ),
  );
  const staff = records.get("staff") ?? [];
  const clients = enabled.length ? await db.select<Row>("clients") : [];
  for (const b of enabled) {
    const rows = records.get(b.table)!;
    const extras = list(d, b);
    const byId = indexById(extras);
    const mapped = rows.map((row) => {
      const entry: Row = { ...byId.get(row.id), id: row.id };
      for (const [key, col] of Object.entries(b.fields))
        entry[key] = row[col] ?? "";
      if (b.table === "staff")
        entry.Status = row.active === false ? "Inactive" : "Active";
      if (b.table === "staff_tasks") {
        entry.Owner = staff.find((x) => x.id === row.staff_id)?.full_name ?? "";
        entry.Status = row.done ? "Completed" : "Pending";
      }
      if (b.table === "projects")
        entry.Company =
          clients.find((x) => x.id === row.client_id)?.name ??
          entry.Company ??
          "";
      if (b.table === "vendors")
        entry.Parent = rows.find((x) => x.id === row.parent_id)?.name ?? "";
      return entry;
    });
    const ids = indexById(mapped);
    const target = b.register ? d.registers : d;
    target[b.section] = [
      ...mapped,
      ...extras.filter((x) => !x.id || (!ids.has(x.id) && !x.synced)),
    ];
  }
  if (enabled.length) {
    d.collegeDirectory = list(d, bindings[2]).map((x) => ({
      Institute: x.Institute,
      Location: x.Location,
      State: x.State,
      "Board / University": x["Board / University"],
    }));
  }
  return (input: Row, writes: Write[]) => {
    for (const b of enabled) {
      const existing = indexById(records.get(b.table)!);
      for (const x of list(input, b)) {
        if (!x[b.required]?.trim()) continue;
        const old = existing.get(x.id);
        if (
          !old &&
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            x.id,
          )
        )
          continue;
        const patch: Row = {};
        for (const [label, col] of Object.entries(b.fields)) {
          if (!(label in x)) continue;
          if (
            old &&
            (old[col] ?? "") === (x[label] ?? "") &&
            !(col === "stage" && x.studentId && x.studentId !== old.student_id)
          )
            continue;
          let v = x[label] || null;
          if (col === "stage" || col === "status")
            v = v?.toLowerCase().replaceAll(" ", "_");
          if (col === "stage" && (!v || v === "new")) v = "lead";
          if (col === "stage" && x.studentId && x.studentId !== old?.student_id)
            v = "enrolled";
          if (col === "status" && !v) continue;
          if ((old?.[col] ?? null) !== v) patch[col] = v;
        }
        if (b.table === "staff") {
          if (!old) patch.employee_code = "MV-" + x.id.slice(0, 10);
          const status = String(x.Status || "")
            .trim()
            .toLowerCase();
          if (
            ["active", "inactive"].includes(status) &&
            (old?.active !== false) !== (status === "active")
          )
            patch.active = status === "active";
        }
        if (b.table === "staff_tasks") {
          // Resolve the current form values, including a new or renamed
          // employee in the same save. Never guess between duplicate names.
          const owners = (input.registers["Staff & Payroll"] || []).filter(
            (r: Row) => r.Name && r.Name === x.Owner && r.synced,
          );
          const owner =
            owners.length === 1
              ? owners[0]
              : staff.find(
                  (r) => r.id === old?.staff_id && r.full_name === x.Owner,
                );
          if (!owner) continue;
          if (old?.staff_id !== owner.id) patch.staff_id = owner.id;
          if (!!old?.done !== (x.Status === "Completed"))
            patch.done = x.Status === "Completed";
        }
        if (b.table === "projects" && x.Company) {
          const client = clients.find((r) => r.name === x.Company);
          if (client && client.id !== old?.client_id)
            patch.client_id = client.id;
        }
        if (b.table === "vendors" && x.Parent) {
          const parent = list(input, b).find((r) => r.Name === x.Parent);
          if (parent && parent.id !== old?.parent_id)
            patch.parent_id = parent.id;
        }
        if (!old || Object.keys(patch).length)
          writes.push({
            table: b.table,
            where: old ? { id: x.id } : undefined,
            values: old ? patch : { id: x.id, ...patch },
          });
        x.synced = true;
      }
    }
  };
}
