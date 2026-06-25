import Link from "next/link";

export function LandingRoles() {
  const facultyItems = [
    "Class & student roster management",
    "Master answer key editor with item difficulty",
    "Cohort analytics & exportable reports",
    "Notification center for pending reviews",
  ];

  const studentItems = [
    "Personal exam history & class rank",
    "Topic-by-topic strength breakdown",
    "AI-written feedback on every result",
    "Mock exams & review recommendations",
  ];

  return (
    <section id="roles" className="py-24 scroll-mt-24">
      <div className="max-w-6xl mx-auto px-6">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-navy-50 text-navy-600 text-xs font-bold tracking-wide uppercase">
            <span className="w-1.5 h-1.5 rounded-full bg-brand-400" aria-hidden="true" />
            Two portals, one system
          </span>
          <h2 className="mt-5 text-4xl font-bold text-navy-600 tracking-tight leading-snug">
            Built for both sides of the exam.
          </h2>
          <p className="mt-4 text-base text-slate-500 leading-relaxed">
            Faculty get the controls and analytics. Students get clarity and feedback.
            Same data, different view.
          </p>
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Faculty card */}
          <div className="bg-brand-50 rounded-3xl p-10">
            <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-white/70 text-navy-600 text-xs font-bold">
              For Faculty
            </span>
            <h3 className="mt-4 text-3xl font-bold text-navy-600 tracking-tight">
              Faculty Portal
            </h3>
            <p className="mt-3 text-sm text-slate-500 leading-relaxed">
              Manage classes, post answer keys, and review performance across every section
              you teach.
            </p>
            <ul className="mt-6 flex flex-col gap-2.5" role="list">
              {facultyItems.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm font-semibold text-navy-600">
                  <CheckMark />
                  {item}
                </li>
              ))}
            </ul>
            {/* Mini data visualization */}
            <div className="mt-7 bg-white/60 rounded-xl p-4 flex flex-col gap-2.5">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-navy-50 flex items-center justify-center text-[10px] font-bold text-navy-600">RA</span>
                <span className="flex-1 text-xs font-semibold text-navy-600">Prof. Ana Reyes — 4th Year B</span>
                <span className="text-xs font-bold text-brand-400">85%</span>
              </div>
              <div className="h-1 rounded-full bg-slate-200 overflow-hidden">
                <div className="h-full rounded-full bg-navy-600" style={{ width: "85%" }} />
              </div>
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-navy-50 flex items-center justify-center text-[10px] font-bold text-navy-600">JC</span>
                <span className="flex-1 text-xs font-semibold text-navy-600">Prof. Juan Cruz — 2nd Year A</span>
                <span className="text-xs font-bold text-brand-400">72%</span>
              </div>
              <div className="h-1 rounded-full bg-slate-200 overflow-hidden">
                <div className="h-full rounded-full bg-navy-600" style={{ width: "72%" }} />
              </div>
            </div>
            <div className="mt-7">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 bg-navy-600 text-white font-bold text-sm px-5 py-3 rounded-xl hover:bg-navy-700 transition-colors"
              >
                Sign In to Faculty Portal
                <ArrowIcon />
              </Link>
            </div>
          </div>

          {/* Student card */}
          <div className="bg-navy-50 rounded-3xl p-10">
            <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-white/70 text-navy-600 text-xs font-bold">
              For Students
            </span>
            <h3 className="mt-4 text-3xl font-bold text-navy-600 tracking-tight">
              Student Portal
            </h3>
            <p className="mt-3 text-sm text-slate-500 leading-relaxed">
              See your scores, your topic-level performance, and AI-written feedback —
              the moment results are released.
            </p>
            <ul className="mt-6 flex flex-col gap-2.5" role="list">
              {studentItems.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm font-semibold text-navy-600">
                  <CheckMark />
                  {item}
                </li>
              ))}
            </ul>
            {/* Mini data visualization */}
            <div className="mt-7 bg-white/60 rounded-xl p-4 flex flex-col gap-2.5">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-white flex items-center justify-center text-[10px] font-bold text-navy-600">MS</span>
                <span className="flex-1 text-xs font-semibold text-navy-600">Maria Santos — Latest score</span>
                <span className="text-xs font-bold text-brand-400">88%</span>
              </div>
              <div className="h-1 rounded-full bg-slate-200 overflow-hidden">
                <div className="h-full rounded-full bg-navy-600" style={{ width: "88%" }} />
              </div>
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-white flex items-center justify-center text-[11px] font-bold text-gold-400">★</span>
                <span className="flex-1 text-xs font-semibold text-navy-600">Class rank · 4 of 38</span>
                <span className="text-xs font-bold text-brand-400">Top 11%</span>
              </div>
              <div className="h-1 rounded-full bg-slate-200 overflow-hidden">
                <div className="h-full rounded-full bg-navy-600" style={{ width: "89%" }} />
              </div>
            </div>
            <div className="mt-7 flex flex-col gap-2">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 bg-white text-navy-600 font-bold text-sm px-5 py-3 rounded-xl border border-slate-200 hover:bg-white/80 transition-colors self-start"
              >
                Sign In to Student Portal
                <ArrowIcon />
              </Link>
              <p className="text-xs text-slate-400">
                Use the invite link provided by your faculty.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function CheckMark() {
  return (
    <svg
      width="14" height="14" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2.5"
      strokeLinecap="round" strokeLinejoin="round"
      className="text-brand-400 mt-0.5 flex-shrink-0"
      aria-hidden="true"
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg
      width="14" height="14" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14M13 5l7 7-7 7" />
    </svg>
  );
}
