"use client";
import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "../auth-actions";
import { workspaceModule } from "@/lib/workspace-menu";
import { COUNTRY_CODES } from "@/lib/phone";
import { admit, setFee } from "./admission";
import { changeCourse } from "./courses";
import type { Row } from "./model";
const PREFS = "mvWorkspacePrefs";
function savedPrefs(): Record<string, string> {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS) || "{}");
    return saved && typeof saved === "object" && !Array.isArray(saved)
      ? saved
      : {};
  } catch {
    return {};
  }
}
export default function Frame({
  role,
  data,
  revision,
}: {
  role: string;
  data: Row;
  revision: number;
}) {
  const router = useRouter();
  const ref = useRef<HTMLIFrameElement>(null);
  const [notice, setNotice] = useState("Loading MasterVLSI…");
  useEffect(() => {
    const frame = ref.current!;
    let version = revision,
      active = true,
      saving = false,
      failed = false,
      pending = "";
    async function flush() {
      if (saving || failed) return;
      saving = true;
      setNotice("Saving…");
      try {
        while (pending) {
          const value = JSON.parse(pending);
          pending = "";
          const result = await fetch("/workspace/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ revision: version, role, value }),
          });
          if (!result.ok) throw Error();
          version = (await result.json()).revision;
        }
        setNotice("");
      } catch {
        failed = true;
        setNotice(
          "Changes not saved. Copy your edits and reload to check for newer records.",
        );
      } finally {
        saving = false;
      }
    }
    function guard(e: BeforeUnloadEvent) {
      if (saving || failed) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    const unified = role === "Super Admin";
    function navigate() {
      if (unified)
        frame.contentWindow?.postMessage(
          { kind: "navigate", name: workspaceModule(location.hash) },
          "*",
        );
    }
    window.addEventListener("hashchange", navigate);
    // App Router links can leave this screen without firing beforeunload.
    function protectNavigation(event: Event) {
      if (
        !(saving || failed || admitting) ||
        !(event.target instanceof Element)
      )
        return;
      const target = event.target.closest("a,form");
      if (
        !target ||
        (target instanceof HTMLAnchorElement &&
          target.pathname === location.pathname &&
          target.hash)
      )
        return;
      if (failed && window.confirm("Leave without saving your changes?"))
        return;
      event.preventDefault();
      event.stopPropagation();
      if (!failed)
        setNotice("Finishing your save. Please try again in a moment.");
    }
    let admitting = false;
    if (unified) {
      document.addEventListener("click", protectNavigation, true);
      document.addEventListener("submit", protectNavigation, true);
    }
    function message(e: MessageEvent) {
      if (e.source !== frame.contentWindow) return;
      const msg = e.data;
      // Column choices stay in this browser. They are never sent to the server.
      if (
        msg?.kind === "pref" &&
        typeof msg.key === "string" &&
        typeof msg.value === "string" &&
        /^(?:mvGlobalCols:|mvExcelColumnsV1$|mvSidebarWidthV2$|mvSidebarCollapsed$)/.test(msg.key) &&
        msg.key.length < 2000 &&
        msg.value.length < 4000
      ) {
        try {
          const saved = JSON.parse(localStorage.getItem(PREFS) || "{}");
          saved[msg.key] = msg.value;
          localStorage.setItem(PREFS, JSON.stringify(saved));
        } catch {}
        return;
      }
      if (msg?.kind === "document" && /^[a-z0-9-]+$/i.test(msg.id)) {
        const a = document.createElement("a");
        a.href = "/api/documents/" + encodeURIComponent(msg.id);
        a.download = String(msg.name || "document");
        a.target = "_blank";
        a.rel = "noopener";
        a.click();
        return;
      }
      if (msg?.kind === "admit" && role !== "Student" && !admitting) {
        if (saving || failed) {
          frame.contentWindow?.postMessage(
            {
              kind: "admissionResult",
              error: "Finish saving the current changes first.",
            },
            "*",
          );
          return;
        }
        admitting = true;
        void admit(msg.form)
          .then((result) =>
            frame.contentWindow?.postMessage(
              { kind: "admissionResult", ...result },
              "*",
            ),
          )
          .catch(() =>
            frame.contentWindow?.postMessage(
              {
                kind: "admissionResult",
                error:
                  "Could not confirm admission. Check the student list before retrying.",
              },
              "*",
            ),
          )
          .finally(() => {
            if (!failed && !saving) setNotice("");
            admitting = false;
          });
      }
      if (msg?.kind === "course" && ["Admin", "Super Admin"].includes(role)) {
        const reply = (result: object) =>
          frame.contentWindow?.postMessage({ kind: "courseResult", ...result }, "*");
        void changeCourse({ op: msg.op, name: msg.name, months: msg.months })
          .then(reply)
          .catch(() => reply({ error: "Could not change the course. Try again." }));
        return;
      }
      if (msg?.kind === "fee" && unified) {
        const reply = (result: object) =>
          frame.contentWindow?.postMessage({ kind: "feeResult", ...result }, "*");
        void (async () => {
          // The other admission settings are saved first.
          while (saving && !failed) await new Promise((r) => setTimeout(r, 150));
          if (failed) return reply({ error: "The fee was not saved. Reload and try again." });
          reply(await setFee(String(msg.id), Number(msg.fee)));
        })().catch(() => reply({ error: "The fee could not be saved. Try again." }));
        return;
      }
      if ((saving || failed) && ["back", "review"].includes(msg?.kind)) return;
      if (msg?.kind === "logout") {
        if (
          !saving &&
          (!failed || window.confirm("Sign out and leave unsaved changes?"))
        )
          void signOut();
        return;
      }
      if (msg?.kind === "review" && role !== "Student")
        router.push("/students/" + encodeURIComponent(msg.id));
      if (msg?.kind === "save" && typeof msg.value === "string") {
        pending = msg.value;
        void flush();
      }
    }
    window.addEventListener("message", message);
    window.addEventListener("beforeunload", guard);
    fetch("/workspace.txt", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.text();
      })
      .then((template) => {
        if (!active) return;
        frame.srcdoc = template.replace("__ERP_BOOT__", () =>
          JSON.stringify({
            role,
            data,
            countryCodes: COUNTRY_CODES,
            prefs: savedPrefs(),
            unified,
            initialModule: workspaceModule(location.hash),
          }).replaceAll("<", "\\u003c"),
        );
        setNotice("");
      })
      .catch(() => setNotice("Workspace unavailable. Reload to retry."));
    return () => {
      active = false;
      window.removeEventListener("hashchange", navigate);
      document.removeEventListener("click", protectNavigation, true);
      document.removeEventListener("submit", protectNavigation, true);
      window.removeEventListener("message", message);
      window.removeEventListener("beforeunload", guard);
    };
  }, [data, role, revision, router]);
  return (
    <>
      <iframe
        ref={ref}
        className={
          role === "Super Admin"
            ? "block h-full w-full border-0"
            : "fixed inset-0 h-dvh w-full border-0"
        }
        title="MasterVLSI 360°"
        // Group invite links open as ordinary tabs, outside the sandbox.
        sandbox="allow-scripts allow-forms allow-downloads allow-modals allow-popups allow-popups-to-escape-sandbox"
      />
      {notice && (
        <div
          role="status"
          className="fixed bottom-3 right-3 rounded bg-slate-900 p-3 text-sm text-white"
        >
          {notice}
        </div>
      )}
    </>
  );
}
