import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

function relativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function topicVariant(pct: number): "danger" | "warning" | "success" {
  if (pct < 60) return "danger";
  if (pct < 75) return "warning";
  return "success";
}

export default async function FacultyDashboard() {
  const user = await getCurrentUser();
  if (!user || !user.facultyId) redirect("/login");

  const facultyId = user.facultyId;

  const [
    classCount,
    examCount,
    pendingCount,
    submittedAttempts,
    needsAttentionExams,
    rawAnswers,
    recentSubmissions,
  ] = await Promise.all([
    prisma.class.count({ where: { facultyId } }),
    prisma.exam.count({ where: { class: { facultyId } } }),
    prisma.examAttempt.count({
      where: { status: "IN_PROGRESS", exam: { class: { facultyId } } },
    }),
    // Avg score + pass rate source data
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED", exam: { class: { facultyId } } },
      select: { percent: true, passed: true },
    }),
    // Needs attention: drafts OR exams with 0 questions (across all statuses)
    prisma.exam.findMany({
      where: {
        class: { facultyId },
        OR: [{ status: "DRAFT" }, { questions: { none: {} } }],
      },
      select: {
        id: true,
        title: true,
        status: true,
        class: { select: { code: true } },
        _count: { select: { questions: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    // Topic weakness: AttemptAnswers for submitted attempts, scoped to this faculty.
    // NOTE: question.correctChoice is NOT selected — only isCorrect is used.
    prisma.attemptAnswer.findMany({
      where: {
        attempt: {
          status: "SUBMITTED",
          exam: { class: { facultyId } },
        },
        question: { topic: { not: null } },
      },
      select: {
        isCorrect: true,
        question: { select: { topic: true } },
      },
    }),
    // Recent submissions
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED", exam: { class: { facultyId } }, enteredAt: { not: null } },
      orderBy: { enteredAt: "desc" },
      take: 5,
      select: {
        id: true,
        percent: true,
        passed: true,
        enteredAt: true,
        student: { select: { firstName: true, lastName: true } },
        exam: {
          select: {
            title: true,
            class: { select: { code: true } },
          },
        },
      },
    }),
  ]);

  // Avg score and pass rate
  const submittedAttemptsAll = submittedAttempts;
  const scoredAttempts = submittedAttemptsAll.filter((a) => a.percent != null);
  const avgPercent =
    scoredAttempts.length > 0
      ? scoredAttempts.reduce((s, a) => s + a.percent!, 0) / scoredAttempts.length
      : null;
  const gradedAttempts = submittedAttemptsAll.filter((a) => a.passed !== null);
  const passRate =
    gradedAttempts.length > 0
      ? (gradedAttempts.filter((a) => a.passed === true).length / gradedAttempts.length) * 100
      : null;

  // Cross-exam topic weakness aggregation (rule-based, no AI)
  // Only uses AttemptAnswer.isCorrect — correctChoice is never fetched
  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const ans of rawAnswers) {
    const topic = ans.question.topic;
    if (!topic) continue;
    const entry = topicMap.get(topic) ?? { correct: 0, total: 0 };
    entry.total += 1;
    if (ans.isCorrect) entry.correct += 1;
    topicMap.set(topic, entry);
  }
  const topicWeakness = Array.from(topicMap.entries())
    .map(([topic, { correct, total }]) => ({
      topic,
      percent: total > 0 ? (correct / total) * 100 : 0,
    }))
    .sort((a, b) => a.percent - b.percent)
    .slice(0, 5);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Dashboard</h1>
        <p className="body-text">Overview of your classes and examinations.</p>
      </div>

      {/* Row 1: 5 stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Classes</div>
            <div className="text-2xl font-bold">{classCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Exams</div>
            <div className="text-2xl font-bold">{examCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Pending Scoring</div>
            <div
              className={`text-2xl font-bold ${
                pendingCount > 0 ? "text-amber-600" : ""
              }`}
            >
              {pendingCount}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Avg Score</div>
            <div className="text-2xl font-bold">
              {avgPercent != null ? `${Math.round(avgPercent)}%` : "—"}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Pass Rate</div>
            <div className="text-2xl font-bold">
              {passRate != null ? `${Math.round(passRate)}%` : "—"}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Row 2: Needs Attention + Topic Weakness */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <h2 className="font-medium">Needs Attention</h2>
          </CardHeader>
          <CardBody>
            {needsAttentionExams.length === 0 ? (
              <p className="text-sm text-slate-400">
                All exams are published and have questions.
              </p>
            ) : (
              <div className="space-y-2">
                {needsAttentionExams.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{ex.title}</p>
                      <p className="text-xs text-slate-400">{ex.class.code}</p>
                    </div>
                    <div className="shrink-0 ml-3 flex gap-1">
                      {ex._count.questions === 0 && (
                        <Badge variant="danger">0 questions</Badge>
                      )}
                      {ex.status === "DRAFT" && ex._count.questions > 0 && (
                        <Badge variant="draft">Draft</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-medium">Topic Weakness</h2>
          </CardHeader>
          <CardBody>
            {topicWeakness.length === 0 ? (
              <p className="text-sm text-slate-400">
                No topic data yet. Topics appear after students submit attempts.
              </p>
            ) : (
              <div className="space-y-2">
                {topicWeakness.map(({ topic, percent }) => (
                  <div
                    key={topic}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-slate-700 truncate mr-2">{topic}</span>
                    <Badge variant={topicVariant(percent)}>
                      {Math.round(percent)}%
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Row 3: Recent Submissions (full width) */}
      <Card>
        <CardHeader>
          <h2 className="font-medium">Recent Submissions</h2>
        </CardHeader>
        <CardBody>
          {recentSubmissions.length === 0 ? (
            <p className="text-sm text-slate-400">No submissions yet.</p>
          ) : (
            <div className="space-y-2">
              {recentSubmissions.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">
                      {a.student.lastName}, {a.student.firstName}
                    </p>
                    <p className="text-xs text-slate-400 truncate">
                      {a.exam.class.code} · {a.exam.title}
                    </p>
                  </div>
                  <div className="text-right shrink-0 ml-3 flex items-center gap-2">
                    <span className="text-xs font-medium tabular-nums">
                      {a.percent != null ? `${Math.round(a.percent)}%` : "—"}
                    </span>
                    <Badge variant={a.passed === true ? "success" : a.passed === false ? "danger" : "default"}>
                      {a.passed === true ? "Passed" : a.passed === false ? "Failed" : "—"}
                    </Badge>
                    <span className="text-xs text-slate-400">
                      {a.enteredAt ? relativeTime(a.enteredAt) : "—"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
