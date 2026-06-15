import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { AnimatedBar } from "@/components/AnimatedBar";

// ─── Topic analysis helper ────────────────────────────────────────────────────
interface TopicStat {
  topic: string;
  correct: number;
  total: number;
  percent: number;
}

function buildTopicStats(answers: { isCorrect: boolean; question: { topic: string | null } | null }[]): TopicStat[] {
  const map = new Map<string, { correct: number; total: number }>();
  for (const a of answers) {
    const t = a.question?.topic?.trim() || null;
    if (!t) continue;
    const cur = map.get(t) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (a.isCorrect) cur.correct += 1;
    map.set(t, cur);
  }
  return Array.from(map.entries()).map(([topic, { correct, total }]) => ({
    topic,
    correct,
    total,
    percent: total > 0 ? Math.round((correct / total) * 100) : 0,
  }));
}

function buildInsight(topicStats: TopicStat[], percent: number | null, passed: boolean | null): string {
  const pct = percent ?? 0;
  const strengths = topicStats.filter((t) => t.percent >= 75).sort((a, b) => b.percent - a.percent);
  const improvements = topicStats.filter((t) => t.percent < 75).sort((a, b) => a.percent - b.percent);

  if (topicStats.length === 0) {
    if (passed) return "Congratulations — you passed this exam. Keep up the excellent work!";
    if (pct >= 65) return "You are close to the passing threshold. Review the exam topics and try again.";
    return "Review the exam topics carefully. Focused preparation will improve your next result.";
  }

  const topStrengths = strengths.slice(0, 2).map((t) => t.topic);
  const topWeaknesses = improvements.slice(0, 2).map((t) => t.topic);

  if (strengths.length > 0 && improvements.length === 0) {
    return `You performed strongly across all topics${topStrengths.length > 0 ? `, especially in ${topStrengths.join(" and ")}` : ""}. Excellent work!`;
  }
  if (strengths.length === 0 && improvements.length > 0) {
    return `Focus additional review time on ${topWeaknesses.join(" and ")}. Consistent practice in these areas will raise your score.`;
  }
  if (topStrengths.length > 0 && topWeaknesses.length > 0) {
    return `You performed strongly in ${topStrengths.join(" and ")}. Focus additional review time on ${topWeaknesses.join(" and ")}.`;
  }
  return passed
    ? "Good work on this exam. Continue reinforcing your strong areas."
    : "Review your weaker topics to improve your next result.";
}
// ─────────────────────────────────────────────────────────────────────────────

