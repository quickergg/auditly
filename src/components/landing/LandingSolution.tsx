type BubbleStatus = "empty" | "filled" | "ok" | "wrong";

const bubbleRows: BubbleStatus[][] = [
  ["empty", "filled", "empty", "empty", "empty"],
  ["ok",    "empty",  "empty", "empty", "empty"],
  ["empty", "empty",  "ok",    "empty", "empty"],
  ["empty", "empty",  "empty", "wrong", "empty"],
  ["empty", "ok",     "empty", "empty", "empty"],
  ["empty", "empty",  "empty", "empty", "ok"  ],
  ["empty", "ok",     "empty", "empty", "empty"],
  ["ok",    "empty",  "empty", "empty", "empty"],
];

function bubbleClass(status: BubbleStatus): string {
  if (status === "ok")     return "h-3.5 rounded-full bg-navy-600 border border-navy-600";
  if (status === "wrong")  return "h-3.5 rounded-full bg-red-100 border border-red-400";
  if (status === "filled") return "h-3.5 rounded-full bg-navy-300 border border-navy-300";
  return "h-3.5 rounded-full bg-slate-100 border border-slate-200";
}

export function LandingSolution() {
  return (
    <section id="solution" className="py-24 scroll-mt-24">
      <div className="max-w-6xl mx-auto px-6">
        <div className="grid lg:grid-cols-2 gap-14 items-center">
          {/* Scan animation */}
          <div
            aria-hidden="true"
            className="bg-navy-50 rounded-2xl p-8 flex items-center justify-center relative overflow-hidden"
            style={{ aspectRatio: "4 / 3" }}
          >
            <div
              className="absolute inset-0"
              style={{ background: "radial-gradient(circle at 30% 30%, rgba(255,255,255,0.5), transparent 60%)" }}
            />
            <div
              className="relative bg-white rounded-xl p-4 flex flex-col gap-2"
              style={{
                width: "60%",
                aspectRatio: "3 / 4",
                boxShadow: "0 8px 32px rgba(26,43,76,0.12)",
              }}
            >
              <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider pb-1 border-b border-slate-100 mb-1">
                PUP-LC · QE-2025
              </div>
              {bubbleRows.map((row, i) => (
                <div
                  key={i}
                  className="grid items-center gap-1.5"
                  style={{ gridTemplateColumns: "16px repeat(5, 1fr)" }}
                >
                  <span className="text-[8px] font-bold text-slate-300">{i + 1}.</span>
                  {row.map((status, j) => (
                    <div key={j} className={bubbleClass(status)} />
                  ))}
                </div>
              ))}
              <div className="landing-scan-line" />
            </div>
          </div>

          {/* Text + checklist */}
          <div>
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-navy-50 text-navy-600 text-xs font-bold tracking-wide uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-400" aria-hidden="true" />
              The solution
            </span>
            <h2 className="mt-5 text-3xl lg:text-4xl font-bold text-navy-600 tracking-tight leading-snug">
              Auditly turns a 3-hour afternoon into{" "}
              <em className="not-italic text-brand-400">3 seconds.</em>
            </h2>
            <p className="mt-4 text-base text-slate-500 leading-relaxed">
              Drop a stack of scanned answer sheets into Auditly. The checker matches each
              paper against the answer key, posts results to your faculty dashboard, and
              generates a written performance summary for every student.
            </p>
            <ul className="mt-7 flex flex-col gap-4" role="list">
              <CheckItem
                title="Scan, don't grade"
                body="Camera or document scanner — Auditly handles skew, smudges, and double-marks."
              />
              <CheckItem
                title="One source of truth"
                body="Class lists, exam history, and analytics live in a single faculty workspace."
              />
              <CheckItem
                title="Built for the program"
                body="Designed around the BS Accountancy qualifying exam — topic difficulty index, year-level cohorts, retake tracking."
              />
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

function CheckItem({ title, body }: { title: string; body: string }) {
  return (
    <li className="flex gap-3.5">
      <span className="flex-shrink-0 w-7 h-7 rounded-full bg-navy-50 text-navy-600 flex items-center justify-center">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 6L9 17l-5-5" />
        </svg>
      </span>
      <div>
        <div className="text-sm font-bold text-navy-600">{title}</div>
        <p className="text-sm text-slate-500 mt-0.5 leading-relaxed">{body}</p>
      </div>
    </li>
  );
}
