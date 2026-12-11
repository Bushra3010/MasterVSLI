import type { CSSProperties, ReactNode } from "react";
import { fmtDate } from "@/lib/format";
import { REGISTRATIONS_LINE } from "@/lib/letters";
import type { Course, Letter, Student } from "@/lib/types";

/**
 * Training Completion Certificate (A4 landscape): red and gold corner ribbons, circuit traces, laurels,
 * the course on a red banner, the MasterVLSI seal, certificate number, issue date and a verification QR.
 * Everything is sized in container units, so it scales on screen and prints edge to edge.
 */

const W = 1414; // drawing units across (A4 landscape: 1414 × 1000)
const u = (n: number) => `${(n / W) * 100}cqw`; // drawing units → container width units
const GOLD = "#d4a017";
const RED = "#c8102e";
const SERIF = 'Georgia, "Times New Roman", "Noto Serif", serif';

/** Circuit traces on one side: lines from the edge that bend 45° and end in a small ring. */
function Traces({ flip }: { flip?: boolean }) {
  const rows = Array.from({ length: 8 }, (_, i) => {
    const y = 330 + i * 30;
    const run = 70 + ((i * 37) % 3) * 26;
    const rise = i % 2 ? 26 : -26;
    const tail = 18 + ((i * 53) % 3) * 12;
    const x1 = 40 + run, x2 = x1 + 26, x3 = x2 + tail;
    return { d: `M40 ${y} H${x1} L${x2} ${y + rise} H${x3}`, cx: x3 + 6, cy: y + rise };
  });
  return (
    <g transform={flip ? `translate(${W} 0) scale(-1 1)` : undefined} stroke="#4b5563" strokeWidth="2" fill="none">
      {rows.map((r, i) => (
        <g key={i}>
          <path d={r.d} />
          <circle cx={r.cx} cy={r.cy} r="6" fill="white" />
        </g>
      ))}
    </g>
  );
}

/** A gold laurel branch; mirrored for the right side. */
function Laurel({ x, y, flip }: { x: number; y: number; flip?: boolean }) {
  const leaves = Array.from({ length: 6 }, (_, i) => {
    const t = i / 5;
    const lx = Math.sin(t * 1.2) * 34;
    const ly = -t * 92;
    return { lx, ly, rot: -35 + t * 50 };
  });
  return (
    <g transform={`translate(${x} ${y}) ${flip ? "scale(-1 1)" : ""}`}>
      <path d="M0 0 C 26 -30 34 -64 30 -100" stroke="url(#cert-gold)" strokeWidth="4" fill="none" />
      {leaves.map((l, i) => (
        <g key={i}>
          <ellipse cx={l.lx - 12} cy={l.ly} rx="15" ry="6.5" transform={`rotate(${l.rot - 30} ${l.lx - 12} ${l.ly})`} fill="url(#cert-gold)" />
          <ellipse cx={l.lx + 12} cy={l.ly - 6} rx="15" ry="6.5" transform={`rotate(${l.rot + 40} ${l.lx + 12} ${l.ly - 6})`} fill="url(#cert-gold)" />
        </g>
      ))}
    </g>
  );
}

/** A small gold medal with a star, for the ends of the citation box. */
function Medal({ x, y }: { x: number; y: number }) {
  const star = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 6 : 14;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
  }).join(" ");
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-14 12 L-22 44 L-10 38 L-4 50 L4 18 Z M14 12 L22 44 L10 38 L4 50 L-4 18 Z" fill={RED} />
      <circle r="24" fill="url(#cert-gold)" stroke="#b8860b" strokeWidth="2" />
      <polygon points={star} fill="white" />
    </g>
  );
}

/** Gold rule with a small diamond in the middle. */
const Rule = ({ y, w }: { y: number; w: number }) => (
  <g>
    <line x1={W / 2 - w / 2} x2={W / 2 + w / 2} y1={y} y2={y} stroke="url(#cert-gold-h)" strokeWidth="2.5" />
    <rect x={W / 2 - 7} y={y - 7} width="14" height="14" transform={`rotate(45 ${W / 2} ${y})`} fill={GOLD} />
  </g>
);

/** "ASIC Design Verification (SV + UVM)" → "Design Verification"; unknown courses read "VLSI design". */
function focusOf(course?: string | null) {
  const n = (course ?? "").toLowerCase();
  const known: [string, string][] = [["verification", "Design Verification"], ["physical", "Physical Design"], ["dft", "Design for Testability"], ["analog", "Analog Layout & Design"], ["rtl", "RTL Design"], ["fpga", "FPGA Design"], ["sta", "Static Timing Analysis"]];
  if (/\b(dv|uvm|systemverilog)\b/.test(n)) return "Design Verification";
  return known.find(([k]) => n.includes(k))?.[1] ?? "VLSI design";
}

