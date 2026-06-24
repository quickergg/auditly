import type { ReactNode } from "react";

export function LandingProblem() {
  return (
    <section id="problem" className="py-24 bg-brand-50 scroll-mt-24">
      <div className="max-w-6xl mx-auto px-6">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white text-navy-600 text-xs font-bold tracking-wide uppercase border border-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-brand-400" aria-hidden="true" />
            The problem
          </span>
          <h2 className="mt-5 text-4xl font-bold text-navy-600 tracking-tight leading-snug">
            Manual checking is{" "}
            <em className="not-italic text-brand-400">quietly expensive.</em>
          </h2>
          <p className="mt-4 text-base text-slate-500 leading-relaxed">
            Faculty in the BS Accountancy program are shouldering hours of repetitive work
            — and students are waiting days for results that should be instant.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <PainCard
            icon={<ClockIcon />}
            title="5 minutes per paper"
            stat="~5"
            unit="min"
            body="Every multiple-choice paper is graded by hand, item by item. Five minutes adds up fast across a class roster."
          />
          <PainCard
            icon={<CalendarIcon />}
            title="3+ hours per class"
            stat="3+"
            unit="hrs"
            body="A single qualifying exam consumes most of an afternoon — time that could be spent on teaching, feedback, and curriculum design."
          />
          <PainCard
            icon={<XIcon />}
            title="No analytics, no system"
            stat="0"
            unit="dashboards"
            body="Scores live in spreadsheets and notebooks. There's no central record, no item analysis, and no way to see trends across classes."
          />
        </div>
      </div>
    </section>
  );
}

function PainCard({
  icon, title, stat, unit, body,
}: {
  icon: ReactNode;
  title: string;
  stat: string;
  unit: string;
  body: string;
}) {
  return (
    <div className="bg-white rounded-2xl p-7 shadow-card">
      <div className="w-11 h-11 rounded-xl bg-red-50 text-red-500 flex items-center justify-center mb-5">
        {icon}
      </div>
      <h3 className="text-lg font-bold text-navy-600">{title}</h3>
      <div className="mt-2 text-4xl font-bold text-navy-600 tracking-tight">
        {stat}
        <span className="text-base text-slate-400 font-semibold ml-1">{unit}</span>
      </div>
      <p className="mt-3 text-sm text-slate-500 leading-relaxed">{body}</p>
    </div>
  );
}

function ClockIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}