export default async function ExamDetailPage({ params }: { params: { attemptId: string } }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
      answers: { include: { question: true }, orderBy: { question: { number: "asc" } } },
    },
  });
  if (!attempt) notFound();
  if (attempt.studentId !== user.studentId) redirect("/student");
  if (attempt.status !== "SUBMITTED") redirect("/student/exams");

  if (!attempt.exam.resultsPublished) {
    return (
      <div className="space-y-6 max-w-3xl">
        <div className="mb-2">
          <Link
            href="/student/exams"
            className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-600 transition-colors mb-4"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 19l-7-7 7-7" />
            </svg>
            Back to My Exams
          </Link>
          <h1 className="page-title">{attempt.exam.title}</h1>
          <p className="body-text mt-1">
            {attempt.exam.class?.code ?? ""}
            {attempt.enteredAt
              ? ` · ${new Date(attempt.enteredAt).toLocaleDateString("en-PH", {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}`
              : ""}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div>
              <p className="text-sm font-semibold text-amber-800">Results Pending Release</p>
              <p className="text-sm text-amber-700 mt-1">
                Your exam has been graded and is awaiting faculty release. Your results
                will become available once your instructor publishes them.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const correct   = attempt.answers.filter(a => a.isCorrect).length;
  const incorrect = attempt.answers.filter(a => !a.isCorrect && a.chosen).length;
  const blank     = attempt.answers.filter(a => !a.chosen).length;
  const total     = attempt.answers.length;

  const topicStats = buildTopicStats(attempt.answers);
  const strengths    = topicStats.filter(t => t.percent >= 75).sort((a, b) => b.percent - a.percent);
  const improvements = topicStats.filter(t => t.percent < 75).sort((a, b) => a.percent - b.percent);
  const insight = buildInsight(topicStats, attempt.percent ?? null, attempt.passed ?? null);
  const hasTopics = topicStats.length > 0;

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Back link + score hero */}
      <div className="mb-2">
        <Link href="/student/exams" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-600 transition-colors mb-4">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 19l-7-7 7-7" /></svg>
          Back to My Exams
        </Link>
        <h1 className="page-title">{attempt.exam.title}</h1>
        <p className="body-text mt-1">
          {attempt.exam.class?.code ?? ""}
          {attempt.enteredAt
            ? ` · ${new Date(attempt.enteredAt).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" })}`
            : ""}
        </p>
        <div className="flex items-center gap-4 mt-4">
          <span className="text-5xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">{attempt.percent?.toFixed(1)}%</span>
          <Badge variant={attempt.passed ? "gold" : "danger"} dot>
            {attempt.passed ? "PASSED" : "FAILED"}
          </Badge>
        </div>
      </div>

      {/* Score summary — counts only, no correct answers exposed */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-emerald-50 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-emerald-600 tabular-nums">{correct}</p>
          <p className="text-xs text-emerald-700 font-medium mt-0.5">Correct</p>
        </div>
        <div className="bg-red-50 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-red-500 tabular-nums">{incorrect}</p>
          <p className="text-xs text-red-600 font-medium mt-0.5">Incorrect</p>
        </div>
        <div className="bg-slate-50 dark:bg-zinc-800 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-slate-400 tabular-nums">{blank}</p>
          <p className="text-xs text-slate-500 font-medium mt-0.5">Blank</p>
        </div>
      </div>

      {/* Insight card */}
      <div className="rounded-xl bg-gradient-to-br from-navy-600 to-navy-700 dark:from-zinc-700 dark:to-zinc-800 p-5 text-white shadow-card">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" /></svg>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-white/60 mb-1">Insight</p>
            <p className="text-sm text-white/90 leading-relaxed">{insight}</p>
          </div>
        </div>
      </div>

      {/* Topic performance — only shown if questions have topic data */}
      {hasTopics && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Strength Areas */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                <h2 className="card-title">Strength Areas</h2>
              </div>
            </CardHeader>
            <CardBody>
              {strengths.length === 0 ? (
                <p className="text-sm text-slate-400 py-2">No topics at passing level yet.</p>
              ) : (
                <div className="space-y-4">
                  {strengths.map((t, i) => (
                    <div key={t.topic}>
                      <div className="flex justify-between text-sm mb-1.5">
                        <span className="font-medium text-slate-700 dark:text-zinc-300 truncate pr-2">{t.topic}</span>
                        <span className="text-emerald-600 font-semibold tabular-nums shrink-0">{t.percent}%</span>
                      </div>
                      <AnimatedBar percent={t.percent} colorClass="bg-emerald-500" height="h-2" delay={i * 80} />
                      <p className="caption-text mt-1">{t.correct}/{t.total} correct</p>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          {/* Areas for Improvement */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                <h2 className="card-title">Areas for Improvement</h2>
              </div>
            </CardHeader>
            <CardBody>
              {improvements.length === 0 ? (
                <p className="text-sm text-emerald-600 font-medium py-2">All topics at passing level.</p>
              ) : (
                <div className="space-y-4">
                  {improvements.map((t, i) => (
                    <div key={t.topic}>
                      <div className="flex justify-between text-sm mb-1.5">
                        <span className="font-medium text-slate-700 dark:text-zinc-300 truncate pr-2">{t.topic}</span>
                        <span className={`font-semibold tabular-nums shrink-0 ${t.percent < 50 ? "text-red-500" : "text-amber-600"}`}>{t.percent}%</span>
                      </div>
                      <AnimatedBar
                        percent={t.percent}
                        colorClass={t.percent < 50 ? "bg-red-400" : "bg-amber-400"}
                        height="h-2"
                        delay={i * 80}
                      />
                      <p className="caption-text mt-1">{t.correct}/{t.total} correct</p>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* No-topic fallback: show score breakdown only */}
      {!hasTopics && total > 0 && (
        <Card>
          <CardHeader><h2 className="card-title">Score Breakdown</h2></CardHeader>
          <CardBody>
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-sm mb-1.5">
                  <span className="text-slate-600">Your Score</span>
                  <span className="font-semibold tabular-nums">{attempt.percent?.toFixed(1)}%</span>
                </div>
                <AnimatedBar
                  percent={attempt.percent ?? 0}
                  colorClass={attempt.passed ? "bg-emerald-500" : "bg-brand-600"}
                  height="h-3"
                  delay={200}
                />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <span className="caption-text">Passing mark:</span>
                <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{attempt.exam.passingPercent ?? 75}%</span>
              </div>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
