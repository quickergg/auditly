// src/app/(admin)/admin/intelligence/page.tsx
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { getStudentRisk, getTopicMastery, getExamQuality, getInstitutionTrends, getPublicationStats } from "@/lib/analytics/getAnalytics";
import { buildInsights } from "@/lib/insights/buildInsights";
import { buildPredictions } from "@/lib/predictions/buildPredictions";
import type { AnalyticsBundle } from "@/lib/insights/types";
import { InsightsPanel } from "@/components/InsightsPanel";
import { PredictionsPanel } from "@/components/PredictionsPanel";
import { IntelligenceShell } from "@/components/IntelligenceShell";

export default async function IntelligencePage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const [riskReport, mastery, qualityResults, trends, publication, allStudents] = await Promise.all([
    getStudentRisk({ type: "institution" }),
    getTopicMastery({ type: "institution" }),
    getExamQuality({ type: "institution" }),
    getInstitutionTrends(),
    getPublicationStats({ type: "institution" }),
    prisma.studentProfile.findMany({
      select: { id: true, firstName: true, lastName: true, studentNumber: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
  ]);

  const bundle: AnalyticsBundle = {
    risk:        riskReport,
    mastery,
    quality:     qualityResults,
    trends,
    publication,
  };
  const insights = buildInsights({ scope: { type: "institution" }, bundle });
  const predictions = buildPredictions(trends);

  return (
    <div className="space-y-6">
      <h1 className="page-title">Intelligence</h1>
      <InsightsPanel insights={insights} scope={{ type: "institution" }} showEmptyState={true} />
      <PredictionsPanel predictions={predictions} />
      <IntelligenceShell
        riskReport={riskReport}
        mastery={mastery}
        qualityResults={qualityResults}
        allStudents={allStudents}
      />
    </div>
  );
}
