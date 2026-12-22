import { workspaceMenu, workspaceModule } from "../src/lib/workspace-menu.ts";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require("jsdom");

let html = require("fs").readFileSync("public/workspace.txt", "utf8");
function boot(role, data, options = {}) {
  const dom = new JSDOM(
    html.replace("__ERP_BOOT__", () =>
      JSON.stringify({ role, data, ...options }),
    ),
    {
      url: "https://demo.invalid",
      runScripts: "dangerously",
      virtualConsole: new VirtualConsole().on("jsdomError", (e) => {
        throw e;
      }),
      beforeParse(w) {
        w.scrollTo = () => {};
        const observers = new Set();
        w.MutationObserver = class extends w.MutationObserver {
          constructor(handler) {
            super(handler);
            observers.add(this);
          }
        };
        const close = w.close.bind(w);
        w.close = () => {
          for (const observer of observers) observer.disconnect();
          close();
        };
        w.HTMLCanvasElement.prototype.getContext = () => ({
          measureText: () => ({ width: 0 }),
        });
        w.HTMLDialogElement.prototype.showModal = function () {
          this.open = true;
        };
        w.HTMLDialogElement.prototype.close = function () {
          this.open = false;
        };
        Object.assign(w, {
          structuredClone,
          ResizeObserver: class {
            observe() {}
          },
          CSS: { escape: (x) => x },
          requestAnimationFrame: () => 0,
        });
      },
    },
  );
  let w = dom.window;
  if (html.includes("__ERP_BOOT__"))
    w.eval('erpDialog.confirm=async()=>true;erpDialog.prompt=async()=>"Ready"');
  return w;
}
const current = html;
html = require("fs").readFileSync(process.argv[2], "utf8");
// Only execute the reviewed client fixture. Never run arbitrary supplied HTML.
assert.equal(
  createHash("sha256").update(html).digest("hex"),
  "a29f481b8c1dc65794a2c630d22161ce43b15ca44c4f02ee9338af112a21f129",
);
// The client’s inline handlers shadow the global helper with button.form.
html = html
  .replaceAll("`form('Publish learning'", "`window.form('Publish learning'")
  .replaceAll("`form('HR feedback'", "`window.form('HR feedback'");
// The original editor is inline, while its video handler looks in an empty dialog.
html = html
  .replaceAll(
    "$('dlg').querySelector('form')",
    "$('inlineEditor').querySelector('form')",
  )
  .replaceAll("f.Scope.value", "f.elements.namedItem('Scope').value")
  .replaceAll("f.Targets.", "f.elements.namedItem('Targets').");
