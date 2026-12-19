"use client";

import clsx from "clsx";
import { markTabSignedOut, TabSession } from "./tab-session";
import {
  History,
  ArrowDownUp,
  BellRing,
  Building2,
  Contact,
  Cpu,
  Crown,
  Filter,
  BadgeCheck,
  BookOpen,
  FileCheck2,
  Gift,
  ScrollText,
  BarChart3,
  Briefcase,
  CalendarClock,
  CalendarDays,
  FileText,
  GraduationCap,
  IndianRupee,
  KeyRound,
  Landmark,
  Layers,
  ListTodo,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Monitor,
  Network,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  X,
  ArrowLeftRight,
  ClipboardCheck,
  FileSpreadsheet,
  Home,
  PieChart,
  Receipt,
  Send,
  Wallet,
  type LucideIcon, CalendarRange, Trophy, HandCoins, ListChecks, TriangleAlert, ClipboardList, CalendarCheck, Award, LifeBuoy, Clock } from "lucide-react";
import Link from "@/components/link";
import { usePathname } from "next/navigation";
import { workspaceMenu, workspaceModule } from "@/lib/workspace-menu";
import { useEffect, useRef, useState } from "react";

const SIDE_KEY = "mvShellSidebarWidth", SIDE_DEFAULT = 170, SIDE_MIN = 120, SIDE_MAX = 380;

type Item = { href: string; label: string; icon: LucideIcon };
type Section = { title: string; items: Item[]; adminOnly?: boolean };

/** Staff navigation: one entry per core module. */
const staffNav: Section[] = [
  {
    title: "Main",
    items: [
      { href: "/dashboard", label: "Admin Dashboard", icon: LayoutDashboard },
      { href: "/reports", label: "Reports & Analytics", icon: BarChart3 },
      { href: "/alerts", label: "Alerts & Escalation", icon: BellRing },
      { href: "/me", label: "My Workspace", icon: ListTodo },
      { href: "/calendar", label: "Calendar & Reminders", icon: CalendarRange },
    ],
  },
  {
    title: "Admissions",
    items: [
      { href: "/leads", label: "Lead Management", icon: Filter },
      { href: "/students", label: "Student Management", icon: Users },
      { href: "/student-desk", label: "Student Desk & Approvals", icon: ClipboardList },
      { href: "/colleges", label: "College Management", icon: Building2 },
      { href: "/import", label: "Import & Export", icon: ArrowDownUp },
    ],
  },
  {
    title: "Training & Learning",
    items: [
      { href: "/courses", label: "Course & Batch Management", icon: Layers },
      { href: "/learning", label: "Learning & Assessments", icon: BookOpen },
      { href: "/attendance", label: "Attendance Management", icon: CalendarDays },
      { href: "/validity", label: "Training Validity & Expiry", icon: CalendarClock },
      { href: "/documents", label: "Certificates & Letters", icon: FileText },
      { href: "/lab", label: "System / Lab Management", icon: Monitor },
    ],
  },
  {
    title: "Finance",
    items: [
      { href: "/fees", label: "Fees Management", icon: IndianRupee },
      { href: "/vendors", label: "Vendor & Subvendor Management", icon: Network },
      { href: "/accounts", label: "Accounts & Finance", icon: Landmark },
    ],
  },
  {
    title: "Finance & Fund Flow",
    adminOnly: true,
    items: [
      { href: "/finance", label: "Finance Dashboard", icon: PieChart },
      { href: "/finance/income", label: "Income Management", icon: Wallet },
      { href: "/finance/tenants", label: "Rental Income (Tenants)", icon: Home },
      { href: "/finance/expenses", label: "Expense Management", icon: Receipt },
      { href: "/finance/pay", label: "Payments & Fund Transfer", icon: Send },
      { href: "/finance/receivables", label: "Receivables & Payables", icon: ArrowLeftRight },
      { href: "/finance/accounts", label: "Bank & Cash Accounts", icon: Landmark },
      { href: "/finance/budgets", label: "Budgets & Approvals", icon: ClipboardCheck },
      { href: "/finance/reports", label: "Reports & MIS", icon: FileSpreadsheet },
    ],
  },
  {
    title: "Placements & Growth",
    items: [
      { href: "/placements", label: "Placement Management", icon: Briefcase },
      { href: "/hr-contacts", label: "HR Management 360°", icon: Contact },
      { href: "/ambassadors", label: "Brand Ambassadors", icon: Crown },
      { href: "/communication", label: "Communication", icon: MessageCircle },
    ],
  },
  {
    title: "HR Incentives",
    items: [
      { href: "/incentives", label: "HR Dashboard", icon: Trophy },
      { href: "/incentives/earnings", label: "Commission & Earnings", icon: HandCoins },
    ],
  },
  {
    title: "People & Enrich Silicon",
    items: [
      { href: "/hr", label: "Staff & HR (Payroll)", icon: UserCog },
      { href: "/enrich", label: "Enrich Silicon (ERP)", icon: Cpu },
    ],
  },
  {
    title: "Administration",
    items: [
      { href: "/access", label: "Security & Access Control", icon: ShieldCheck },
      { href: "/audit", label: "Audit Log", icon: History },
      { href: "/settings", label: "Settings & Terms", icon: Settings },
    ],
  },
];

