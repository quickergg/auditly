// src/app/(admin)/admin/intelligence/page.tsx
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { getStudentRisk, getTopicMastery, getExamQuality } from "@/lib/analytics/getAnalytics";
import { IntelligenceShell } from "./IntelligenceShell";

export default async function IntelligencePage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const [riskReport, mastery, qualityResults, allStudents] = await Promise.all([
    getStudentRisk({ type: "institution" }),
    getTopicMastery({ type: "institution" }),
    getExamQuality({ type: "institution" }),
    prisma.studentProfile.findMany({
      select: { id: true, firstName: true, lastName: true, studentNumber: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="page-title">Intelligence</h1>
      <IntelligenceShell
        riskReport={riskReport}
        mastery={mastery}
        qualityResults={qualityResults}
        allStudents={allStudents}
      />
    </div>
  );
}
