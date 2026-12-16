"use client";

import { useEffect } from "react";
import { signOut } from "@/app/auth-actions";

/**
 * "Closing the tab signs you out."
 *
 * Each signed-in tab has an id in sessionStorage and an entry in a shared list in localStorage, refreshed every few
 * seconds while the tab is open and removed the moment the tab is closed or left (pagehide).
 *
 * When a page opens it is allowed to stay signed in only if:
 *  - it is this tab carrying on: just signed in, reloading, or a full-page move inside the ERP; or
 *  - another ERP tab is open right now (its entry is fresh), e.g. a link opened in a new tab.
 * Anything else — the site typed or bookmarked after every tab was closed, or a closed tab brought back with
 * Ctrl+Shift+T — ends the session and shows the login page. Signing out clears all of it, so Back can't
 * bring old pages back either.
 */
// The sidebar remounts during client navigation. Keep this proof of the
// initial tab check in memory only, never across a new document or sign-out.
let checkedTab: string | undefined;
const TAB = "mvl_tab";
const TABS = "mvl_tabs";
const NEW = "mvl_tab_new"; // set when this tab has just signed in
const LEFT = "mvl_tab_left"; // when this tab last left a page (reload or full navigation)
const EVERY = 3000;
const ALIVE = 70000; // background tabs may tick only once a minute

type Tabs = Record<string, number>;
const readTabs = (): Tabs => {
  try { return JSON.parse(localStorage.getItem(TABS) || "{}") as Tabs; } catch { return {}; }
};
const writeTabs = (t: Tabs) => { try { localStorage.setItem(TABS, JSON.stringify(t)); } catch {} };

export function markTabSignedIn() {
  try {
    const id = crypto.randomUUID();
    sessionStorage.setItem(TAB, id);
    sessionStorage.setItem(NEW, "1");
    writeTabs({ ...readTabs(), [id]: Date.now() });
  } catch {}
}

export function markTabSignedOut() {
  checkedTab = undefined;
  try {
    sessionStorage.removeItem(TAB);
    sessionStorage.removeItem(NEW);
    sessionStorage.removeItem(LEFT);
    localStorage.removeItem(TABS);
  } catch {}
}

/**
 * This page load is the same tab carrying on: it has just signed in, or it left an ERP page a moment ago
 * (a reload or a full-page move inside the ERP). A tab closed and brought back later fails this.
 */
function sameTabCarryingOn() {
  if (sessionStorage.getItem(NEW)) return true; // cleared when this page is left (see onHide)
  const left = Number(sessionStorage.getItem(LEFT) || 0);
  return left > 0 && Date.now() - left < 5000;
}

export function TabSession() {
  useEffect(() => {
    let stopped = false;
    let id = "";
    const end = () => {
      if (stopped) return;
      stopped = true;
      markTabSignedOut();
      // Hide the page at once; the server action clears the session cookies, then go to the login page.
      document.documentElement.style.visibility = "hidden";
      signOut().catch(() => undefined).finally(() => window.location.replace("/login"));
    };
    const othersOpen = (self: string) => {
      const now = Date.now();
      return Object.entries(readTabs()).some(([k, t]) => k !== self && now - t < ALIVE);
    };
    const check = () => {
      try {
        const mine = sessionStorage.getItem(TAB);
        if (mine && (mine === checkedTab || sameTabCarryingOn())) { id = mine; return true; }
        if (othersOpen(mine ?? "")) {
          id = mine || crypto.randomUUID();
          sessionStorage.setItem(TAB, id);
          return true;
        }
      } catch {
        return true; // storage blocked: don't lock the user out
      }
      end();
      return false;
    };
    if (!check()) return;
    checkedTab = id;
    const beat = () => {
      const t = readTabs();
      const now = Date.now();
      for (const [k, v] of Object.entries(t)) if (now - v > ALIVE * 2) delete t[k];
      writeTabs({ ...t, [id]: now });
    };
    beat();
    const timer = window.setInterval(beat, EVERY);
    // Closing (or leaving) the tab takes it off the list straight away, so reopening the site right after
    // closing the last tab can't ride on it.
    const onHide = () => { checkedTab = undefined; const t = readTabs(); delete t[id]; writeTabs(t); try { sessionStorage.setItem(LEFT, String(Date.now())); sessionStorage.removeItem(NEW); } catch {} };
    // Coming back to this tab (Back/Forward cache or a tab woken up): put it back on the list, or end the session
    // if the user signed out meanwhile.
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) { if (sessionStorage.getItem(TAB) !== id) end(); else { checkedTab = id; beat(); } } };
    const onVisible = () => { if (document.visibilityState === "visible") beat(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("pagehide", onHide); window.removeEventListener("pageshow", onShow); };
  }, []);
  return null;
}

/** On sign-in pages: any form submitted there (sign in, demo persona, new password) marks this tab as signed in. */
export function TabSignIn() {
  useEffect(() => {
    const on = () => markTabSignedIn();
    document.addEventListener("submit", on, true);
    return () => document.removeEventListener("submit", on, true);
  }, []);
  return null;
}
