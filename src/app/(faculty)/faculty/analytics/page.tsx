import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { getStudentRisk, getTopicMastery, getExamQuality, getPublicationStats, getFacultyTagTrends } from "@/lib/analytics/getAnalytics";
import { buildInsights } from "@/lib/insights/buildInsights";
import type { AnalyticsBundle } from "@/lib/insights/types";
import { InsightsPanel } from "@/components/InsightsPanel";
import { IntelligenceShell } from "@/components/IntelligenceShell";

export default async function FacultyAnalyticsPage() {
  const user = await getCurrentUser();
  if (!user || !user.facultyId) redirect("/login");

  const facultyId    = user.facultyId;
  const facultyScope = { type: "faculty" as const, facultyId };

  const [riskReport, mastery, qualityResults, publication, allStudents, tagTrends] = await Promise.all([
    getStudentRisk(facultyScope),
    getTopicMastery(facultyScope),
    getExamQuality(facultyScope),
    getPublicationStats(facultyScope),
    prisma.studentProfile.findMany({
      where:   { enrollments: { some: { class: { facultyId } } } },
      select:  { id: true, firstName: true, lastName: true, studentNumber: true },
      orderBy: { lastName: "asc" },
    }),
    getFacultyTagTrends(facultyId),
  ]);

  const bundle: AnalyticsBundle = {
    risk:        riskReport,
    mastery,
    quality:     qualityResults,
    publication,
  };
  const insights = buildInsights({ scope: facultyScope, bundle });

  return (
    <div className="space-y-6">
      <h1 className="page-title">Analytics</h1>

      <InsightsPanel
        insights={insights}
        scope={facultyScope}
        showEmptyState={true}
      />

      <IntelligenceShell
        riskReport={riskReport}
        mastery={mastery}
        qualityResults={qualityResults}
        allStudents={allStudents}
        tagTrends={tagTrends}
      />
    </div>
  );
}