/** The ERP 360 main menu: these workspaces are always listed; every other module sits under "More workspaces". */
const primaryNav: (Item & { adminOnly?: boolean; staffOnly?: boolean })[] = [
  { href: "/dashboard", label: "Control center", icon: LayoutDashboard },
  { href: "/students", label: "Student", icon: Users },
  { href: "/leads", label: "Lead", icon: Filter },
  { href: "/colleges", label: "College", icon: Building2 },
  { href: "/hr-contacts", label: "HR & Placement", icon: Contact },
  // Admins see the Finance module; other staff see student fees.
  { href: "/finance", label: "Finance", icon: PieChart, adminOnly: true },
  { href: "/fees", label: "Finance", icon: IndianRupee, staffOnly: true },
  { href: "/finance/tenants", label: "Tenant", icon: Home, adminOnly: true },
  { href: "/finance/transactions", label: "Unified payment grid", icon: Receipt, adminOnly: true },
  { href: "/hr", label: "Staff & Payroll", icon: UserCog },
  { href: "/lab", label: "Lab & IT", icon: Monitor },
  { href: "/communication", label: "Marketing", icon: MessageCircle },
  { href: "/enrich", label: "Corporate & Projects", icon: Cpu },
];

const collegeNav: Section[] = [
  {
    title: "College portal",
    items: [
      { href: "/college", label: "Overview", icon: LayoutDashboard },
      { href: "/college?tab=students", label: "Students & progress", icon: Users },
      { href: "/college?tab=drives", label: "Campus drives & placements", icon: Briefcase },
      { href: "/college?tab=mou", label: "MoU & agreements", icon: FileText },
    ],
  },
];

const studentNav: Section[] = [
  {
    title: "Overview",
    items: [
      { href: "/portal", label: "Dashboard & Reminders", icon: GraduationCap },
      { href: "/portal/profile", label: "My Profile", icon: UserCog },
    ],
  },
  {
    title: "Training",
    items: [
      { href: "/portal/training", label: "Admission & Training", icon: ClipboardList },
      { href: "/portal/learning", label: "Learning & Assessments", icon: BookOpen },
      { href: "/portal/attendance", label: "Attendance", icon: CalendarCheck },
      { href: "/portal/fees", label: "Fees & Payments", icon: Wallet },
    ],
  },
  {
    title: "Placement",
    items: [
      { href: "/portal/agreement", label: "Placement Agreement", icon: FileCheck2 },
      { href: "/portal/drives", label: "Company Drives", icon: Briefcase },
      { href: "/portal/interviews", label: "Interviews & Offers", icon: CalendarClock },
      { href: "/portal/resumes", label: "Resume Library", icon: FileText },
    ],
  },
  {
    title: "Certificates & Documents",
    items: [
      { href: "/portal/certificates", label: "Certificates", icon: Award },
      { href: "/portal/documents", label: "My Documents", icon: BadgeCheck },
      { href: "/portal/access", label: "Access & Groups", icon: KeyRound },
    ],
  },
  {
    title: "Earn & Rewards",
    items: [
      { href: "/portal/earn", label: "Earn & Rewards", icon: Gift },
      { href: "/portal/earn/activities", label: "My Activities", icon: ListChecks },
      { href: "/portal/earn/history", label: "Rewards History", icon: History },
      { href: "/portal/earn/ambassador", label: "Brand Ambassador", icon: Crown },
      { href: "/portal/earn#mentorship", label: "Mentorship", icon: GraduationCap },
      { href: "/portal/earn#incident", label: "Report an Incident", icon: TriangleAlert },
    ],
  },
  {
    title: "Support",
    items: [
      { href: "/portal/requests", label: "Requests & Support", icon: LifeBuoy },
      { href: "/portal/history", label: "My History", icon: Clock },
    ],
  },
  {
    title: "Account",
    items: [
      { href: "/portal/terms", label: "Terms & Conditions", icon: ScrollText },
      { href: "/portal/account", label: "Account", icon: KeyRound },
    ],
  },
];
const alumniSection: Section = { title: "Alumni", items: [{ href: "/portal/alumni", label: "Alumni Profile", icon: Users }] };

const isActive = (path: string, href: string) =>
  path === href || (href !== "/portal" && href !== "/incentives" && href !== "/portal/earn" && path.startsWith(href + "/"));

