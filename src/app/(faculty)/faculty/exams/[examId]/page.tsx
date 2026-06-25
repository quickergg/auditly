import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Badge } from "@/components/ui/Badge";
import { ExamHeader } from "./ExamHeader";
import { ExamArchiveButton } from "./ExamArchiveButton";
import { ExamRestoreButton } from "./ExamRestoreButton";

type Status = "DRAFT" | "PUBLISHED" | "CLOSED";

export default async function ExamPage({ params }: { params: { examId: string } }) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: {
      class: {
        include: { _count: { select: { enrollments: true } } },
      },
      _count: { select: { questions: true } },
      attempts: { select: { status: true, score: true, percent: true } },
    },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const questionCount = exam._count.questions;
  const enrollmentCount = exam.class._count.enrollments;
  const submittedAttempts = exam.attempts.filter((a) => a.status === "SUBMITTED");
  const submittedCount = submittedAttempts.length;

  const avgScore =
    submittedCount > 0
      ? submittedAttempts.reduce((s, a) => s + (a.percent ?? 0), 0) / submittedCount
      : null;

  const passCount = submittedAttempts.filter((a) => {
    const pct = a.percent ?? 0;
    return pct >= exam.passingPercent;
  }).length;

  const statusVariant: Record<Status, "draft" | "published" | "closed"> = {
    DRAFT: "draft",
    PUBLISHED: "published",
    CLOSED: "closed",
  };

  return (
    <div className="space-y-6">
      {/* Archived banner */}
      {exam.archivedAt && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-4 py-3 flex items-center justify-between gap-4">
          <p className="text-sm text-amber-800 dark:text-amber-300">
            This exam is archived. It is hidden from your active exam list.
          </p>
          <ExamRestoreButton examId={exam.id} />
        </div>
      )}

      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm">
        <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
        <span className="text-slate-300">/</span>
        <Link href={`/faculty/classes/${exam.classId}`} className="text-slate-400 hover:text-slate-600 transition-colors">
          {exam.class.name}
        </Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-600 font-medium">{exam.title}</span>
      </div>

      {/* Exam header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <h1 className="page-title">{exam.title}</h1>
            <Badge variant={statusVariant[exam.status as Status]}>
              {exam.status === "PUBLISHED" ? "Active" : exam.status === "DRAFT" ? "Draft" : "Closed"}
            </Badge>
          </div>
          <p className="body-text">
            {exam.totalItems} items · pass at {exam.passingPercent}%
          </p>
        </div>
        <div className="flex items-center gap-3">
          {!exam.archivedAt && (
            <ExamArchiveButton examId={exam.id} classId={exam.classId} />
          )}
          <ExamHeader
            examId={exam.id}
            status={exam.status as Status}
            questionCount={questionCount}
            totalItems={exam.totalItems}
          />
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          {
            label: "Questions",
            value: questionCount,
            suffix: `/${exam.totalItems}`,
            accent: questionCount < exam.totalItems ? "text-amber-600" : "text-green-600",
          },
          { label: "Enrolled", value: enrollmentCount, suffix: "", accent: "text-slate-900 dark:text-zinc-100" },
          {
            label: "Scored",
            value: submittedCount,
            suffix: `/${enrollmentCount}`,
            accent: submittedCount === enrollmentCount && enrollmentCount > 0 ? "text-green-600" : "text-slate-900 dark:text-zinc-100",
          },
          {
            label: "Avg Score",
            value: avgScore !== null ? `${avgScore.toFixed(1)}%` : "—",
            suffix: "",
            accent: avgScore !== null && avgScore >= exam.passingPercent ? "text-green-600" : "text-slate-900 dark:text-zinc-100",
          },
        ].map((s) => (
          <div key={s.label} className="rounded-xl bg-white dark:bg-zinc-800 shadow-card border border-transparent dark:border-zinc-700 p-5">
            <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">{s.label}</p>
            <p className={`text-2xl font-bold tabular-nums ${s.accent}`}>
              {s.value}
              {s.suffix && <span className="text-base font-normal text-slate-400">{s.suffix}</span>}
            </p>
          </div>
        ))}
      </div>

      {/* Action cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Questions */}
        <Link
          href={`/faculty/exams/${exam.id}/questions`}
          className="group rounded-xl bg-white dark:bg-zinc-800 border border-transparent dark:border-zinc-700 shadow-card p-6 hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200"
        >
          <div className="flex items-start justify-between mb-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 group-hover:bg-brand-100 transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </div>
            {exam.status === "DRAFT" ? (
              <Badge variant={questionCount === exam.totalItems ? "success" : "warning"}>
                {questionCount === exam.totalItems ? "Complete" : `${exam.totalItems - questionCount} missing`}
              </Badge>
            ) : (
              <Badge variant="default">
                🔒 Read-only
              </Badge>
            )}
          </div>
          <p className="font-semibold text-slate-900 dark:text-zinc-100 group-hover:text-brand-700 transition-colors">Edit Questions</p>
          <p className="text-sm text-slate-400 mt-1">
            {exam.status === "DRAFT"
              ? `${questionCount}/${exam.totalItems} entered`
              : `${questionCount} questions`}
          </p>
        </Link>

        {/* Roster */}
        <Link
          href={`/faculty/exams/${exam.id}/roster`}
          className="group rounded-xl bg-white dark:bg-zinc-800 border border-transparent dark:border-zinc-700 shadow-card p-6 hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200"
        >
          <div className="flex items-start justify-between mb-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600 group-hover:bg-sky-100 transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
              </svg>
            </div>
            <Badge
              variant={
                submittedCount === enrollmentCount && enrollmentCount > 0
                  ? "success"
                  : submittedCount > 0
                  ? "info"
                  : "default"
              }
            >
              {submittedCount === enrollmentCount && enrollmentCount > 0
                ? "All scored"
                : submittedCount > 0
                ? `${submittedCount}/${enrollmentCount}`
                : "Not started"}
            </Badge>
          </div>
          <p className="font-semibold text-slate-900 dark:text-zinc-100 group-hover:text-sky-700 transition-colors">Encode Answers</p>
          <p className="text-sm text-slate-400 mt-1">{enrollmentCount} student{enrollmentCount !== 1 ? "s" : ""}</p>
        </Link>

        {/* Results */}
        <Link
          href={`/faculty/exams/${exam.id}/results`}
          className="group rounded-xl bg-white dark:bg-zinc-800 border border-transparent dark:border-zinc-700 shadow-card p-6 hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200"
        >
          <div className="flex items-start justify-between mb-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-50 text-green-600 group-hover:bg-green-100 transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
            </div>
            {avgScore !== null && (
              <Badge variant={avgScore >= exam.passingPercent ? "success" : "danger"}>
                avg {avgScore.toFixed(1)}%
              </Badge>
            )}
          </div>
          <p className="font-semibold text-slate-900 dark:text-zinc-100 group-hover:text-green-700 transition-colors">View Results</p>
          <p className="text-sm text-slate-400 mt-1">
            {submittedCount > 0 ? `${passCount}/${submittedCount} passed` : "No results yet"}
          </p>
        </Link>
      </div>

      {/* Workflow stepper */}
      {(() => {
        const questionsComplete = questionCount >= exam.totalItems && exam.totalItems > 0;
        const examActivated = exam.status !== "DRAFT";
        const allSubmitted = submittedCount >= enrollmentCount && enrollmentCount > 0;
        const resultsReleased = exam.resultsPublished ?? false;

        const steps = [
          { label: "Questions", done: questionsComplete, sub: `${questionCount}/${exam.totalItems}`, href: `/faculty/exams/${exam.id}/questions` },
          { label: "Activate", done: examActivated, sub: examActivated ? (exam.status === "PUBLISHED" ? "Active" : "Closed") : "Pending" },
          { label: "Answer Entry", done: allSubmitted, sub: `${submittedCount}/${enrollmentCount}`, href: `/faculty/exams/${exam.id}/roster` },
          { label: "Release Results", done: resultsReleased, sub: resultsReleased ? "Released" : "Pending", href: `/faculty/exams/${exam.id}/results` },
        ];
        const currentIdx = steps.findIndex((s) => !s.done);

        return (
          <div className="flex items-center gap-0 overflow-x-auto pb-1">
            {steps.map((step, i) => {
              const isDone = step.done;
              const isCurrent = i === currentIdx;
              return (
                <div key={step.label} className="flex items-center min-w-0">
                  <div className={`flex flex-col items-center px-4 py-2.5 rounded-xl min-w-[90px] border ${
                    isDone
                      ? "bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800"
                      : isCurrent
                      ? "bg-brand-50 dark:bg-brand-950/20 border-brand-200 dark:border-brand-700"
                      : "bg-slate-50 dark:bg-zinc-800 border-slate-200 dark:border-zinc-700"
                  }`}>
                    <div className="flex items-center gap-1.5 mb-0.5">
                      {isDone ? (
                        <svg className="w-3.5 h-3.5 text-emerald-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <polyline points="20 6 9 17 4 12" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      ) : (
                        <span className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${isCurrent ? "border-brand-600" : "border-slate-300 dark:border-zinc-600"}`} />
                      )}
                      {step.href ? (
                        <Link href={step.href} className={`text-xs font-semibold truncate hover:underline ${isDone ? "text-emerald-700 dark:text-emerald-400" : isCurrent ? "text-brand-700 dark:text-brand-400" : "text-slate-400"}`}>
                          {step.label}
                        </Link>
                      ) : (
                        <span className={`text-xs font-semibold truncate ${isDone ? "text-emerald-700 dark:text-emerald-400" : isCurrent ? "text-brand-700 dark:text-brand-400" : "text-slate-400"}`}>
                          {step.label}
                        </span>
                      )}
                    </div>
                    <span className={`text-[10px] tabular-nums ${isDone ? "text-emerald-600" : isCurrent ? "text-brand-600" : "text-slate-400"}`}>{step.sub}</span>
                  </div>
                  {i < steps.length - 1 && (
                    <svg className="w-4 h-4 text-slate-300 dark:text-zinc-600 shrink-0 mx-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <polyline points="9 18 15 12 9 6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* Guidance */}
      {exam.status === "DRAFT" && questionCount < exam.totalItems && (
        <div className="flex items-start gap-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-5 py-4">
          <svg className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <p className="text-sm text-amber-800">
            <strong>Before activating:</strong> complete all {exam.totalItems} questions in the editor above.
          </p>
        </div>
      )}
      {exam.status === "DRAFT" && questionCount === exam.totalItems && questionCount > 0 && (
        <div className="flex items-start gap-3 rounded-xl bg-brand-50 dark:bg-brand-950/20 border border-brand-200 dark:border-brand-800 px-5 py-4">
          <svg className="w-4 h-4 text-brand-600 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <p className="text-sm text-brand-800">
            Questions complete. Use the <strong>Activate</strong> button above to open this exam for answer encoding.
          </p>
        </div>
      )}
    </div>
  );
}
