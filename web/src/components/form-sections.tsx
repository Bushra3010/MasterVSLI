import clsx from "clsx";
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

/**
 * The one form layout used across the ERP (it started in the student profile):
 * a titled section, labelled fields in an even grid, optional sub-groups, and the
 * save button in a bar at the bottom right.
 *
 *   <form action={...}>
 *     <FormSection title="Add staff member">
 *       <FormGroup title="Personal information" first>
 *         <FormGrid cols={4}> <TextField … /> <SelectField … /> </FormGrid>
 *       </FormGroup>
 *       <FormActions><button className="btn-primary">Save</button></FormActions>
 *     </FormSection>
 *   </form>
 */

/** A titled block, styled like an ERP 360 record section. `flat` drops the outer panel so it can sit inside a Card or under a table. */
export function FormSection({ id, title, note, actions, children, className, bodyClass, flat = false }: {
  id?: string;
  title: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
  flat?: boolean;
}) {
  return (
    <section id={id} className={clsx("scroll-mt-20", flat ? "border-t border-[#dce4ed]" : "rounded-[9px] border border-[#dce4ed] bg-white shadow-sm", className)}>
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
        <h2 className="text-[15px] font-bold text-[#23354b]">{title}</h2>
        {note && <span className="text-[11px] text-muted">{note}</span>}
        {actions}
      </header>
      <div className={clsx("px-4 pt-2 pb-4", bodyClass)}>{children}</div>
    </section>
  );
}

