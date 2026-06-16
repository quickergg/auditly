import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody } from "@/components/ui/Card";

const EXPORTS = [
  {
    type: "students",
    title: "Students",
    description:
      "All student accounts with exam statistics — exams taken, average score, pass and fail counts.",
  },
  {
    type: "faculty",
    title: "Faculty",
    description:
      "All faculty accounts with class counts, exams created, and distinct students handled.",
  },
  {
    type: "exams",
    title: "Exams",
    description:
      "All exams across all classes with attempt counts, average scores, and publish status.",
  },
  {
    type: "attempts",
    title: "Attempts",
    description:
      "All final submitted attempt records with scores, pass/fail status, and encoding details.",
  },
] as const;

export default async function AdminReportsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="page-title">Admin Reports</h1>
        <p className="body-text mt-1">
          Download full-dataset CSVs for institutional records. All exports
          reflect current database state.
        </p>
      </div>

      <div className="space-y-3">
        {EXPORTS.map((exp) => (
          <Card key={exp.type}>
            <CardBody className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-semibold text-slate-800 dark:text-zinc-100">
                  {exp.title}
                </p>
                <p className="caption-text mt-0.5">{exp.description}</p>
              </div>
              <a
                href={`/api/admin/exports/${exp.type}`}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white text-sm font-medium px-4 py-2 transition-colors"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                  />
                </svg>
                Download CSV
              </a>
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  );
}
