import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

function csvEscape(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: {
      class: true,
      attempts: {
        where: { status: "SUBMITTED" },
        include: { student: true },
        orderBy: [{ percent: "desc" }],
      },
    },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const rows: string[] = [
    ["Rank", "Student Number", "Last Name", "First Name", "Score", "Total Items", "Percentage", "Passing %", "Result"].join(","),
  ];

  exam.attempts.forEach((a, i) => {
    rows.push(
      [
        i + 1,
        csvEscape(a.student.studentNumber),
        csvEscape(a.student.lastName),
        csvEscape(a.student.firstName),
        a.score ?? "",
        exam.totalItems,
        a.percent !== null ? a.percent.toFixed(2) : "",
        exam.passingPercent,
        a.passed ? "PASSED" : "FAILED",
      ].join(",")
    );
  });

  const csv = rows.join("\r\n");
  const filename = `${exam.title.replace(/[^a-zA-Z0-9-_]/g, "_")}_results.csv`;

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
