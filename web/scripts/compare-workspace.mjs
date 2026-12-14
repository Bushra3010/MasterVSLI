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
    '<select aria-label="Demo student" onchange="mv360Open(this.value)">',
  ],
  ["<input autofocus>"],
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
