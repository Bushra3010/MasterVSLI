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
    // Private tenant profile link; confidential incident report form.
    '<input id="mvLinkBox" readonly style="flex:1;min-width:260px" value="${esc(linkOf(p))}">',
    "<select name=Contact>",
    "<select name=Topic required>",
    "<textarea name=Details required maxlength=3000 rows=5>",
    // Languages are picked from a list.
    `<input type=checkbox value="'+E(v)+'" checked>`,
    `<input type=checkbox value="'+E(x)+'" '+(picked.has(x)?'checked':'')+'>`,
    '<input type=text placeholder="Other language" aria-label="Other language">',
    // Current address: same as permanent, PG / hostel, or other
    `<input type="radio" class="mvAddrOpt" name="mvCurrentAddress" value="\${v}" \${locked?'disabled':''}>`,
    // Company drive: primary or alternate mobile and email for HR; an alternate can be typed on the card.
    `<input type="radio" name="'+name+'" value="'+E(v)+'" '+(v===sel?'checked':'')+' required>`,
    `<input type="radio" name="'+name+'" value="__alt" required>`,
    `<input class="mvDriveAlt" name="'+name+'Alt" type="'+type+'" '+rule+' placeholder="'+hint+'" aria-label="Alternate '+name.toLowerCase()+'">`,
    // Apply for Documents: college and post-college templates, filled from the record and editable.
    `<input class="mvDocIn'+(a&&v&&now!==v?' mvDocMoved':'')+'" data-doc="'+k+'" data-f="'+E(f)+'" value="'+E(now)+'" data-was="'+E(v||'')+'" '+(lock?'disabled':'')+'>`,
    `<input type="date" class="mvDocIn" data-doc="'+k+'" data-f="End" value="'+E(v.End||'')+'" data-was="'+E(r.End)+'" aria-label="End date" '+(lock?'disabled':'')+'>`,
    `<input type="date" class="mvDocIn" data-doc="'+k+'" data-f="Start" value="'+E(v.Start||'')+'" data-was="'+E(r.Start)+'" aria-label="Start date" '+(lock?'disabled':'')+'>`,
    // Attendance in the client's IN / OUT format: month, date and present / not present filters.
    `<input type=date value="'+E(day)+'" max="'+today()+'" onchange="mvAttDay=this.value;draw()">`,
    `<input type=month value="'+E(month)+'" max="'+today().slice(0,7)+'" onchange="mvAttMonth=this.value;draw()">`,
    '<select onchange="mvAttShow=this.value;draw()">',
    // Super Admin directory filters are additional to the client's profile controls.
    '<input type="search" placeholder="Search student list" aria-label="Search student list" style="min-width:200px">',
    '<select aria-label="Course">',
    '<select aria-label="Show records">',
    '<select aria-label="Status">',
    "<input autofocus>",
    // Shown only while the live college list is empty.
    '<input name="Name" aria-label="College name" placeholder="College name" maxlength="150" required>',
    '<input name="City" aria-label="City" placeholder="City" maxlength="80">',
    // Sample file and bulk upload on every list
    `<input type=file accept=".xlsx,.csv" hidden onchange="mvBulkFile('+JSON.stringify(n).replace(/"/g,'&quot;')+',this)">`,
    // Details sent to a company's HR, chosen per drive
    `<input type="checkbox" name="part" value="'+E(k)+'" '+(hide.includes(k)?'':'checked')+'>`,
    '<select name="upto">',
    // A lead is admitted into an existing ERP course.
    '<select name="Course" required>',
    // In-dropdown option manager
    '<input name=months type=number min=1 max=60 value=6 required title="Duration in months" aria-label="Duration in months">',
    `<input name=value maxlength=80 required placeholder="'+(course?'New course name':'New option')+'">`,
    '<input name="Mobile country code" aria-label="Mobile country code" type="tel" list="mvDialCodes" placeholder="+91" title="Country code, e.g. +91 India or +1 USA" pattern="[+][1-9][0-9]{0,2}" required style="flex:0 0 4.6rem;min-width:0" value="${E(cc)}" ${l?\'disabled\':\'\'}>',
    '<input name="${k}" type="${k===\'Email\'?\'email\':\'tel\'}" value="${E(number)}" ${l?\'disabled\':\'\'} oninput="syncPairs(this.form)"${mobile?\' id="mvPrimaryPhone" aria-label="Primary mobile / WhatsApp" style="min-width:0;flex:1" onchange="splitMobile(this)"\':\'\'}>',
  ],
);
compare(
  "Field helper expressions",
  /\b(?:field|fields|selectField|inp|input|form|F|fld)\([^\n)]*\)/gi,
  // The ERP course sets validity and the Finance tab holds the fee plan.
  ["inp('Fee',0,'number')", "inp('Validity months',6,'number')"],
  ["inp('Reference details','','text',true)", "inp('Required by','','date',true)", "inp('Term','','text',false)",
    // Confidential report, tenant contact details and earlier companies.
    "field('Incident date','','date')", "field('Person involved (if known)", "field('Place')",
    "field(`profiles.${i}.${k}`,p[k]??'',t||'text')",
    "inp('Company','Company')", "inp('From','From','date')", "inp('To','To','date')"],
);
compare(
  "Named function declarations",
  /function \w+\(/g,
  [],
  [
    "function askUser(",
    // Profile and reward tabs.
    "function show(",
    "function showReward(",
    // Institute course master and skill matrix, kept from the previous approved HTML.
    ...["close", "list", "move", "persist", "pickCourse", "pickInstitute", "render", "set", "show", "trainer"].map((name) => "function " + name + "("),
    // Embedded College and Tenant modules exchange records with the ERP by message.
    // Ten-column chooser
    "function close(",
    "function preset(",
    "function store(",
    // In-dropdown option manager
    ...["keyOf", "sync", "scan", "close", "store", "open", "say", "paint"].map((name) => "function " + name + "("),
    // Attendance grids and the blank start for live tenant records
    // Save on every profile page, and the language picker
    // One saved assessment per previous institute
    "function collect(",
    // Hide database ids beside names; default 10th / 12th / UG education rows
    "function mvId(",
    "function mvRef(",
    "function mvEduDefaults(",
    "function fit(",
    // Current address: same as permanent, PG / hostel, or other
    "function mvCurrentAddress(",
    "function rows(",
    "function apply(",
    // College contact autofill; job From / To dates and separate career gaps
    "function mvRefFill(",
    "function span(",
    "function mvWorkDates(",
    "function mvInstituteHistory(",
    "function run(",
    "function mvValidityReminder(",
    "function mvCanExtend(",
    "function mvXlsx(",
    "function mvDriveSheet(",
    "function mvSheetFile(",
    // Resume library with lock; profile photo in the circle
    "function library(",
    "function csvRows(",
    "function ensure(",
    "function xlsxRows(",
    "function small(",
    "function mvValidityGrid(",
    "function table(",
    "function keep(",
    "function langOpen(",
    "function monthly(",
    "function register(",
    "function mvTenantClean(",
    // Fixed education rows and references, marks out of, local guardian, companies, ID upload,
    // Terms & Conditions images, confidential reports and the tenant's own profile link
    ...["mvGuardianPanel", "mvGuardianSync", "mvIdUpload", "mvJobs", "mvMarks", "mvPro", "mvRefs", "mvSelect", "mvTenantExtras", "mvTerms", "refTable", "reportList", "shrink"].map((name) => "function " + name + "("),
    "function quiet(",
    "function college(",
    "function tenant(",
  ],
);
