import { requireRole } from "@/lib/rbac";
import { getStudentRisk } from "@/lib/analytics/getAnalytics";
import { toCsv } from "@/lib/admin/exports/toCsv";

export const dynamic = "force-dynamic";

const RISK_LABEL: Record<string, string> = {
  high_risk:   "High Risk",
  at_risk:     "At Risk",
  declining:   "Declining",
  no_activity: "No Activity",
};

const TREND_LABEL: Record<string, string> = {
  improving:         "Improving",
  stable:            "Stable",
  declining:         "Declining",
  insufficient_data: "Insufficient Data",
};

export async function GET() {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const { facultyId } = auth.user;
  if (!facultyId) {
    return new Response("Faculty profile not found", { status: 403 });
  }

  const riskReport = await getStudentRisk({ type: "faculty", facultyId });

  const headers = [
    "Student Number",
    "Name",
    "Risk Level",
    "Avg Score (%)",
    "Trend",
    "Weak Areas",
  ];

  const allFlagged = [
    ...riskReport.highRisk,
    ...riskReport.atRisk,
    ...riskReport.declining,
    ...riskReport.noActivity,
  ];

  const rows = allFlagged.map((e) => [
    e.studentNumber,
    e.studentName,
    RISK_LABEL[e.riskLevel] ?? e.riskLevel,
    e.stats.avgPercent !== null ? Math.round(e.stats.avgPercent).toString() : "—",
    TREND_LABEL[e.stats.trend] ?? e.stats.trend,
    e.reasons.join("; "),
  ]);

  const csv = toCsv(headers, rows);
  const date = new Date().toISOString().slice(0, 10);
  const filename = `at-risk-students-${date}.csv`;

  return new Response(csv, {
    headers: {
      "Content-Type":        "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