const wide = [];
const ref = boot("Super Admin", {});
html = current;
for (const role of ["Super Admin", "Admin", "Student"]) {
  ref.mv360Role(role);
  const data = ref.eval("D");
  const app = boot(role, data);
  assert.equal(
    app.eval("expiry({validityEnd:'2027-01-30',mvExtensionDays:3})"),
    "2027-02-02",
  );
  assert.equal(
    app.document.documentElement.classList.contains("demoMode"),
    false,
  );
  const buttons = (w) =>
    [...w.document.querySelectorAll("#side button")].map((e) =>
      e.textContent.trim(),
    );
  // Developer reference holds the standalone prototypes and their sample data, so only the demo lists it.
  const live = (name) => name !== "Developer reference";
  const menu = buttons(ref).filter(live);
  // Confidential incident reports are the ERP's own page, for Super Admin only.
  const own = (name) => name !== "Confidential Reports";
  assert.equal(buttons(app).includes("Confidential Reports"), role === "Super Admin");
  assert.deepEqual(buttons(app).filter(own), menu);
  const demo = boot(role, { ...data, demoMode: true });
  assert.deepEqual(buttons(demo).filter(own), buttons(ref));
  demo.close();
  if (role === "Super Admin") {
    assert.deepEqual(workspaceMenu.filter(live).filter(own), menu);
    const unified = boot(role, data, {
      unified: true,
      initialModule: "Student",
    });
    assert.equal(unified.eval("page"), "Student");
    const directory = unified.document.querySelector(".erpDirectory");
    assert.ok(directory);
    const search = directory.querySelector("input");
    search.value = "not-a-student-id-xyz";
    search.dispatchEvent(new unified.Event("input"));
    assert.match(directory.textContent, /No matching records/);
    search.value = "";
    search.dispatchEvent(new unified.Event("input"));
    assert.equal(directory.querySelectorAll("tbody tr").length, Math.min(20,data.students.length));
    directory.querySelector("#erpAdmit").click();
    assert.match(unified.document.querySelector("#inlineEditor").textContent, /New admission/i);
    const editor = unified.document.querySelector("#inlineEditor");
    const form = editor.querySelector("form");
    const course = form.querySelector("select[name=Course]");
    assert.ok(course.required && course.options.length > 1);
    editor.querySelector("button[type=button]").click();
    assert.equal(unified.document.querySelector("#inlineEditor"), null);
    directory.querySelector("tbody button").click();
    assert.equal(unified.eval("tab"), "Personal");
    const profile = unified.document.querySelector("#main");
    assert.ok(profile.querySelector("#wholePersonal"));
    const selected = unified.eval("sid");
    const labels = ["Overview","Personal Information","Education","Professional","Admission","Training","Attendance","Finance","Placement","Resumes & Certificates","Earnings & Rewards","Access Management","Requests & Support","History"];
    for (const [index,label] of labels.entries()) {
      const tabs = profile.querySelectorAll(".profileTabs button");
      assert.equal(tabs[index].textContent, label);
      tabs[index].click();
      assert.equal(profile.querySelector(".profileTabs button.active").textContent, label);
      assert.equal(unified.eval("sid"),selected);
    }
    profile.querySelector(".directoryHead button:last-child").click();
    assert.equal(unified.eval("tab"), "360 Summary");
    profile.querySelector(".directoryHead button:last-child").click();
    assert.equal(unified.eval("tab"), "Personal");
    const back = () => unified.document.querySelector(".directoryHead button").click();
    back();
    unified.document.querySelector("#erpAdmit").click();
    const admission = unified.document.querySelector("#inlineEditor form");
    admission.elements.namedItem("Name").value = "Demo admission";
    admission.elements.namedItem("Course").selectedIndex = 1;
    admission.dispatchEvent(new unified.Event("submit", {cancelable:true}));
    assert.ok(admission.querySelector("button.primary").disabled);
    const result = (fields) => unified.dispatchEvent(new unified.MessageEvent("message", {
      source: unified.parent, data: {kind:"admissionResult", ...fields},
    }));
    unified.alert = () => {};
    result({error:"Duplicate student"});
    assert.equal(admission.querySelector("button.primary").disabled, false);
    admission.dispatchEvent(new unified.Event("submit", {cancelable:true}));
    const id = "11111111-2222-3333-4444-555555555555";
    result({id, enrolment:"MV-TEST", months:6, course:"VLSI", joining:"2026-12-18"});
    assert.equal(unified.eval("sid"),id);
    assert.ok(!unified.document.querySelector("#main").textContent.includes(id));
    unified.eval("tab='Overview';draw()");
    assert.ok(!unified.document.querySelector("#main").textContent.includes("+ Admission"));
    back();
    assert.ok(unified.document.querySelector("#erpAdmit"));
    for (const selector of ["header", "#side", "#mvSideGrip"]) {
      const el = unified.document.querySelector(selector);
      if (el)
        assert.equal(unified.getComputedStyle(el).display, "none", selector);
    }
    for (const name of workspaceMenu.filter(live)) {
      const hash = "#" + encodeURIComponent(name);
      assert.equal(workspaceModule(hash), name);
      unified.dispatchEvent(
        new unified.MessageEvent("message", {
          source: unified.parent,
          data: { kind: "navigate", name },
        }),
      );
      assert.equal(unified.eval("page"), name);
    }
    unified.close();
  }
  console.log(role, menu.length, "sidebar entries");
  let count = 0,
    total = 0;
  const pages = [
    ...menu.map((n) => [n, null]),
    ...ref.eval("sections.concat(extraPages)").map((t) => ["Student", t]),
    ...(role === "Student"
      ? []
      : ref.eval("officePages").map((p) => [p, "Personal"])),
  ];
  for (const [page, tab] of pages) {
    function get(w) {
      if (tab === null) {
        const button = [...w.document.querySelectorAll("#side button")].find(
          (b) => b.textContent.trim() === page,
        );
        assert.ok(button, page);
        button.click();
      } else
        w.eval(
          "page=" +
            JSON.stringify(page) +
            ";tab=" +
            JSON.stringify(tab) +
            ";draw()",
        );
      return controls(w.document.querySelector("#main"));
    }
    function controls(root) {
      return [...root.querySelectorAll("input,select,textarea")]
        .filter((e) => e.name !== "Mobile country code")
        // The attendance month, date and present / not present filters are the ERP's own.
        .filter((e) => !e.closest(".mvAttBar") && !e.closest("section")?.querySelector(".mvAttReg") && !e.classList.contains("mvJobOther") && !e.classList.contains("mvAddrOpt") && !e.classList.contains("mvDocIn"))
        // Local guardian, Terms & Conditions images and earlier companies are the ERP's own.
        .filter((e) => !e.closest(".mvGuardian,.mvTerms,.mvJobs,.mvBulk"))
        // Education and its references follow the office's rules (checked below), not the client's free rows.
        .filter((e) => !/^(Education|College contacts)/.test(e.closest("section")?.querySelector("h3")?.textContent.trim() ?? ""))
        // Career gaps moved from Education to Professional, where a job also has From / To dates.
        .filter((e) => e.closest("section")?.querySelector("h3")?.textContent.trim() !== "Career gaps" && !e.closest(".mvWork"))
        .map((e) => [
          e.tagName,
          e.type,
          e.name,
          // Family occupation offers choices, and row names (Father, Permanent…) are fixed labels in the ERP.
          e.dataset.key === "Occupation" ? "" : e.placeholder,
          e.required,
          e.classList.contains("mvFixed") ? false : e.readOnly,
          e.disabled,
          e.maxLength,
          e.pattern,
          // The Government ID says exactly which files are accepted.
          e.id === "wholeID" ? "" : e.accept,
          e.min,
          e.multiple,
          e.labels?.[0]?.firstChild?.nodeValue?.trim(),
          // Admins also get an entry that opens the option manager.
          e.options ? [...e.options].filter((o) => o.value !== "__mv_manage__").map((o) => o.textContent.trim()) : null,
          e.max,
        ]);
    }
    let a = get(ref);
    let b = get(app);
    // The inline certificate row also asks for the detail each document type needs.
    if (role === "Student" && [page, tab].includes("Certificates"))
      b = b.filter(
        (field) =>
          !["Required by", "Term", "Reference details"].includes(field[2]),
      );
    // Student ID card, internship offer and completion letters and the experience letter are applied
    // from the "Apply for documents" tables (college / post-college templates), so the list of other
    // documents has four fewer rows of type, start, end and purpose.
    if (role === "Student" && [page, tab].includes("Certificates")) {
      assert.equal(b.length, a.length - 4 * 4, "Certificates: other documents");
      a = a.slice(0, b.length);
    }
    if (page === "Student" && app.eval("sections").includes(tab)) {
      const main = app.document.querySelector("#main");
      if (role !== "Student")
        assert.equal(main.querySelectorAll("nav button").length, 14, tab);
      if (["Overview", "Fees"].includes(tab))
        assert.doesNotMatch(main.textContent, /NaN|undefined%/);
    }
    // Employment status comes first, and a fresher's other fields are closed.
    if (page === "Student" && tab === "Professional") {
      const main = app.document.querySelector("#main");
      const status = main.querySelector('[name="Employment status"]');
      if (status && !status.disabled) {
        const others = [...status.form.elements].filter((e) => e !== status && e.name);
        const was = status.value;
        status.value = "Fresher";
        status.dispatchEvent(new app.Event("change"));
        assert.ok(others.every((e) => e.disabled));
        status.value = was === "Fresher" ? "Working" : was;
        status.dispatchEvent(new app.Event("change"));
        assert.ok(others.some((e) => !e.disabled));
        b = get(app);
      }
      for (const list of [a, b]) {
        for (const field of list) field[6] = false;
        list.sort((x, y) => String(x[2]).localeCompare(String(y[2])));
      }
    }
    // Only 10th, 12th and UG are fixed; the level of any other row is PG or PhD. References cannot change level.
    if (page === "Student" && tab === "Education" && app.eval("canEditProfile()")) {
      const main = app.document.querySelector("#main");
      assert.deepEqual([...main.querySelectorAll("tr")].map((r) => r.cells[0]?.textContent.trim()).filter((t) => ["10th", "12th / PUC", "UG"].includes(t)).slice(0, 3), ["10th", "12th / PUC", "UG"]);
      assert.equal(main.querySelector('select[aria-label="Level"]'), null);
      for (const e of main.querySelectorAll('[aria-label^="Level (PG"]'))
        assert.ok([...e.options].every((o) => !["10th", "UG", "12th / PUC"].includes(o.value)));
    }
    // Professional Details lists industry job titles in the ERP, not the client's college posts.
    if (page === "Student" && tab === "Professional")
      for (const list of [a, b])
        for (const field of list) if (field[2] === "Designation") field[13] = null;
    for (const field of a)
      if (field[2] === "Blood group" && field[13])
        field[13].push("Bombay (hh / Oh)", "Others");
    total += a.length;
    assert.deepEqual(b, a, [role, page, tab].join(" / "));
    count++;
    if (tab === null && role !== "Student") {
      const actions = (w) =>
        [...w.document.querySelectorAll("button")].filter((b) =>
          b.textContent.trim().startsWith("+ "),
        );
      if (
        page === "Student" &&
        !actions(ref).length &&
        actions(app)[0]?.textContent === "+ Admission"
      ) {
        ref.newStudent();
        actions(app)[0].click();
        assert.deepEqual(
          controls(app.document.querySelector("#inlineEditor")),
          controls(ref.document.querySelector("#inlineEditor")),
        );
        for (const w of [app, ref]) w.document.querySelector("#dlg").close();
        continue;
      }
      assert.deepEqual(
        actions(app).map((x) => x.textContent),
        actions(ref).map((x) => x.textContent),
        page,
      );
      for (const [i, btn] of actions(ref).entries()) {
        function open(w, b) {
          b.click();
          const modal = w.document.querySelector("#dlg");
          const result = controls(
            w.document.querySelector("#inlineEditor") ||
              (modal?.open ? modal : w.document.querySelector("#main")),
          );
          modal?.close();
          return result;
        }
        const expected = open(ref, btn),
          actual = open(app, actions(app)[i]);
        // Production uploads replace the prototype's tab-only media.
        for (const field of expected)
          if (field[2] === "Video" && field[12] === "Local video or PDF (demo)")
            field[12] = "Local video or PDF (up to 5 MB)";
        assert.deepEqual(actual, expected, page + " " + btn.textContent);
        total += expected.length;
        count++;
      }
    }
  }
  for (const [page, tab] of pages) {
    app.eval("page=" + JSON.stringify(page) + ";tab=" + JSON.stringify(tab ?? "Personal") + ";draw()");
    // Every grid shows at most ten columns; the rest sit behind its Columns button.
    await new Promise((resolve) => setTimeout(resolve, 250));
    for (const table of app.document.querySelectorAll("#main table")) {
      const widest = Math.max(
        0,
        ...[...table.rows].map(
          (row) =>
            [...row.cells]
              .filter((cell) => !cell.classList.contains("mvhidden"))
              .reduce((sum, cell) => sum + cell.colSpan, 0),
        ),
      );
      if (widest > 10) wide.push([role, page, tab, widest, table.className, table.rows[0]?.textContent.trim().slice(0, 80)].join(" | "));
    }
  }
  if (role === "Student") {
    app.eval(
      "Object.assign(student(),{Joining:'',validityEnd:'', 'Validity months':''});page='Student';tab='Admission';draw()",
    );
    assert.doesNotMatch(
      app.document.querySelector("#main").textContent,
      /NaN|Invalid Date/,
    );
  }
  if (role !== "Student") {
    // Dropdown options are added and removed from the dropdown itself.
    app.eval("student().locked=false;page='Student';tab='Personal';draw()");
    await new Promise((resolve) => setTimeout(resolve, 600));
    const gender = app.document.querySelector('#wholePersonal select[name="Gender"]');
    const before = gender.value, count = gender.options.length;
    assert.equal(gender.options[count - 1].value, "__mv_manage__");
    gender.value = "__mv_manage__";
    gender.dispatchEvent(new app.Event("change", { bubbles: true }));
    assert.equal(gender.value, before);
    const manager = app.document.querySelector(".mvOptMenu");
    manager.querySelector("input").value = "QA option";
    manager.querySelector("form").dispatchEvent(new app.Event("submit", { cancelable: true }));
    assert.ok(app.eval("choices.Gender.includes('QA option')&&D.profileOptions.Gender.includes('QA option')"));
    assert.equal(gender.options.length, count + 1);
    assert.equal(gender.options[count].value, "__mv_manage__");
    [...manager.querySelectorAll("li")].find((li) => li.textContent.startsWith("QA option")).querySelector("button").click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.ok(app.eval("!choices.Gender.includes('QA option')&&D.profileOptionsRemoved.Gender.includes('QA option')"));
    assert.equal(gender.options.length, count);
    app.document.body.dispatchEvent(new app.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(app.document.querySelector(".mvOptMenu"), null);
  }
  if (role === "Admin") {
    app.eval(`{
      const s=student();
      s.locked=true;
      s.accessRows=[{Name:'Online Group',Status:'Pending'}];
      D.requests.push({id:'unlockQA',sid:s.id,Kind:'Profile correction',Status:'Pending'},
        {id:'accessQA',sid:s.id,Kind:'Access',accessName:'Online Group',Status:'Pending'});
      decide('unlockQA',true);
      decide('accessQA',true);
      save('Subsequent office save');
    }`);
    assert.equal(app.eval("student().locked"), false);
    assert.equal(app.eval("student().accessRows[0].Status"), "Approved");
  }
  const empty = { id: "empty", Joining: "2024-01-01", attendanceRows: [] };
  assert.doesNotMatch(app.eval("attendanceScreen")(empty), /daycell present/);
  assert.equal(empty.attendanceSessions, undefined);
  const session = { Status: "Present", Date: "2024-01-02", Hours: 1.5 };
  assert.equal(
    app.erpSessions({ ...empty, dailyAttendance: [session] })[0].Duration,
    "90 min",
  );
  if (role === "Student") {
    app.eval("page='Student';tab='Education';student().locked=false;draw()");
    const rows = app.eval("student().education");
    const before = rows.length;
    app.eval("addRow('education')");
    assert.equal(rows.length, before + 1);
    app.eval("removeRow('education',student().education.length-1)");
    assert.equal(rows.length, before);
  }
  app.eval("page='Student';tab='360 Summary';draw()");
  const profileAction = (label) =>
    [...app.document.querySelectorAll("#main button")].find(
      (button) => button.textContent.trim() === label,
    );
  const portal = profileAction("Portal login / password");
  assert.equal(Boolean(portal), role !== "Student", role);
  if (portal) {
    const post = app.postMessage;
    let target;
    app.postMessage = (msg) => {
      target = msg;
    };
    portal.click();
    app.postMessage = post;
    assert.equal(target.kind, "review");
    assert.equal(target.id, app.eval("student().id"));
  }
  let report;
  app.print = () => {
    report = app.document.querySelector("#mvReport").cloneNode(true);
  };
  profileAction("Print").click();
  assert.ok(report.textContent.includes(app.eval("student().Name")));
  assert.ok(report.textContent.includes("Complete profile details"));
  assert.equal(report.querySelector("script,button,input,select,iframe"), null);
  assert.equal(app.document.querySelector("#mvReport"), null);
  let htmlDownload;
  app.URL.createObjectURL = (blob) => {
    assert.equal(blob.type, "text/html;charset=utf-8");
    return "blob:report";
  };
  app.HTMLAnchorElement.prototype.click = function () {
    htmlDownload = this.download;
  };
  profileAction("Download").click();
  assert.match(htmlDownload, /^MasterVLSI-.*\.html$/);
  app.eval("student().locked=false;page='Student';tab='Personal';draw()");
  const mobile = app.document.querySelector(
    '#wholePersonal input[name="Mobile"]',
  );
  const code = mobile.form.elements.namedItem("Mobile country code");
  assert.equal(code.value, "+91");
  mobile.value = "+1 (415) 555-0100";
  mobile.dispatchEvent(new app.Event("change"));
  assert.equal(code.value, "+1");
  assert.equal(mobile.value, "4155550100");
  assert.equal(new app.FormData(mobile.form).get("Mobile country code"), "+1");
  assert.equal(
    mobile.form.querySelectorAll('[name="Mobile country code"]').length,
    1,
  );
  const blood = app.document.querySelector(
    '#wholePersonal select[name="Blood group"]',
  );
  assert.ok(blood, role);
  const pick = (value) => {
    blood.value = value;
    blood.dispatchEvent(new app.Event("change", { bubbles: true }));
  };
  const values = () => new app.FormData(blood.form).getAll("Blood group");
  pick("Others");
  const other = blood.nextElementSibling;
  assert.equal(other.checkValidity(), false);
  other.value = "Rare group";
  assert.deepEqual([...values()], ["Rare group"]);
  pick("Bombay (hh / Oh)");
  assert.deepEqual([...values()], ["Bombay (hh / Oh)"]);
  app.eval("student()['Blood group']='Rare group';draw()");
  assert.equal(
    app.document.querySelector('#wholePersonal input[name="Blood group"]')
      .value,
    "Rare group",
  );
  app.eval(`Object.assign(student(),{Joining:'2026-12-17',validityEnd:'2027-06-17',
    'Course duration':6,'Mandatory months':6,'Complementary months':0,
    'Validity months':6,mvExtensionDays:0});tab='360 Summary';draw()`);
  const summary = () => app.document.querySelector("#main").textContent;
  assert.match(summary(), /Course duration6 months/);
  assert.match(summary(), /Validity months6 months/);
  assert.match(summary(), /2027-06-17/);
  if (role === "Super Admin") {
    app.eval(
      "D.mvRequiredActivities=[];D.mvComplimentary=[{id:'qa',sid:student().id,months:6,Status:'Pending'}]",
    );
    await app.eval("mvComplimentaryApprove('qa',true)");
    assert.match(summary(), /Validity months12 months/);
    assert.match(summary(), /2027-12-17/);
    assert.match(summary(), /Course duration6 months/);
  }
  console.log(role, count, total);
  await new Promise((resolve) => setImmediate(resolve));
  app.close();
}
assert.deepEqual(wide, []);
ref.close();
