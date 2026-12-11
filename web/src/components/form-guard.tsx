"use client";

import { useEffect } from "react";
import { isFreeMail } from "@/lib/email-rules";

/**
 * Every data-entry form in the ERP (staff and student portal) follows the same rules, so nothing is saved half-filled:
 *
 *  - Every field shown is required, with a red * on its label (or its table column). "NA" (not applicable) is accepted
 *    in text, email, phone and number fields. A field can opt out with data-optional (e.g. the end date of a current job).
 *  - Phone numbers carry a country code, picked from a small box in front of the field (+91 by default), so only the
 *    number is typed. It is saved as "+91 9876543210". An Indian number must have 10 digits.
 *  - An "Official email" can't be a free mail address (Gmail, Yahoo, Outlook…).
 *
 * Search / filter forms (no server action) are left alone. Fields hidden because a choice made them irrelevant are not
 * required; fields on a hidden tab of a tabbed form still are.
 */

const NA = /^\s*(na|n\/a|not applicable)\s*$/i;
const SKIP_TYPES = new Set(["hidden", "file", "checkbox", "radio", "submit", "button", "reset", "image", "search", "range", "color", "password"]);
const PHONE_NAME = /(phone|mobile|whatsapp)(_?\d)?$|_contact$|^contact$/i;

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** A form that saves something (React server action or a POST), not a search / filter form. */
function isDataForm(f: HTMLFormElement) {
  if (f.hasAttribute("data-free")) return false;
  const action = f.getAttribute("action") ?? "";
  return action.startsWith("javascript:") || f.method.toLowerCase() === "post" || !!f.querySelector('input[name^="$ACTION_"]');
}

/**
 * A dropdown whose empty-value option is a real answer ("Direct", "Unassigned", "Me", "— Free —", "All batches")
 * rather than a prompt ("Select…", "—", "Choose a company…", "HR…"). Choosing it is a valid answer, so the dropdown
 * is not made required automatically. Dropdowns the page itself marks required stay required.
 */
function blankIsAnswer(el: HTMLSelectElement) {
  const blank = Array.from(el.options).find((o) => o.value === "");
  if (!blank) return false;
  const t = (blank.textContent ?? "").trim();
  if (/\(optional\)/i.test(t)) return true;
  const prompt = t === "" || /^[—–-]+$/.test(t) || /^(select|choose|pick)\b/i.test(t) || /(…|\.\.\.)$/.test(t);
  return !prompt;
}

/** Shown, or only hidden because its tab is not open. */
function shown(el: HTMLElement, form: HTMLFormElement) {
  for (let n: HTMLElement | null = el; n && n !== form; n = n.parentElement) {
    const hiddenHere = n.hidden || getComputedStyle(n).display === "none";
    if (hiddenHere && !(n.hasAttribute("data-tab") || n.hasAttribute("data-record-tab"))) return false;
  }
  return true;
}

function labelOf(el: Field): string {
  return (el.labels?.[0]?.textContent || el.getAttribute("aria-label") || el.name || "").replace(/\*/g, "").trim();
}

/** The label (or table column header) that should carry the red star. */
function starTarget(el: Field): HTMLElement | null {
  const l = el.labels?.[0];
  if (l) return l;
  const td = el.closest("td");
  const table = td?.closest("table");
  if (td && table) {
    const i = Array.from(td.parentElement!.children).indexOf(td);
    return (table.querySelector("thead tr")?.children[i] as HTMLElement | undefined) ?? null;
  }
  return null;
}

function addStar(t: HTMLElement | null) {
  if (!t || t.textContent?.includes("*")) return;
  const s = document.createElement("span");
  s.className = "text-red-600";
  s.dataset.autoStar = "1";
  s.textContent = " *";
  t.appendChild(s);
}

const isPhone = (el: Field) =>
  el instanceof HTMLInputElement && (el.dataset.guardType === "tel" || el.type === "tel" || PHONE_NAME.test(el.name)) &&
  !/cc$/i.test(el.name) && !el.parentElement?.querySelector('select[name$="cc"], select[name$="_cc"]');

const isOfficialEmail = (el: Field) => /official/i.test(labelOf(el)) && (el.dataset.guardType === "email" || /mail/i.test(el.name) || /mail/i.test(labelOf(el)));

/**
 * Turns an email / number / phone field into a text field (so "NA" can be typed) for good. React sets input.type on
 * every re-render, and each switch back to "email" threw the cursor to the start, so "abcd" was typed as "dcba";
 * the field ignores those writes from now on.
 */
function keepText(el: HTMLInputElement) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "type")!.set!.call(el, "text");
  Object.defineProperty(el, "type", { configurable: true, get: () => "text", set: () => {} });
}

