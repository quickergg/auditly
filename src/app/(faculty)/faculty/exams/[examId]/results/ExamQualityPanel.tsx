// src/app/(faculty)/faculty/exams/[examId]/results/ExamQualityPanel.tsx
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import type { ExamQualityResult } from "@/lib/analytics/types";

const FLAG_VARIANT: Record<string, "danger" | "warning" | "success" | "default"> = {
  too_difficult: "danger",
  too_easy:      "warning",
  healthy:       "success",
  unchecked:     "default",
};

export function ExamQualityPanel({ result }: { result: ExamQualityResult }) {
  if (result.flaggedCount === 0 && result.uncheckedCount === 0) return null;

  const showQuestions = result.questions.filter(
    (q) => q.flag === "too_easy" || q.flag === "too_difficult",
  );

  return (
    <Card>
      <CardHeader>
        <h2 className="card-title">Exam Quality</h2>
        <div className="flex items-center gap-2">
          {result.flaggedCount > 0 && (
            <Badge variant="danger">{result.flaggedCount} flagged</Badge>
          )}
          {result.uncheckedCount > 0 && (
            <Badge variant="default">{result.uncheckedCount} unchecked</Badge>
          )}
        </div>
      </CardHeader>
      <CardBody className="p-0">
        {showQuestions.length === 0 ? (
          <p className="px-5 py-4 text-sm text-slate-500 dark:text-zinc-400">
            No difficulty flags — all questions are within the healthy range or have insufficient data.
          </p>
        ) : (
          <div className="divide-y divide-slate-50 dark:divide-zinc-800">
            {showQuestions.map((q) => (
              <div key={q.number} className="flex items-center gap-3 px-5 py-3 text-sm">
                <span className="text-slate-500 dark:text-zinc-400 w-12 shrink-0 font-mono text-xs">Q{q.number}</span>
                <Badge variant={FLAG_VARIANT[q.flag] ?? "default"}>{q.flag.replace("_", " ")}</Badge>
                <span className="text-slate-600 dark:text-zinc-300 text-xs">{q.explanation}</span>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
