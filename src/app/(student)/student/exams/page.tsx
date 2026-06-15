import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { ExamsClient } from "./ExamsClient";

export default async function ExamHistoryPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const attempts = await prisma.examAttempt.findMany({
    where: { studentId: user.studentId!, status: "SUBMITTED" },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
    },
    orderBy: { enteredAt: "desc" },
  });

  const sanitizedAttempts = attempts.map((a) => ({
    ...a,
    percent: a.exam.resultsPublished ? a.percent : null,
    passed: a.exam.resultsPublished ? a.passed : null,
    score: a.exam.resultsPublished ? a.score : null,
  }));

  return <ExamsClient attempts={sanitizedAttempts} />;
}
