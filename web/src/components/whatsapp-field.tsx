"use client";

import { useId, useState } from "react";
import { COUNTRY_CODES } from "@/lib/phone";

/** Country code picker (+91 India by default) for a phone number. */
export function CountryCodeSelect({ name, value, label }: { name: string; value?: string | null; label: string }) {
  const v = value || "+91";
  const codes = COUNTRY_CODES.some(([c]) => c === v) ? COUNTRY_CODES : [[v, v] as const, ...COUNTRY_CODES];
  return (
    <select name={name} defaultValue={v} aria-label={label} className="input w-[6.5rem] shrink-0 px-1.5">
      {codes.map(([c, country]) => <option key={`${c}-${country}`} value={c}>{c} {country === c ? "" : country}</option>)}
    </select>
  );
}

/** Country code + number in one row, e.g. Mobile: [+91 India ▾] [9876543210]. */
export function PhoneField({ label, name, ccName, value, cc, required, className }: {
  label: string; name: string; ccName: string; value?: string | null; cc?: string | null; required?: boolean; className?: string;
}) {
  const uid = useId();
  return (
    <div className={className}>
      <label className="label" htmlFor={uid}>{label}{required && <span className="text-red-600"> *</span>}</label>
      <div className="flex gap-1.5">
        <CountryCodeSelect name={ccName} value={cc} label={`${label} country code`} />
        <input id={uid} name={name} type="tel" inputMode="tel" defaultValue={value ?? ""} required={required} maxLength={15} className="input min-w-0 flex-1" />
      </div>
    </div>
  );
}

/**
 * "Is your WhatsApp number the same as your mobile number?" — Yes keeps WhatsApp on the mobile number,
 * No asks for the separate WhatsApp number with its own country code.
 * Posts extra.whatsapp_same (yes / no), extra.whatsapp and extra.whatsapp_cc.
 */
export function WhatsAppField({ same = true, number, cc, className }: { same?: boolean; number?: string | null; cc?: string | null; className?: string }) {
  const [isSame, setSame] = useState(same);
  const uid = useId();
  return (
    <div className={className ?? "sm:col-span-2"}>
      <span className="label" id={`${uid}-q`}>Is your WhatsApp number the same as your mobile number? <span className="text-red-600">*</span></span>
      <div role="radiogroup" aria-labelledby={`${uid}-q`} className="flex h-9 items-center gap-4 text-sm">
        {([["yes", "Yes"], ["no", "No"]] as const).map(([v, l]) => (
          <label key={v} className="inline-flex cursor-pointer items-center gap-1.5">
            <input type="radio" name="extra.whatsapp_same" value={v} checked={isSame === (v === "yes")} onChange={() => setSame(v === "yes")} />
            {l}
          </label>
        ))}
      </div>
      {!isSame && (
        <div className="mt-2">
          <label className="label" htmlFor={`${uid}-n`}>WhatsApp number <span className="text-red-600">*</span></label>
          <div className="flex gap-1.5">
            <CountryCodeSelect name="extra.whatsapp_cc" value={cc} label="WhatsApp country code" />
            <input id={`${uid}-n`} name="extra.whatsapp" type="tel" inputMode="tel" required defaultValue={number ?? ""} maxLength={15}
              pattern="[0-9 \-]{6,15}" title="Phone number without the country code" placeholder="WhatsApp number" className="input min-w-0 flex-1" />
          </div>
        </div>
      )}
    </div>
  );
}
