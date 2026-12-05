"use client";

import { useEffect } from "react";
import { signOut } from "@/app/auth-actions";

/**
 * "Closing the tab signs you out." Each signed-in tab marks itself in sessionStorage (which the browser clears when
 * the tab closes) and, while open, writes a heartbeat to localStorage every few seconds. A page that opens without
 * the mark is a new tab: if another tab of the ERP is still open (fresh heartbeat), it joins that session; if not,
 * every tab was closed, so the session is ended and the login page shown. Signing out clears the mark, so the
 * Back button can't bring the old pages back either.
 */
const TAB = "mvl_tab";
const BEAT = "mvl_beat";
const EVERY = 4000;
const ALIVE = 15000;

export function markTabSignedIn() {
  try {
    sessionStorage.setItem(TAB, "1");
    localStorage.setItem(BEAT, String(Date.now()));
  } catch {}
}

export function markTabSignedOut() {
  try {
    sessionStorage.removeItem(TAB);
    localStorage.removeItem(BEAT);
  } catch {}
}

export function TabSession() {
  useEffect(() => {
    let stopped = false;
    const end = () => {
      if (stopped) return;
      stopped = true;
      markTabSignedOut();
      // Hide the page at once; the server action clears the session cookie, then go to the login page.
      document.documentElement.style.visibility = "hidden";
      signOut().catch(() => undefined).finally(() => window.location.replace("/login"));
    };
    const check = () => {
      try {
        if (sessionStorage.getItem(TAB)) return true;
        const last = Number(localStorage.getItem(BEAT) || 0);
        if (Date.now() - last < ALIVE) {
          sessionStorage.setItem(TAB, "1");
          return true;
        }
      } catch {
        return true; // storage blocked: don't lock the user out
      }
      end();
      return false;
    };
    if (!check()) return;
    const beat = () => { try { localStorage.setItem(BEAT, String(Date.now())); } catch {} };
    beat();
    const id = window.setInterval(beat, EVERY);
    // A page restored from the back/forward cache after signing out must not show.
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) check(); };
    window.addEventListener("pageshow", onShow);
    return () => { window.clearInterval(id); window.removeEventListener("pageshow", onShow); };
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