/** Country codes offered in front of every phone field (India first). */
const CODES = ["+91", "+1", "+44", "+971", "+966", "+974", "+968", "+965", "+973", "+65", "+60", "+61", "+64", "+49", "+33", "+31", "+353", "+46", "+41", "+81", "+82", "+86", "+27", "+880", "+977", "+94", "+92"];
const ccOf = new WeakMap<HTMLInputElement, HTMLSelectElement>();
const setValue = (el: HTMLInputElement, v: string, notify = true) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
  if (notify) el.dispatchEvent(new Event("input", { bubbles: true }));
};

/** "+91 98765 43210" → { cc: "+91", num: "9876543210" }; a plain number keeps +91 (a leading 0 / 91 is dropped). */
function splitCode(v: string): { cc: string; num: string } {
  const t = v.trim();
  if (!t || NA.test(t)) return { cc: "+91", num: t };
  if (!t.startsWith("+")) {
    const d = t.replace(/[\s-]/g, "");
    const m = d.match(/^(?:0|91)?([6-9]\d{9})$/);
    return { cc: "+91", num: m ? m[1] : t };
  }
  const spaced = t.match(/^(\+\d{1,4})[\s-]+(.*)$/);
  if (spaced) return { cc: spaced[1], num: spaced[2].replace(/[\s-]/g, "") };
  const d = t.slice(1).replace(/[\s-]/g, "");
  const code = [...CODES].sort((a, b) => b.length - a.length).find((c) => d.startsWith(c.slice(1)));
  return code ? { cc: code, num: d.slice(code.length - 1) } : { cc: `+${d.slice(0, 2)}`, num: d.slice(2) };
}

/** Puts the country-code box in front of a phone field (once) and moves any code typed in the field into it. */
function attachCode(el: HTMLInputElement) {
  const have = ccOf.get(el);
  if (have?.isConnected && have.nextElementSibling === el) return have;
  const sel = document.createElement("select");
  sel.className = "input";
  sel.dataset.guardCc = "1";
  sel.setAttribute("aria-label", `${labelOf(el) || "Phone"} country code`);
  sel.style.cssText = "display:inline-block;width:4.6rem;margin-right:0.25rem;padding-left:0.35rem;padding-right:1.1rem;vertical-align:top";
  for (const c of CODES) sel.add(new Option(c, c));
  const { cc, num } = splitCode(el.value);
  if (!CODES.includes(cc)) sel.add(new Option(cc, cc));
  sel.value = cc;
  if (num !== el.value) setValue(el, num);
  el.style.display = "inline-block";
  el.style.width = "calc(100% - 4.85rem)";
  el.style.minWidth = "8.5rem";
  // In a table the cell grows to fit both, side by side.
  if (el.parentElement?.tagName === "TD") el.parentElement.style.whiteSpace = "nowrap";
  if (!el.placeholder || el.placeholder.startsWith("+")) el.placeholder = "98765 43210";
  sel.addEventListener("change", () => check(el));
  el.before(sel);
  ccOf.set(el, sel);
  return sel;
}

/** "9876543210" / "919876543210" → "+91 9876543210"; values that already have a code are left alone. */
function withIndiaCode(v: string) {
  const t = v.trim();
  if (!t || t.startsWith("+") || NA.test(t)) return t;
  const d = t.replace(/[\s-]/g, "");
  if (/^[6-9]\d{9}$/.test(d)) return `+91 ${d}`;
  if (/^0[6-9]\d{9}$/.test(d)) return `+91 ${d.slice(1)}`;
  if (/^91[6-9]\d{9}$/.test(d)) return `+91 ${d.slice(2)}`;
  return t;
}

function check(el: Field) {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
  const v = el.value.trim();
  let msg = "";
  // A section hidden from the student (e.g. company referrals for a fresher) isn't saved, so its old values can't block Save.
  const visible = !el.form || shown(el, el.form);
  if (visible && v && !NA.test(v)) {
    if (el instanceof HTMLInputElement && isPhone(el) && ccOf.has(el)) {
      const cc = ccOf.get(el)!.value;
      const num = v.startsWith("+") ? splitCode(v).num : v.replace(/[\s-]/g, "").replace(cc === "+91" ? /^0/ : /^$/, "");
      if (!/^\d{6,15}$/.test(num)) msg = "Enter the phone number in digits only — the country code is in the box in front (or NA).";
      else if (cc === "+91" && !/^[6-9]\d{9}$/.test(num)) msg = "An Indian mobile number has 10 digits (or NA).";
    } else if (isPhone(el) && !/^\+\d{1,4}[\s-]?\d[\d\s-]{5,15}$/.test(withIndiaCode(v))) msg = "Add the country code before the number, e.g. +91 98765 43210 (or NA).";
    else if (el.dataset.guardType === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) msg = "Enter a valid email address (or NA).";
    else if (el.dataset.guardType === "number" && !/^-?\d+([.,]\d+)?$/.test(v.replace(/,/g, ""))) msg = "Enter a number (or NA).";
    if (!msg && isOfficialEmail(el) && /@/.test(v) && isFreeMail(v)) msg = "An official email can't be a personal address (Gmail, Yahoo, Outlook…). Enter the work / institution email, or NA.";
  }
  if (el.validationMessage !== msg && (msg || el.dataset.guardMsg)) el.setCustomValidity(msg);
  if (msg) el.dataset.guardMsg = "1"; else delete el.dataset.guardMsg;
}

