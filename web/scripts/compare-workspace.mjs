// Usage: node scripts/compare-workspace.mjs /path/to/client.html
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

function source(path) {
  // Embedded module templates use JSON-escaped opening brackets.
  return readFileSync(path, "utf8")
    .replaceAll("\\u003c", "<")
    .replaceAll("\\u003e", ">");
}

const reference = source(process.argv[2]);
const workspace = source(new URL("../public/workspace.txt", import.meta.url));

function compare(label, pattern, removed = [], added = []) {
  function inventory(html, exclusions) {
    const entries = html.match(pattern) ?? [];
    for (const item of exclusions) {
      const index = entries.indexOf(item);
      assert.notEqual(index, -1, item);
      entries.splice(index, 1);
    }
    assert.ok(entries.length);
    return entries.sort();
  }
  const expected = inventory(reference, removed);
  assert.deepEqual(inventory(workspace, added), expected, label);
  console.log(label, expected.length, "matching occurrences");
}

compare(
  "Control templates",
  /<(?:input|select|textarea)\b[^>]*>/gi,
  [
    '<select onchange="mv360Role(this.value)">',
    "<input name=\"${k}\" type=\"${k==='Email'?'email':'tel'}\" value=\"${E(s[k])}\" ${l?'disabled':''} oninput=\"syncPairs(this.form)\">",
    '<select aria-label="Demo student" onchange="mv360Open(this.value)">',
  ],
  [
    // Super Admin directory filters are additional to the client's profile controls.
    '<input type="search" placeholder="Search student list" aria-label="Search student list" style="min-width:200px">',
    '<select aria-label="Course">',
    '<select aria-label="Show records">',
    '<select aria-label="Status">',
    "<input autofocus>",
    '<input name="Mobile country code" aria-label="Mobile country code" type="tel" list="mvDialCodes" placeholder="+91" title="Country code, e.g. +91 India or +1 USA" pattern="[+][1-9][0-9]{0,2}" required style="flex:0 0 4.6rem;min-width:0" value="${E(cc)}" ${l?\'disabled\':\'\'}>',
    '<input name="${k}" type="${k===\'Email\'?\'email\':\'tel\'}" value="${E(number)}" ${l?\'disabled\':\'\'} oninput="syncPairs(this.form)"${mobile?\' id="mvPrimaryPhone" aria-label="Primary mobile / WhatsApp" style="min-width:0;flex:1" onchange="splitMobile(this)"\':\'\'}>',
  ],
);
compare(
  "Field helper expressions",
  /\b(?:field|fields|selectField|inp|input|form|F|fld)\([^\n)]*\)/gi,
);
compare(
  "Named function declarations",
  /function \w+\(/g,
  [],
  ["function askUser("],
);
