import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require("jsdom");

let html = require("fs").readFileSync("public/workspace.txt", "utf8");
function boot(role, data) {
  const dom = new JSDOM(
    html.replace("__ERP_BOOT__", () => JSON.stringify({ role, data })),
    {
      url: "https://demo.invalid",
      runScripts: "dangerously",
      virtualConsole: new VirtualConsole().on("jsdomError", (e) => {
        throw e;
      }),
      beforeParse(w) {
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
        w.HTMLDialogElement.prototype.close = () => {};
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
  "c25784eaa0a55111da444ecf27a754b3474cddfc1e9963d7b1cdf620bdbfbf67",
);
const ref = boot("Super Admin", {});
html = current;
for (const role of ["Super Admin", "Admin", "Student"]) {
  ref.mv360Role(role);
  const data = ref.eval("D");
  const app = boot(role, data);
  let count = 0,
    total = 0;
  for (const [page, tab] of [
    ...ref.eval("sections.concat(extraPages)").map((t) => ["Student", t]),
    ...(role === "Student"
      ? []
      : ref.eval("officePages").map((p) => [p, "Personal"])),
  ]) {
    function get(w) {
      w.eval(
        "page=" +
          JSON.stringify(page) +
          ";tab=" +
          JSON.stringify(tab) +
          ";draw()",
      );
      return [
        ...w.document.querySelectorAll(
          "#main input,#main select,#main textarea",
        ),
      ].map((e) => [
        e.tagName,
        e.type,
        e.name,
        e.placeholder,
        e.required,
        e.readOnly,
        e.disabled,
        e.maxLength,
        e.pattern,
        e.accept,
        e.min,
        e.max,
      ]);
    }
    const a = get(ref),
      b = get(app);
    total += a.length;
    assert.deepEqual(b, a, [role, page, tab].join(" / "));
    count++;
  }
  console.log(role, count, total);
  await new Promise((resolve) => setImmediate(resolve));
  app.close();
}
ref.close();