function scan() {
  // A code box whose phone field is gone (re-rendered away) goes too.
  for (const sel of Array.from(document.querySelectorAll<HTMLSelectElement>("select[data-guard-cc]"))) {
    const n = sel.nextElementSibling;
    if (!(n instanceof HTMLInputElement) || ccOf.get(n) !== sel) sel.remove();
  }
  for (const form of Array.from(document.forms)) {
    if (!isDataForm(form)) continue;
    for (const el of Array.from(form.elements) as Field[]) {
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) continue;
      if (!el.name || el.name.startsWith("$ACTION")) continue;
      if (el instanceof HTMLInputElement && SKIP_TYPES.has(el.dataset.guardType ?? el.type)) continue;
      if (el.disabled || (el as HTMLInputElement).readOnly || el.hasAttribute("data-optional")) continue;
      if (el instanceof HTMLSelectElement && !el.dataset.autoReq && !el.required && blankIsAnswer(el)) continue;
      // Email / number fields become text fields so "NA" can be typed; the checks above keep the format.
      if (el instanceof HTMLInputElement && (el.type === "email" || el.type === "number" || el.type === "url" || el.type === "tel")) {
        el.dataset.guardType = el.type;
        if (el.type === "email") el.inputMode = "email";
        if (el.type === "number") el.inputMode = "decimal";
        if (el.type === "tel") el.inputMode = "tel";
        keepText(el);
      }
      const want = shown(el, form);
      if (want && !el.required) { el.required = true; el.dataset.autoReq = "1"; }
      else if (!want && el.dataset.autoReq) { el.required = false; delete el.dataset.autoReq; }
      if (el.required) addStar(starTarget(el));
      if (el instanceof HTMLInputElement && isPhone(el) && el.type === "text" && want) attachCode(el);
      check(el);
    }
  }
}

export function FormGuard() {
  useEffect(() => {
    let queued = false;
    const later = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; scan(); });
    };
    scan();
    const mo = new MutationObserver(later);
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "style"] });
    const onInput = (e: Event) => { const el = e.target as Field; if (el?.form && isDataForm(el.form)) check(el); };
    // Leaving a phone field: add +91 to a plain Indian number.
    const onBlur = (e: Event) => {
      const el = e.target as Field;
      if (!(el instanceof HTMLInputElement) || !el.form || !isDataForm(el.form) || !isPhone(el)) return;
      const box = ccOf.get(el);
      if (box) {
        if (el.value.trim().startsWith("+") || /^(0|91)[6-9]\d{9}$/.test(el.value.replace(/[\s-]/g, ""))) {
          const { cc, num } = splitCode(el.value);
          if (![...box.options].some((o) => o.value === cc)) box.add(new Option(cc, cc));
          box.value = cc;
          setValue(el, num);
        }
        check(el);
        return;
      }
      const next = withIndiaCode(el.value);
      if (next !== el.value) {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        set.call(el, next);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
      check(el);
    };
    // Saving: country codes added, and "NA" in email / phone / number fields sent as blank (so it is never taken
    // for a real address or number), except in forms that keep NA as written (the student profile).
    const onSubmit = (e: Event) => {
      const form = e.target as HTMLFormElement;
      if (!isDataForm(form)) return;
      const keepNA = form.hasAttribute("data-keep-na");
      for (const el of Array.from(form.elements) as Field[]) {
        if (!(el instanceof HTMLInputElement) || !el.dataset.guardType && !isPhone(el)) continue;
        const box = isPhone(el) ? ccOf.get(el) : undefined;
        if (box) {
          // Sent as "+91 9876543210"; the field shows the number alone again right after.
          const typed = el.value;
          const t = typed.trim();
          if (t && !NA.test(t)) {
            const { cc, num } = t.startsWith("+") ? splitCode(t) : { cc: box.value, num: t.replace(/[\s-]/g, "").replace(box.value === "+91" ? /^0/ : /^$/, "") };
            setValue(el, `${cc} ${num}`, false);
            window.setTimeout(() => { if (el.isConnected && el.value === `${cc} ${num}`) setValue(el, typed, false); }, 0);
          }
        } else if (isPhone(el)) el.value = withIndiaCode(el.value);
        if (!keepNA && NA.test(el.value)) el.value = "";
      }
    };
    document.addEventListener("input", onInput, true);
    document.addEventListener("focusout", onBlur, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      mo.disconnect();
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("focusout", onBlur, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, []);
  return null;
}