/** A named group of fields inside a section, e.g. "Basic information". */
export function FormGroup({ title, aside, children, first = false }: { title: ReactNode; aside?: ReactNode; children: ReactNode; first?: boolean }) {
  return (
    <div className={first ? undefined : "mt-5"}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[14px] font-bold text-[#23354b]">{title}</h3>
        {aside}
      </div>
      {children}
    </div>
  );
}

/** The record strip at the top of a record form: photo, name · ID, profile completion and status. */
export function RecordHeader({ name, code, photo, photoEdit, completion, status, children }: {
  name: ReactNode;
  code?: ReactNode;
  photo?: ReactNode;
  /** Replaces the photo box with its own (e.g. a click-to-upload photo). */
  photoEdit?: ReactNode;
  completion?: number;
  status?: ReactNode;
  children?: ReactNode;
}) {
  const initials = typeof name === "string" ? name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase() : "";
  return (
    <div className="mb-3 flex flex-wrap items-center gap-4 rounded-[9px] border border-[#dce4ed] bg-white p-2 shadow-sm">
      {photoEdit ?? (
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-[6px] border border-[#dce4ed] bg-slate-50 text-[15px] font-bold text-[#23354b]">
          {photo ?? (initials || "Photo")}
        </div>
      )}
      <div className="text-[14px] font-bold text-[#23354b]">{name}{code && <span className="font-bold"> · {code}</span>}</div>
      {completion !== undefined && (
        <div className="flex items-center gap-2 text-[12px] text-[#475569]">
          Profile completion: <b className="tabular-nums">{`${Math.round(completion)}%`}</b>
          <span className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full bg-[#c65d25]" style={{ width: `${Math.min(100, Math.max(0, completion))}%` }} /></span>
        </div>
      )}
      {status && <div className="text-[12px]">{status}</div>}
      {children && <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

const GRID = {
  1: "",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
  5: "sm:grid-cols-2 lg:grid-cols-5",
} as const;

export function FormGrid({ children, cols = 3, className }: { children: ReactNode; cols?: 1 | 2 | 3 | 4 | 5; className?: string }) {
  return <div className={clsx("grid gap-3", GRID[cols], className)}>{children}</div>;
}

/** Required fields (and labels already ending in "*") get a red star. */
export const star = (label: ReactNode, required?: boolean) => {
  if (typeof label !== "string") return label;
  const marked = label.trimEnd().endsWith("*");
  if (!required && !marked) return label;
  return <>{marked ? label.trimEnd().slice(0, -1).trimEnd() : label}<span className="text-red-600"> *</span></>;
};
const span = (wide?: boolean | "full") => (wide === "full" ? "col-span-full" : wide ? "sm:col-span-2" : undefined);

type Wide = { wide?: boolean | "full" };

export function TextField({ label, name, value, type = "text", wide, id, hint, className, ...rest }: {
  label: ReactNode;
  name: string;
  value?: string | number | null;
  hint?: ReactNode;
} & Wide & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "name" | "defaultValue">) {
  const uid = useId();
  return (
    <div className={span(wide)}>
      <label className="label" htmlFor={id ?? uid}>{star(label, rest.required)}</label>
      <input id={id ?? uid} name={name} type={type} defaultValue={value ?? ""} className={clsx("input", className)} {...rest} />
      {hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}
    </div>
  );
}

export type Option = string | readonly [string, string];

/** Pass `options` for a simple list, or <option> children for anything custom. `blank` adds an empty first choice. */
export function SelectField({ label, name, value, options, children, blank, wide, id, hint, onValue, className, ...rest }: {
  label: ReactNode;
  name: string;
  value?: string | number | null;
  options?: readonly Option[];
  children?: ReactNode;
  blank?: string | boolean;
  hint?: ReactNode;
  onValue?: (v: string) => void;
} & Wide & Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "name" | "defaultValue">) {
  const uid = useId();
  return (
    <div className={span(wide)}>
      <label className="label" htmlFor={id ?? uid}>{star(label, rest.required)}</label>
      <select id={id ?? uid} name={name} defaultValue={value ?? undefined} onChange={onValue ? (e) => onValue(e.target.value) : undefined} className={clsx("input", className)} {...rest}>
        {blank !== undefined && blank !== false && <option value="">{blank === true ? "—" : blank}</option>}
        {options?.map((o) => {
          const [v, l] = typeof o === "string" ? [o, o] : o;
          return <option key={v} value={v}>{l}</option>;
        })}
        {children}
      </select>
      {hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}
    </div>
  );
}

export function TextAreaField({ label, name, value, wide = "full", id, hint, rows = 2, className, ...rest }: {
  label: ReactNode;
  name: string;
  value?: string | null;
  hint?: ReactNode;
} & Wide & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "name" | "defaultValue">) {
  const uid = useId();
  return (
    <div className={span(wide)}>
      <label className="label" htmlFor={id ?? uid}>{star(label, rest.required)}</label>
      <textarea id={id ?? uid} name={name} rows={rows} defaultValue={value ?? ""} className={clsx("input", className)} {...rest} />
      {hint && <p className="mt-1 text-[11px] text-muted">{hint}</p>}
    </div>
  );
}

/** A tick box that lines up with the inputs beside it when used in a FormGrid (`inline` drops that alignment). */
export function CheckField({ label, name, checked, value, inline = false, onValue, ...rest }: {
  label: ReactNode;
  name: string;
  checked?: boolean | null;
  value?: string;
  inline?: boolean;
  onValue?: (v: boolean) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "name" | "checked" | "defaultChecked" | "type">) {
  return (
    <label className={clsx("flex items-center gap-2 text-sm", !inline && "sm:mt-6 sm:h-9")}>
      <input type="checkbox" name={name} value={value} defaultChecked={!!checked} onChange={onValue ? (e) => onValue(e.target.checked) : undefined} className="size-4" {...rest} /> {label}
    </label>
  );
}

/** A read-only value shown in the same box as an input (calculated totals, IDs). */
export function ReadField({ label, children, wide }: { label: ReactNode; children: ReactNode } & Wide) {
  return (
    <div className={span(wide)}>
      <span className="label">{label}</span>
      <div className="input bg-slate-50 tabular-nums">{children}</div>
    </div>
  );
}

/** The bar at the bottom of a form: the orange save button first (as "Save All" in ERP 360), then any note. */
export function FormActions({ children, note, className }: { children: ReactNode; note?: ReactNode; className?: string }) {
  return (
    <div className={clsx("form-actions mt-4 flex flex-wrap items-center gap-3 border-t border-[#dce4ed] pt-3", className)}>
      {children}
      {note && <span className="ml-auto text-[11px] text-muted">{note}</span>}
    </div>
  );
}

/** One existing record, collapsed to a line; opening it shows the same labelled form used to add one. */
export function RecordEditor({ title, meta, badge, children, open = false }: { title: ReactNode; meta?: ReactNode; badge?: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="mb-2 overflow-hidden rounded-[9px] border border-[#dce4ed] bg-white last:mb-0">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 hover:bg-[#eef5fc] [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-[13px] font-medium text-navy">{title}</span>
          {meta && <span className="text-xs text-muted">{meta}</span>}
          {badge}
        </span>
        <span className="shrink-0 rounded-[5px] border border-line px-2 py-0.5 text-xs font-medium text-navy">
          {/* Keyed to this record's own open state, so a closed record nested in an open one still reads "Edit". */}
          <span className="[[open]>summary_&]:hidden">Edit</span>
          <span className="hidden [[open]>summary_&]:inline">Close</span>
        </span>
      </summary>
      <div className="border-t border-[#dce4ed] bg-[#f3f6fa] p-3">{children}</div>
    </details>
  );
}
