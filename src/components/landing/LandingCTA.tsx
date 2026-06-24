import Link from "next/link";

export function LandingCTA() {
  return (
    <section id="cta" className="py-24 scroll-mt-24">
      <div className="max-w-6xl mx-auto px-6">
        <div className="rounded-3xl bg-brand-50 px-8 md:px-20 py-20 text-center">
          <h2 className="text-4xl md:text-5xl font-bold text-navy-600 tracking-tight leading-tight">
            Give your faculty their{" "}
            <em className="not-italic text-brand-400">afternoons back.</em>
          </h2>
          <p className="mt-5 mx-auto max-w-lg text-base text-slate-500 leading-relaxed">
            Faculty access is provisioned by your IT administrator. Contact your
            department or system administrator to get started.
          </p>
          <div className="mt-8 flex flex-wrap gap-3 justify-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 bg-navy-600 text-white font-bold px-7 py-4 rounded-xl hover:bg-navy-700 transition-colors"
            >
              Sign in to Auditly
              <svg
                width="16" height="16" viewBox="0 0 24 24"
                fill="none" stroke="currentColor" strokeWidth="2"
                strokeLinecap="round" strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14M13 5l7 7-7 7" />
              </svg>
            </Link>
          </div>
          <p className="mt-6 text-sm text-slate-400">
            Students: use the invite link provided by your faculty to join a class.
          </p>
        </div>
      </div>
    </section>
  );
}
