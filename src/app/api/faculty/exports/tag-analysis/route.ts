import { requireRole } from "@/lib/rbac";
import { getFacultyTagTrends } from "@/lib/analytics/getAnalytics";
import { toCsv } from "@/lib/admin/exports/toCsv";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const { facultyId } = auth.user;
  if (!facultyId) {
    return new Response("Faculty profile not found", { status: 403 });
  }

  const tagTrends = await getFacultyTagTrends(facultyId);

  const headers = [
    "Dimension",
    "Label",
    "Academic Year",
    "Accuracy (%)",
    "Answer Count",
    "Small Sample",
  ];

  const rows: string[][] = [];

  const DIMENSION_LABELS: Record<string, string> = {
    topic:      "Topic",
    difficulty: "Difficulty",
    cognitive:  "Cognitive Level",
  };

  const dimensions = [
    tagTrends.topicTrend,
    tagTrends.difficultyTrend,
    tagTrends.cognitiveTrend,
  ] as const;

  for (const trend of dimensions) {
    if (trend === null) continue;
    const dimLabel = DIMENSION_LABELS[trend.dimension] ?? trend.dimension;
    for (const year of trend.years) {
      for (const entry of year.entries) {
        rows.push([
          dimLabel,
          entry.label,
          year.yearLabel,
          Math.round(entry.accuracy * 100).toString(),
          entry.answerCount.toString(),
          entry.smallSample ? "Yes" : "No",
        ]);
      }
    }
  }

  const csv      = toCsv(headers, rows);
  const date     = new Date().toISOString().slice(0, 10);
  const filename = `tag-analysis-${date}.csv`;

  return new Response(csv, {
    headers: {
      "Content-Type":        "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
