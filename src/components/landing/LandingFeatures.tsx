import type { ReactNode } from "react";

export function LandingFeatures() {
  return (
    <section id="features" className="py-24 bg-slate-50 scroll-mt-24">
      <div className="max-w-6xl mx-auto px-6">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white text-navy-600 text-xs font-bold tracking-wide uppercase border border-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-brand-400" aria-hidden="true" />
            Features
          </span>
          <h2 className="mt-5 text-4xl font-bold text-navy-600 tracking-tight leading-snug">
            Everything the qualifying exam{" "}
            <em className="not-italic text-brand-400">actually needs.</em>
          </h2>
          <p className="mt-4 text-base text-slate-500 leading-relaxed">
            Four core capabilities, working together. Nothing extra — nothing missing.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-5">
          <FeatureCard
            iconVariant="navy"
            tag="Automated checking"
            title="Bubble-sheet scanning, item by item"
            body="Auditly reads filled bubbles directly from scanned answer sheets, validates against the master key, and flags ambiguous marks for review. A class of 40 papers is graded in under two minutes."
            icon={<DocumentCheckIcon />}
          />
          <FeatureCard
            iconVariant="brand"
            tag="AI analytics"
            title="Cohort and topic-level insight"
            body="Pass rates by year level, item difficulty index, and trends across semesters. See which topics consistently challenge students — and adjust your teaching plan with evidence."
            icon={<ChartLineIcon />}
          />
          <FeatureCard
            iconVariant="navy"
            tag="Student insights"
            title="AI-generated performance feedback"
            body='Every student gets a written summary of their result: strengths, weak topics, and suggested review focus. No more "65/100" with no context.'
            icon={<PersonPlusIcon />}
          />
          <FeatureCard
            iconVariant="navy"
            tag="Centralized data"
            title="One workspace for the whole program"
            body="Faculty share a class roster, a master answer key, and a permanent record of every exam taken. Department leads see the program — not just one section."
            icon={<DatabaseIcon />}
          />
        </div>
      </div>
    </section>
  );
}

function FeatureCard({
  iconVariant, tag, title, body, icon,
}: {
  iconVariant: "navy" | "brand";
  tag: string;
  title: string;
  body: string;
  icon: ReactNode;
}) {
  const iconClass =
    iconVariant === "brand"
      ? "bg-brand-50 text-brand-400"
      : "bg-navy-50 text-navy-600";
  const tagClass =
    iconVariant === "brand" ? "text-brand-400" : "text-navy-600";

  return (
    <div className="bg-white rounded-2xl p-8 shadow-card flex flex-col gap-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover">
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${iconClass}`}>
        {icon}
      </div>
      <span className={`text-[11px] font-bold uppercase tracking-widest ${tagClass}`}>
        {tag}
      </span>
      <h3 className="text-xl font-bold text-navy-600">{title}</h3>
      <p className="text-sm text-slate-500 leading-relaxed">{body}</p>
    </div>
  );
}

function DocumentCheckIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <path d="M9 13l2 2 4-4" />
    </svg>
  );
}

function ChartLineIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3v18h18" /><path d="M7 14l4-4 3 3 5-5" />
    </svg>
  );
}

function PersonPlusIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="8.5" cy="7" r="4" />
      <path d="M20 8v6M23 11h-6" />
    </svg>
  );
}

function DatabaseIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <ellipse cx="12" cy="5" rx="9" ry="3" />
      <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
    </svg>
  );
}
