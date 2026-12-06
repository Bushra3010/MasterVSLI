/** Country calling codes for phone / WhatsApp numbers (India first, then the countries students most often come from). */
export const COUNTRY_CODES: readonly (readonly [string, string])[] = [
  ["+91", "India"], ["+1", "USA / Canada"], ["+44", "UK"], ["+971", "UAE"], ["+65", "Singapore"], ["+61", "Australia"],
  ["+49", "Germany"], ["+966", "Saudi Arabia"], ["+974", "Qatar"], ["+968", "Oman"], ["+965", "Kuwait"], ["+973", "Bahrain"],
  ["+60", "Malaysia"], ["+81", "Japan"], ["+82", "South Korea"], ["+86", "China"], ["+886", "Taiwan"], ["+33", "France"],
  ["+31", "Netherlands"], ["+353", "Ireland"], ["+46", "Sweden"], ["+41", "Switzerland"], ["+64", "New Zealand"],
  ["+977", "Nepal"], ["+880", "Bangladesh"], ["+94", "Sri Lanka"], ["+27", "South Africa"], ["+234", "Nigeria"], ["+254", "Kenya"],
];

/** A country code as typed or picked → "+<digits>", defaulting to +91. */
export const cleanCc = (cc?: string | null) => {
  const d = String(cc ?? "").replace(/\D/g, "").slice(0, 4);
  return d ? `+${d}` : "+91";
};

/** Number with its country code for display, e.g. "+1 4155550100". */
export const withCc = (phone?: string | null, cc?: string | null) => {
  const p = (phone ?? "").trim();
  if (!p) return "";
  if (/^(na|n\/a)$/i.test(p)) return "NA";
  return p.startsWith("+") ? p : `${cleanCc(cc)} ${p}`; // typed with its own code (+91 …)
};

/**
 * Digits for wa.me / the WhatsApp API: country code + number. A +91 number keeps the old rules
 * (10 digits → 91…; a number already starting with 91 is left alone).
 */
export function waDigits(phone?: string | null, cc?: string | null) {
  const d = String(phone ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (String(phone).trim().startsWith("+")) return d.length >= 8 ? d : null; // typed with its own code
  const code = cleanCc(cc).slice(1);
  if (code === "91") {
    if (d.length === 10) return "91" + d;
    if (d.length === 12 && d.startsWith("91")) return d;
    return d.length >= 11 ? d : null;
  }
  const local = d.replace(/^0+/, "");
  if (local.startsWith(code) && local.length > code.length + 6) return local; // already includes the code
  return local.length >= 4 ? code + local : null;
}