const at = (top: number, extra: CSSProperties = {}): CSSProperties => ({ position: "absolute", left: 0, right: 0, top: `${top / 10}%`, textAlign: "center", lineHeight: 1, whiteSpace: "nowrap", ...extra });

export function TrainingCertificate({ letter: l, student: s, course: c, qr, seal, signature, verifyUrl }: {
  letter: Letter; student: Student | null; course: Course | null; qr: string; seal: string; signature?: string | null; verifyUrl?: string;
}) {
  const d = l.data;
  const name = s?.full_name ?? "—";
  // His / Her from the gender in the student's record; "Their" when it is Other or not filled in.
  const g = (s?.gender ?? "").trim().toLowerCase();
  const possessive = g === "male" ? "His" : g === "female" ? "Her" : "Their";
  const programme = d.programme || c?.name || "VLSI Training Program";
  const subtitle = d.subtitle || "Advanced Industry-Oriented Training";
  const focus = d.focus || focusOf(c?.name);
  const period: ReactNode = d.start && d.end ? <>From {fmtDate(d.start)} to {fmtDate(d.end)}</>
    : d.start ? <>From {fmtDate(d.start)}</> : d.end ? <>Completed on {fmtDate(d.end)}</> : null;
  // Long course names get a smaller banner font so they stay on one line.
  const bannerSize = programme.length > 44 ? 30 : programme.length > 34 ? 36 : 44;

  return (
    <div className="training-cert mx-auto w-full max-w-5xl bg-white shadow-sm print:max-w-none print:shadow-none" style={{ containerType: "inline-size", fontFamily: SERIF, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
      <style>{"@media print { @page { size: A4 landscape; margin: 0 } .training-cert { width: 297mm !important; } }"}</style>
      <div className="relative w-full overflow-hidden" style={{ aspectRatio: "1.414 / 1", color: "#111" }}>
        {/* Frame, ribbons, circuit traces, laurels, rules and medals */}
        <svg viewBox={`0 0 ${W} 1000`} className="absolute inset-0 size-full" aria-hidden>
          <defs>
            <linearGradient id="cert-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#f7d774" /><stop offset=".5" stopColor="#d4a017" /><stop offset="1" stopColor="#a8770a" />
            </linearGradient>
            <linearGradient id="cert-gold-h" x1="0" x2="1">
              <stop offset="0" stopColor="#d4a017" stopOpacity="0" /><stop offset=".2" stopColor="#d4a017" /><stop offset=".8" stopColor="#d4a017" /><stop offset="1" stopColor="#d4a017" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="cert-red" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#7f0a1a" /><stop offset=".45" stopColor="#d0142c" /><stop offset="1" stopColor="#9b0d20" />
            </linearGradient>
          </defs>
          <rect x="14" y="14" width={W - 28} height="972" fill="none" stroke="url(#cert-gold)" strokeWidth="8" />
          <rect x="30" y="30" width={W - 60} height="940" fill="none" stroke="#e8c25a" strokeWidth="1.5" />
          {[0, 180].map((r) => (
            <g key={r} transform={r ? `rotate(180 ${W / 2} 500)` : undefined}>
              <path d="M30 30 H360 C 230 48 110 120 30 250 Z" fill="url(#cert-red)" />
              <path d="M30 250 C 110 120 230 48 360 30 H392 C 240 62 120 136 30 288 Z" fill="url(#cert-gold)" />
            </g>
          ))}
          <Traces />
          <Traces flip />
          <Laurel x={238} y={250} />
          <Laurel x={W - 238} y={250} flip />
          <Rule y={262} w={620} />
          <Rule y={392} w={660} />
          <line x1="150" x2="262" y1="758" y2="758" stroke={GOLD} strokeWidth="3" />
          <line x1={W - 262} x2={W - 150} y1="758" y2="758" stroke={GOLD} strokeWidth="3" />
          <rect x="662" y="832" width="6" height="84" fill="url(#cert-gold)" />
        </svg>

        {/* eslint-disable-next-line @next/next/no-img-element -- static brand logo */}
        <img src="/logo-official.png" alt="MasterVLSI — Leader In Semiconductor Industry" style={{ position: "absolute", top: "6.5%", left: "50%", transform: "translateX(-50%)", height: "9%" }} />

        <div style={at(38, { fontFamily: "Arial, sans-serif", fontSize: u(14), fontWeight: 700, color: "#7f0a1a", letterSpacing: "0.03em" })}>{REGISTRATIONS_LINE}</div>
        <div style={at(168, { fontSize: u(64), fontWeight: 700, letterSpacing: "-0.01em" })}>Certificate of Completion</div>
        <div style={at(280, { fontSize: u(28), fontStyle: "italic", fontWeight: 600, letterSpacing: "0.04em" })}>This is to certify that</div>
        <div style={at(316, { fontSize: u(60), fontWeight: 800, color: RED, letterSpacing: "0.02em", textTransform: "uppercase" })}>{name}</div>
        <div style={at(408, { fontSize: u(28), fontWeight: 700 })}>has successfully completed the</div>

        {/* Red banner with notched ends, gold edge */}
        <div style={{ position: "absolute", top: "45%", left: "18%", right: "18%", height: "8.4%", background: "linear-gradient(90deg,#b8860b,#f7d774,#b8860b)", clipPath: "polygon(0 0,100% 0,96% 50%,100% 100%,0 100%,4% 50%)" }}>
          <div style={{ position: "absolute", inset: "7% 0.6%", background: "linear-gradient(90deg,#8e0b1d,#d0142c 30%,#d0142c 70%,#8e0b1d)", clipPath: "polygon(0 0,100% 0,96% 50%,100% 100%,0 100%,4% 50%)", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontWeight: 700, fontSize: u(bannerSize), whiteSpace: "nowrap", padding: "0 6%" }}>
            {programme}
          </div>
        </div>
        <div style={{ position: "absolute", top: "52.6%", left: "29%", right: "29%", height: "4.6%", background: "linear-gradient(90deg,#d4a017,#f7d774 50%,#d4a017)", clipPath: "polygon(0 0,100% 0,97% 100%,3% 100%)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: u(28), color: "#2b1d00", whiteSpace: "nowrap" }}>
          {subtitle}
        </div>

        {period && <div style={at(588, { fontSize: u(40), fontWeight: 700 })}>{period}</div>}

        {/* Citation box */}
        <div style={{ position: "absolute", top: "64.4%", left: "10.5%", right: "10.5%", height: "8%", borderRadius: "999px", border: `2px solid ${GOLD}`, background: "linear-gradient(90deg,#fdf1cf,#fffaf0 50%,#fdf1cf)", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontStyle: "italic", fontWeight: 600, fontSize: u(23), lineHeight: 1.3, padding: "0 7%", whiteSpace: "nowrap" }}>
          <span>The trainee has successfully completed the program,<br />gaining hands-on experience in industry-relevant {focus}.</span>
        </div>
        {/* Medals sit on the ends of the citation box, so they are drawn above it */}
        <svg viewBox={`0 0 ${W} 1000`} className="pointer-events-none absolute inset-0 size-full" aria-hidden>
          <Medal x={205} y={680} />
          <Medal x={W - 205} y={680} />
        </svg>
        <div style={at(746, { fontSize: u(25), fontStyle: "italic", fontWeight: 700 })}>{possessive} dedication and exceptional work are truly commendable.</div>

        {/* Signatory */}
        <div style={{ position: "absolute", left: "8.5%", width: "19%", top: "79%", textAlign: "center", fontWeight: 700, fontSize: u(21), lineHeight: 1.3 }}>
          <div style={{ height: u(62), display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- uploaded signature (Settings → Branding) */}
            {signature && <img src={signature} alt="Authorised signature" style={{ maxHeight: "100%", maxWidth: "100%", objectFit: "contain", mixBlendMode: "multiply" }} />}
          </div>
          <div style={{ height: 3, background: GOLD, margin: `${u(6)} 0 ${u(8)}` }} />
          Founder &amp; Director<br />MasterVLSI<br />Authorised Signatory<br />Lipsa Jain
        </div>

        {/* Seal */}
        {/* eslint-disable-next-line @next/next/no-img-element -- MasterVLSI seal or the uploaded one */}
        <img src={seal} alt="MasterVLSI seal" style={{ position: "absolute", left: "31%", top: "79.5%", width: "11%", aspectRatio: "1", objectFit: "contain", mixBlendMode: "multiply" }} />

        {/* Certificate number and date */}
        <div style={{ position: "absolute", left: "48.5%", top: "84%", fontWeight: 700, fontSize: u(20), lineHeight: 1.6 }}>
          <table style={{ borderCollapse: "collapse" }}>
            <tbody>
              {[["Certificate No.", l.serial_no], ["Date of Issue", fmtDate(d.end || l.issued_at)], ...(d.grade ? [["Grade", d.grade]] : [])].map(([k, v]) => (
                <tr key={k}><td style={{ paddingRight: u(14) }}>{k}</td><td style={{ paddingRight: u(10) }}>:</td><td>{v}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Verification QR */}
        {verifyUrl && (
          <div style={at(959, { fontFamily: "Arial, sans-serif", fontSize: u(12), color: "#444" })}>
            Verify this certificate by scanning the QR code or at {verifyUrl.replace(/^https?:\/\//, "")}
          </div>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element -- data: URL QR, explained by the verify line at the bottom */}
        <img src={qr} alt="Verification QR code — scan to verify" style={{ position: "absolute", left: "78.5%", top: "79%", width: "7%" }} />
      </div>
    </div>
  );
}
