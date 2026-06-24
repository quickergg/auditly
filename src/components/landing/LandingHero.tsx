import Link from "next/link";
import { AuditlyLogo } from "@/components/branding/AuditlyLogo";

export function LandingHero() {
  const barData: [string, number][] = [
    ["1st Yr", 72],
    ["2nd Yr", 80],
    ["3rd Yr", 85],
    ["4th Yr", 78],
  ];

  return (
    <section className="py-20 md:py-28">
      <div className="max-w-6xl mx-auto px-6">
        <div className="grid lg:grid-cols-2 gap-14 items-center">
          {/* Text */}
          <div>
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-navy-50 text-navy-600 text-xs font-bold tracking-wide uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-400" aria-hidden="true" />
              Built for PUP Lopez · BS Accountancy
            </span>
            <h1 className="mt-5 text-5xl lg:text-6xl font-bold text-navy-600 leading-tight tracking-tight">
              Stop checking exams by hand.{" "}
              <em className="not-italic text-brand-400">Audit smarter.</em>
            </h1>
            <p className="mt-5 text-lg text-slate-500 leading-relaxed max-w-lg">
              Auditly is the qualifying-exam checker for the BS Accountancy program at
              PUP Lopez Campus. Scan answer sheets, get instant analytics, and give every
              student AI-generated feedback — all in one place.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="#cta"
                className="inline-flex items-center gap-2 bg-navy-600 text-white font-bold px-6 py-3.5 rounded-xl hover:bg-navy-700 transition-colors"
              >
                Get started
                <svg
                  width="16" height="16" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14M13 5l7 7-7 7" />
                </svg>
              </a>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 bg-white text-navy-600 font-bold px-6 py-3.5 rounded-xl border border-slate-200 hover:bg-navy-50 transition-colors"
              >
                Sign in
              </Link>
            </div>
            <div className="mt-7 flex flex-wrap gap-6 text-sm font-semibold text-slate-400">
              <span className="flex items-center gap-1.5">
                <MiniCheck /> 3-second per-paper checking
              </span>
              <span className="flex items-center gap-1.5">
                <MiniCheck /> Faculty &amp; student portals
              </span>
              <span className="flex items-center gap-1.5">
                <MiniCheck /> AI performance feedback
              </span>
            </div>
          </div>

          {/* Mock dashboard */}
          <div
            aria-hidden="true"
            className="relative rounded-2xl bg-gradient-to-br from-slate-100 to-navy-50 p-7"
            style={{ boxShadow: "0 30px 60px -20px rgba(26,43,76,0.20), 0 8px 24px rgba(26,43,76,0.06)" }}
          >
            <div className="bg-white rounded-xl shadow-card overflow-hidden">
              {/* Window chrome */}
              <div className="flex items-center gap-1.5 px-3.5 py-2.5 border-b border-slate-100">
                <span className="w-2 h-2 rounded-full bg-slate-300" />
                <span className="w-2 h-2 rounded-full bg-slate-300" />
                <span className="w-2 h-2 rounded-full" style={{ background: "#99BC85" }} />
                <span className="ml-auto text-xs text-slate-400 font-semibold">
                  app.auditly.edu.ph / dashboard
                </span>
              </div>
              {/* Dashboard body */}
              <div
                className="p-4 grid gap-3.5"
                style={{ gridTemplateColumns: "88px 1fr" }}
              >
                {/* Sidebar */}
                <div className="bg-navy-50 rounded-lg p-3 flex flex-col gap-2">
                  <div className="w-6 h-6 rounded-md bg-navy-600 flex items-center justify-center mb-1.5">
                    <AuditlyLogo size={12} className="text-white" />
                  </div>
                  <div className="h-2 rounded bg-navy-600 opacity-30" />
                  <div className="h-2 rounded bg-navy-100" style={{ width: "80%" }} />
                  <div className="h-2 rounded bg-navy-100" style={{ width: "60%" }} />
                  <div className="h-2 rounded bg-navy-100" style={{ width: "75%" }} />
                  <div className="h-2 rounded bg-navy-100" style={{ width: "55%" }} />
                </div>
                {/* Main content */}
                <div className="flex flex-col gap-2.5">
                  {/* Stat row */}
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: "Classes", value: "6",   sub: "Active term",   subColor: "text-slate-400" },
                      { label: "Pass Rate", value: "78%", sub: "↑ 4%",        subColor: "text-green-500" },
                      { label: "Pending",  value: "14",  sub: "to check",     subColor: "text-orange-400" },
                    ].map(({ label, value, sub, subColor }) => (
                      <div key={label} className="bg-slate-50 rounded-lg p-2.5">
                        <div className="text-[9px] font-bold text-slate-400 uppercase">{label}</div>
                        <div className="text-lg font-bold text-navy-600 mt-0.5">{value}</div>
                        <div className={`text-[8px] font-bold mt-0.5 ${subColor}`}>{sub}</div>
                      </div>
                    ))}
                  </div>
                  {/* Chart */}
                  <div className="bg-slate-50 rounded-lg p-3">
                    <div className="text-[10px] font-bold text-navy-600 mb-2">
                      Performance by Year Level
                    </div>
                    {barData.map(([label, pct]) => (
                      <div key={label} className="flex items-center gap-2 mb-1.5 last:mb-0">
                        <span className="text-[9px] font-bold text-slate-500 w-10">{label}</span>
                        <div className="flex-1 h-1.5 rounded-full bg-navy-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-navy-600"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[9px] font-bold text-navy-600 w-6 text-right">
                          {pct}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Float card — papers checked */}
            <div
              className="absolute top-6 -right-5 hidden lg:flex bg-white rounded-2xl p-3.5 items-center gap-3"
              style={{ boxShadow: "0 8px 32px rgba(26,43,76,0.12)" }}
            >
              <div className="w-8 h-8 rounded-lg bg-navy-50 flex items-center justify-center text-navy-600">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </div>
              <div>
                <div className="text-xs font-bold text-navy-600">42 papers checked</div>
                <div className="text-[11px] text-slate-400">in 2 minutes</div>
              </div>
            </div>

            {/* Float card — pass rate */}
            <div
              className="absolute bottom-8 -left-6 hidden lg:flex bg-white rounded-2xl p-3.5 items-center gap-3"
              style={{ boxShadow: "0 8px 32px rgba(26,43,76,0.12)" }}
            >
              <div className="w-8 h-8 rounded-lg bg-navy-50 flex items-center justify-center text-navy-600">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 3v18h18" /><path d="M7 14l4-4 3 3 5-5" />
                </svg>
              </div>
              <div>
                <div className="text-xs font-bold text-navy-600">+4% pass rate</div>
                <div className="text-[11px] text-slate-400">vs last semester</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function MiniCheck() {
  return (
    <svg
      width="14" height="14" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2.5"
      strokeLinecap="round" strokeLinejoin="round"
      className="text-brand-400" aria-hidden="true"
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}
