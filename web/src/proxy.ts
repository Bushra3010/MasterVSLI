import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/no-access", "/manifest.webmanifest", "/verify", "/api/webhooks", "/api/cron", "/iclock", "/api/public", "/apply", "/auth", "/college-register", "/tenant-profile"];

/** Sends the browser to the sign-in page. A server action gets Next's own redirect header instead of a 307. */
function toLogin(request: NextRequest) {
  // A button press (server action) can't follow a plain redirect: the browser would re-send the POST to /login,
  // which fails with "This page couldn't load". Tell Next's client to go to the sign-in page instead.
  if (request.headers.has("next-action"))
    return new NextResponse(null, { status: 200, headers: { "x-action-redirect": "/login;replace", "content-type": "text/plain", "cache-control": "no-store" } });
  return NextResponse.redirect(new URL("/login", request.url));
}

/**
 * Every browser gets a long-lived device id (mvl_dev). The student portal uses it for trusted devices: a new device
 * puts the profile on hold until a super admin approves it (lib/student-rules).
 */
export async function proxy(request: NextRequest) {
  const res = await route(request);
  if (!request.cookies.get("mvl_dev")) {
    const opts = { httpOnly: true, sameSite: "lax" as const, secure: request.nextUrl.protocol === "https:", path: "/" };
    res.cookies.set("mvl_dev", crypto.randomUUID(), { ...opts, maxAge: 2 * 365 * 86400 });
    // Pages see the new id on this same request; this marks it as just issued, so it is only checked once the
    // browser sends it back (a browser that never keeps cookies isn't taken for a new device on every page).
    res.cookies.set("mvl_dev_new", "1", { ...opts, maxAge: 5 });
  }
  return res;
}

async function route(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  // A password-reset link that Supabase sent to the wrong page (its Site URL) still reaches the reset page.
  if (!pathname.startsWith("/auth") && !pathname.startsWith("/api") && (searchParams.get("token_hash") || (searchParams.get("code") && pathname === "/"))) {
    const to = request.nextUrl.clone();
    to.pathname = "/auth/confirm";
    return NextResponse.redirect(to);
  }
  const isPublic = PUBLIC.some((p) => pathname.startsWith(p));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Demo mode: a cookie picks the persona.
  if (!url || !key) {
    if (!isPublic && !request.cookies.get("mvl_demo")) return toLogin(request);
    return NextResponse.next();
  }

  // Supabase mode: refresh the session cookie on every request.
  let response = NextResponse.next({ request });
  let refreshed: { name: string; value: string; options: Parameters<typeof response.cookies.set>[2] }[] = [];
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        refreshed = list;
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  // Only gate on whether a login cookie exists (refreshing it when it has expired). Reading the cookie needs no
  // network call; every page still verifies the user with Supabase (getUser in lib/session) before showing data.
  const { data } = await supabase.auth.getSession();
  if (!data.session && !isPublic) return toLogin(request);

  // Refresh here, well before the token expires (5 minutes early). Pages read the session too, and Supabase would
  // refresh it there if it were about to expire — but a page can't save the new cookies, so the browser would keep a
  // retired refresh token and the user would be signed out a few requests later. Refreshing early in the proxy, which
  // can save cookies, means a page never has to.
  if (data.session?.expires_at && data.session.expires_at * 1000 - Date.now() < 5 * 60_000) {
    await supabase.auth.refreshSession().catch(() => null);
  }

  // The login was just refreshed. Supabase retires the old refresh token the moment it hands out a new one, so the
  // new cookies must reach the browser. If they ride on the page response and that page then fails (a server error,
  // a timeout), the browser keeps the retired token and the next refresh signs the user out. So for a plain page
  // load, send the new cookies on a tiny redirect back to the same address first; the page itself loads after.
  // mvl_rf stops a loop if the browser ever refuses to store the cookies.
  if (data.session && refreshed.length && request.method === "GET" && !request.headers.has("next-action") && !request.cookies.get("mvl_rf")) {
    const again = NextResponse.redirect(request.url, 307);
    refreshed.forEach(({ name, value, options }) => again.cookies.set(name, value, options));
    again.cookies.set("mvl_rf", "1", { path: "/", maxAge: 15, httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:" });
    again.headers.set("Cache-Control", "no-store");
    return again;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)"],
};
