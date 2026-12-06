"use client";

import { useEffect } from "react";
import { isFreeMail } from "@/lib/email-rules";

/**
 * Every data-entry form in the ERP (staff and student portal) follows the same rules, so nothing is saved half-filled:
 *
 *  - Every field shown is required, with a red * on its label (or its table column). "NA" (not applicable) is accepted
 *    in text, email, phone and number fields. A field can opt out with data-optional (e.g. the end date of a current job).
 *  - Phone numbers carry a country code: a plain 10-digit Indian number gets "+91 " when the field is left; anything
 *    else without a "+" code is refused.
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
  if (v && !NA.test(v)) {
    if (isPhone(el) && !/^\+\d{1,4}[\s-]?\d[\d\s-]{5,15}$/.test(withIndiaCode(v))) msg = "Add the country code before the number, e.g. +91 98765 43210 (or NA).";
    else if (el.dataset.guardType === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) msg = "Enter a valid email address (or NA).";
    else if (el.dataset.guardType === "number" && !/^-?\d+([.,]\d+)?$/.test(v.replace(/,/g, ""))) msg = "Enter a number (or NA).";
    if (!msg && isOfficialEmail(el) && /@/.test(v) && isFreeMail(v)) msg = "An official email can't be a personal address (Gmail, Yahoo, Outlook…). Enter the work / institution email, or NA.";
  }
  if (el.validationMessage !== msg && (msg || el.dataset.guardMsg)) el.setCustomValidity(msg);
  if (msg) el.dataset.guardMsg = "1"; else delete el.dataset.guardMsg;
}

function scan() {
  for (const form of Array.from(document.forms)) {
    if (!isDataForm(form)) continue;
    for (const el of Array.from(form.elements) as Field[]) {
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) continue;
      if (!el.name || el.name.startsWith("$ACTION")) continue;
      if (el instanceof HTMLInputElement && SKIP_TYPES.has(el.dataset.guardType ?? el.type)) continue;
      if (el.disabled || (el as HTMLInputElement).readOnly || el.hasAttribute("data-optional")) continue;
      // Email / number fields become text fields so "NA" can be typed; the checks above keep the format.
      if (el instanceof HTMLInputElement && (el.type === "email" || el.type === "number" || el.type === "url" || el.type === "tel")) {
        el.dataset.guardType = el.type;
        if (el.type === "email") el.inputMode = "email";
        if (el.type === "number") el.inputMode = "decimal";
        if (el.type === "tel") el.inputMode = "tel";
        el.type = "text";
      }
      const want = shown(el, form);
      if (want && !el.required) { el.required = true; el.dataset.autoReq = "1"; }
      else if (!want && el.dataset.autoReq) { el.required = false; delete el.dataset.autoReq; }
      if (el.required) addStar(starTarget(el));
      if (el instanceof HTMLInputElement && isPhone(el) && !el.placeholder) el.placeholder = "+91 98765 43210";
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
        if (isPhone(el)) el.value = withIndiaCode(el.value);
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
