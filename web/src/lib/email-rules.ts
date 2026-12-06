/** Free / personal mail providers: not accepted where an official (work or institution) email is asked for. */
const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "ymail.com", "rocketmail.com", "outlook.com", "outlook.in",
  "hotmail.com", "hotmail.co.in", "live.com", "live.in", "msn.com", "rediffmail.com", "rediff.com", "icloud.com", "me.com", "mac.com",
  "aol.com", "protonmail.com", "proton.me", "pm.me", "gmx.com", "gmx.net", "mail.com", "zohomail.com", "zohomail.in", "yandex.com",
  "tutanota.com", "inbox.com", "fastmail.com",
]);
export const isFreeMail = (email: string) => FREE_MAIL.has(email.trim().toLowerCase().split("@")[1] ?? "");
