import type { ReactNode } from "react";

type Step = {
  num: string;
  label: string;
  title: string;
  body: string;
  icon: ReactNode;
};

export function LandingHowItWorks() {
  const steps: Step[] = [
    {
      num: "1",
      label: "Upload",
      title: "Upload sheets",
      body: "Drag a folder of scanned PDFs or photos. Auditly auto-pairs each sheet with the right student.",
      icon: <UploadIcon />,
    },
    {
      num: "2",
      label: "Process",
      title: "Auto-check",
      body: "The checker grades each paper against your master answer key — handling skew, smudges, double-marks.",
      icon: <CogIcon />,
    },
    {
      num: "3",
      label: "Analyze",
      title: "Analyze cohort",
      body: "Pass rate, topic difficulty, year-level breakdowns, and student rankings update in real time.",
      icon: <ChartIcon />,
    },
    {
      num: "4",
      label: "Results",
      title: "Release results",
      body: "Publish to the student portal with one click — each student sees their score plus an AI-written summary.",
      icon: <PulseIcon />,
    },
  ];

  return (
    <section id="how" className="py-24 scroll-mt-24">
      <div className="max-w-6xl mx-auto px-6">
        <div className="rounded-3xl bg-gradient-to-br from-brand-600 to-navy-600 px-8 md:px-14 py-20">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 text-white/80 text-xs font-bold tracking-wide uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-gold-400" aria-hidden="true" />
              How it works
            </span>
            <h2 className="mt-5 text-4xl font-bold text-white tracking-tight leading-snug">
              From answer sheet to insight in four steps.
            </h2>
            <p className="mt-4 text-base text-white/70 leading-relaxed">
              Designed to fit how qualifying exams already run at PUP Lopez — not the other way around.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {steps.map((step) => (
              <div
                key={step.num}
                className="bg-white/5 border border-white/10 rounded-2xl p-7"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-lg bg-gold-400 text-navy-600 flex items-center justify-center text-xs font-bold">
                    {step.num}
                  </span>
                  <span className="text-xs font-bold tracking-widest text-gold-400 uppercase">
                    {step.label}
                  </span>
                </div>
                <div className="mt-6 mb-4 w-11 h-11 rounded-xl bg-white/10 text-gold-400 flex items-center justify-center">
                  {step.icon}
                </div>
                <h3 className="text-lg font-bold text-white mb-1.5">{step.title}</h3>
                <p className="text-sm text-white/70 leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function UploadIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

function CogIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3v18h18" /><path d="M7 14l4-4 3 3 5-5" />
    </svg>
  );
}

function PulseIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </svg>
  );
}
