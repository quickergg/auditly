import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { AssessmentListClient } from "./AssessmentListClient";

interface TopicStat {
  topic: string;
  correct: number;
  total: number;
  percent: number;
}

function buildTopicStats(
  answers: { isCorrect: boolean; question: { topic: string | null } | null }[]
): TopicStat[] {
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

function buildInsight(
  topicStats: TopicStat[],
  percent: number | null,
  passed: boolean | null
): string {
  const pct = percent ?? 0;
  const strengths = topicStats
    .filter((t) => t.percent >= 75)
    .sort((a, b) => b.percent - a.percent);
  const improvements = topicStats
    .filter((t) => t.percent < 75)
    .sort((a, b) => a.percent - b.percent);
  if (topicStats.length === 0) {
    if (passed) return "Congratulations — you passed this exam. Keep up the excellent work!";
    if (pct >= 65) return "You are close to the passing threshold. Review the exam topics and try again.";
    return "Review the exam topics carefully. Focused preparation will improve your next result.";
  }
  const topStrengths = strengths.slice(0, 2).map((t) => t.topic);
  const topWeaknesses = improvements.slice(0, 2).map((t) => t.topic);
  if (strengths.length > 0 && improvements.length === 0)
    return `You performed strongly across all topics${topStrengths.length > 0 ? `, especially in ${topStrengths.join(" and ")}` : ""}. Excellent work!`;
  if (strengths.length === 0 && improvements.length > 0)
    return `Focus additional review time on ${topWeaknesses.join(" and ")}. Consistent practice in these areas will raise your score.`;
  if (topStrengths.length > 0 && topWeaknesses.length > 0)
    return `You performed strongly in ${topStrengths.join(" and ")}. Focus additional review time on ${topWeaknesses.join(" and ")}.`;
  return passed
    ? "Good work on this exam. Continue reinforcing your strong areas."
    : "Review your weaker topics to improve your next result.";
}

export default async function StudentAssessmentsPage({
  params,
}: {
  params: { examId: string };
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "FACULTY") redirect("/login");

  // Ownership check BEFORE any data query
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    select: {
      id: true,
      title: true,
      passingPercent: true,
      resultsPublished: true,
      class: {
        select: {
          id: true,
          code: true,
          facultyId: true,
          enrollments: {
            select: {
              student: {
                select: { id: true, firstName: true, lastName: true },
              },
            },
          },
        },
      },
    },
  });

  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const rawAttempts = await prisma.examAttempt.findMany({
    where: { examId: params.examId, status: "SUBMITTED" },
    select: {
      id: true,
      studentId: true,
      score: true,
      percent: true,
      passed: true,
      answers: {
        select: {
          isCorrect: true,
          question: { select: { topic: true } },
        },
      },
    },
  });

  const attempts = rawAttempts.map((a) => {
    const topicStats = buildTopicStats(a.answers);
    const insightText = buildInsight(topicStats, a.percent ?? null, a.passed ?? null);
    return {
      id: a.id,
      studentId: a.studentId,
      score: a.score,
      percent: a.percent,
      passed: a.passed,
      insightText,
    };
  });

  const students = exam.class.enrollments.map((e) => ({
    studentId: e.student.id,
    firstName: e.student.firstName,
    lastName: e.student.lastName,
  }));

  return (
    <AssessmentListClient
      students={students}
      attempts={attempts}
      exam={{
        id: exam.id,
        title: exam.title,
        classCode: exam.class.code,
        passingPercent: exam.passingPercent ?? 75,
        resultsPublished: exam.resultsPublished,
      }}
    />
  );
}
