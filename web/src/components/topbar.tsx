import { Bell, CalendarRange, Maximize2, MessageSquare, Search, Settings } from "lucide-react";
import Link from "@/components/link";

/** Top header bar (desktop): search, date & time, academic year, shortcuts and the signed-in user. */
export function Topbar({ name, staff }: { name: string; staff: boolean }) {
  const now = new Date();
  const ist = new Date(now.getTime() + 330 * 60_000);
  const y = ist.getUTCFullYear();
  const fyStart = ist.getUTCMonth() >= 3 ? y : y - 1; // Indian academic/financial year starts in April
  const date = now.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  const time = now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const icon = "grid size-7 place-items-center rounded-[5px] text-[#d9e4ef] hover:bg-white/10 hover:text-white";

  return (
    <header className="no-print sticky top-0 z-30 hidden h-[44px] items-center gap-4 border-b-2 border-[#e68a4b] bg-[linear-gradient(110deg,#17283e,#28445e)] px-3 text-white shadow-[0_2px_7px_#14283e18] lg:flex">
      <Link href={staff ? "/dashboard" : "/portal"} className="shrink-0 text-[17px] font-bold whitespace-nowrap"><span className="text-[#ffac72]">MASTER VLSI</span> · ERP 360°</Link>
      {staff && (
        <form action="/students" className="relative ml-4 w-56">
          <Search size={13} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400" />
          <input name="q" placeholder="Search students" aria-label="Search students" className="input py-1 pl-7 text-[12px]" />
        </form>
      )}
      <div className="leading-tight">
        <div className="text-[10px] text-[#d9e4ef]">Date &amp; time</div>
        <div className="text-[11px] text-white">{date} - {time}</div>
      </div>
      <div className="ml-auto flex items-center gap-1.5">
        <span className="mr-2 inline-flex items-center gap-1.5 text-[11px] text-[#d9e4ef]">
          <CalendarRange size={13} /> Academic Year : {fyStart} / {fyStart + 1}
        </span>
        {staff && (
          <>
            <Link href="/communication" className={icon} title="Notifications"><Bell size={16} /></Link>
            <Link href="/communication" className={icon} title="Messages"><MessageSquare size={16} /></Link>
            <Link href="/reports" className={icon} title="Reports"><Maximize2 size={15} /></Link>
            <Link href="/settings" className="ml-1 inline-flex items-center gap-1 rounded-[6px] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#211849] hover:bg-[#eef5fc]" title="Settings"><Settings size={13} /> Settings</Link>
          </>
        )}
        <span className="ml-1 grid size-7 place-items-center rounded-[5px] bg-[#c65d25] text-[11px] font-medium text-white" title={name}>{initials}</span>
      </div>
    </header>
  );
}