const ITEM = "block w-full truncate rounded-[6px] border-l-[3px] px-2.5 py-[7px] text-left text-[12px] leading-tight";
const itemClass = (active: boolean) => clsx(ITEM, active ? "border-[#e68a4b] bg-[#e1ebf5] font-medium text-[#20354b]" : "border-transparent text-white hover:bg-white/10");

export function Sidebar({ role, name, demo, signOut, alumni = false }: { role: string; name: string; demo: boolean; signOut: () => Promise<void>; alumni?: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [moduleName, setModuleName] = useState("Dashboard");
  const [query, setQuery] = useState("");
  // Drag the right edge to resize; the width stays in this browser.
  const drag = useRef<{ x: number; w: number } | null>(null);
  const resize = (w: number, keep = false) => {
    const width = Math.round(Math.max(SIDE_MIN, Math.min(SIDE_MAX, window.innerWidth - 320, w)));
    document.documentElement.style.setProperty("--side-w", width + "px");
    if (keep) try { localStorage.setItem(SIDE_KEY, String(width)); } catch {}
  };
  const sideWidth = () => parseInt(getComputedStyle(document.documentElement).getPropertyValue("--side-w")) || SIDE_DEFAULT;
  useEffect(() => {
    let saved = 0;
    try { saved = Number(localStorage.getItem(SIDE_KEY)); } catch {}
    if (saved) resize(saved);
  }, []);
  useEffect(() => {
    if (path !== "/workspace") return;
    const sync = () => setModuleName(workspaceModule(window.location.hash));
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [path]);
  const admin = role === "super_admin" || role === "admin";
  const staff = role !== "student" && role !== "college";
  const nav = (role === "student" ? (alumni ? [studentNav[0], alumniSection, ...studentNav.slice(1)] : studentNav) : role === "college" ? collegeNav : staffNav).filter((sec) => !sec.adminOnly || admin);

  // Staff: the ERP 360 main list, then every other module under "More workspaces ▾" (the open one always shows).
  const primary = primaryNav.filter((i) => (!i.adminOnly || admin) && (!i.staffOnly || !admin));
  const primaryHrefs = new Set(primary.map((i) => i.href));
  const extras = [...new Map(nav.flatMap((sec) => sec.items).filter((i) => !primaryHrefs.has(i.href) && !(admin && i.href.startsWith("/finance"))).map((i) => [i.href, i])).values()];
  const activeHref = staff ? [...primary, ...extras].filter((i) => isActive(path, i.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href : undefined;

  const link = ({ href, label }: Item, hidden = false) => (
    <Link key={href} href={href} hidden={hidden} onClick={() => setOpen(false)} className={itemClass(role === "super_admin" ? path === href : staff ? activeHref === href : isActive(path, href))}>
      {label}
    </Link>
  );

  const modules = (names: readonly string[]) => names.filter((name) => name.toLowerCase().includes(query.trim().toLowerCase())).map((name) => (
              path !== "/workspace" ? (
                <Link key={name} href={"/workspace#" + encodeURIComponent(name)} className={itemClass(false)}
                  onClick={() => {setOpen(false);setQuery("");}}>{name}</Link>
              ) : <a key={name} className={itemClass(path === "/workspace" && moduleName === name)}
                aria-current={path === "/workspace" && moduleName === name ? "page" : undefined}
                href={"/workspace#" + encodeURIComponent(name)}
                onClick={() => {
                  setOpen(false);
                  setQuery("");
                  if (path === "/workspace" && name === moduleName)
                    window.dispatchEvent(new Event("hashchange"));
                }}>
                {name}
              </a>
            ));

  const body = (
    <div className="flex h-full flex-col">
      <nav className="flex-1 space-y-[3px] overflow-y-auto p-1.5">
        {role === "super_admin" ? (
          <>
            <input type="search" aria-label="Search modules" placeholder="Search modules"
              className="sticky top-0 z-10 mb-2 w-full rounded bg-white px-2 py-2 text-xs text-slate-900"
              value={query} onChange={(e) => setQuery(e.target.value)} />
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-300">Control center</div>
            {modules(workspaceMenu.slice(0,3))}
            {["attendance","zoom","teamviewer","biometric","integration","reports","live attendance report","integration dashboard"].some(term=>term.includes(query.trim().toLowerCase())) && (
              <div className="mt-3 border-t border-white/15 pt-2">
                <div className="px-2 pb-1 text-[10px] font-bold tracking-wide text-slate-300 uppercase">Attendance &amp; sync</div>
                {link({href:"/attendance/live",label:"Live Attendance Report",icon:CalendarDays})}
                {link({href:"/integrations",label:"Integration Dashboard",icon:Settings})}
              </div>
            )}
            <div className="mt-3 border-t border-white/15 px-2 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-300">ERP modules</div>
            {/* Developer reference holds the standalone prototypes and their sample data: demo only. */}
            {modules(workspaceMenu.slice(3).filter((name) => demo || name !== "Developer reference"))}
            {staffNav.map((section) => {
              const items = section.items.concat(section.title === "Finance" ?
                primaryNav.filter((item) => item.href === "/finance/transactions") : [])
                .map(({href,label}) => href === "/dashboard"
                  ? { href: "/dashboard?view=operations", label: "Institute overview" }
                  : { href, label: href === "/learning" ? "Course modules" : href === "/students" ? "Student directory" : label })
                .filter(({label}) => label.toLowerCase().includes(query.trim().toLowerCase()));
              return items.length > 0 && (
                <div key={section.title} className="mt-3 border-t border-white/15 pt-2">
                  <div className="px-2 pb-1 text-[10px] tracking-wide text-slate-300 uppercase">{section.title}</div>
                  {items.map(({href,label}) => (
                    <Link key={href} href={href} className={itemClass(path === href.split("?")[0])}
                      onClick={() => {setOpen(false);setQuery("");}}>{label}</Link>
                  ))}
                </div>
              );
            })}
          </>
        ) : staff ? (
          <>
            {primary.map((i) => link(i))}
            {extras.map((i) => link(i, !more && activeHref !== i.href))}
            <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className={itemClass(false)}>
              More workspaces {more ? "▴" : "▾"}
            </button>
          </>
        ) : (
          nav.map((sec) => (
            <div key={sec.title} className="mb-2">
              <div className="px-2.5 pb-1 text-[10px] font-medium tracking-wide text-[#9fb3c8] uppercase">{sec.title}</div>
              <div className="space-y-[3px]">{sec.items.map((i) => link(i))}</div>
            </div>
          ))
        )}
      </nav>
      <div className="shrink-0 border-t border-white/10 p-2">
        {demo && <div className="mb-2 rounded-[5px] bg-amber-50 px-2 py-1 text-[11px] text-amber-800">Demo mode: data resets on restart</div>}
        <div className="flex items-center justify-between gap-1">
          <div className="min-w-0">
            <div className="truncate text-[12px] font-medium text-white">{name}</div>
            <div className="text-[11px] text-[#9fb3c8] capitalize">{role.replace("_", " ")}</div>
          </div>
          <TabSession />
          <form action={signOut} onSubmit={markTabSignedOut}>
            <button className="rounded-[5px] p-1.5 text-[#9fb3c8] hover:bg-white/10 hover:text-white" title="Sign out">
              <LogOut size={15} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="no-print sticky top-0 z-30 flex items-center justify-between border-b-2 border-[#e68a4b] bg-[linear-gradient(110deg,#17283e,#28445e)] px-3 py-2 text-white lg:hidden">
        <span className="text-[15px] font-bold"><span className="text-[#ffac72]">MASTER VLSI</span> · ERP 360°</span>
        <button onClick={() => setOpen(true)} className="rounded-[6px] bg-white p-1.5 text-[#211849]" aria-label="Open menu">
          <Menu size={18} />
        </button>
      </div>
      <aside className="no-print fixed top-[44px] bottom-0 left-0 z-20 hidden w-[var(--side-w,170px)] bg-[#182a40] lg:block">{body}</aside>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize navigation sidebar"
        tabIndex={0}
        title="Drag to resize · double-click to reset"
        className="no-print group fixed top-[44px] bottom-0 left-[calc(var(--side-w,170px)-4px)] z-30 hidden w-2 cursor-col-resize touch-none outline-none lg:block"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, w: sideWidth() };
        }}
        onPointerMove={(e) => drag.current && resize(drag.current.w + e.clientX - drag.current.x)}
        onPointerUp={() => { if (drag.current) { drag.current = null; resize(sideWidth(), true); } }}
        onPointerCancel={() => { drag.current = null; }}
        onDoubleClick={() => resize(SIDE_DEFAULT, true)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          resize(sideWidth() + (e.key === "ArrowLeft" ? -10 : 10), true);
        }}
      >
        <span className="absolute inset-y-0 left-[3px] w-[2px] bg-transparent group-hover:bg-[#e68a4b] group-focus-visible:bg-[#e68a4b] group-active:bg-[#e68a4b]" />
        <span className="absolute top-1/2 left-0 grid h-9 w-2 -translate-y-1/2 place-items-center rounded-[3px] bg-[#dce5ef] text-[10px] leading-none font-bold text-[#40566d]">⋮</span>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-60 bg-[#182a40] pt-10 shadow-xl">
            <button className="absolute top-2 right-2 rounded p-1 text-white" onClick={() => setOpen(false)} aria-label="Close menu">
              <X size={18} />
            </button>
            {body}
          </aside>
        </div>
      )}
    </>
  );
}
