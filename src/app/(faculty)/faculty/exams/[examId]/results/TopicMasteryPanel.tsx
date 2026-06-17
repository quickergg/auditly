// src/app/(faculty)/faculty/exams/[examId]/results/TopicMasteryPanel.tsx
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import type { TopicMasteryResult, MasteryEntry } from "@/lib/analytics/types";

export function TopicMasteryPanel({ result }: { result: TopicMasteryResult }) {
  const allNull =
    !result.topicMastery && !result.difficultyMastery && !result.cognitiveMastery;

  return (
    <Card>
      <CardHeader>
        <h2 className="card-title">Topic Mastery</h2>
        <span className="caption-text text-xs text-slate-400">
          {result.coverage.taggedAnswers} / {result.coverage.totalAnswers} answers tagged
        </span>
      </CardHeader>
      <CardBody>
        {allNull ? (
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            No tagged question data available for this view yet.
          </p>
        ) : (
          <div className="space-y-5">
            {result.topicMastery && (
              <MasterySection title="Topics" entries={result.topicMastery} />
            )}
            {result.difficultyMastery && (
              <MasterySection title="Difficulty" entries={result.difficultyMastery} />
            )}
            {result.cognitiveMastery && (
              <MasterySection title="Cognitive Level" entries={result.cognitiveMastery} />
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function MasterySection({ title, entries }: { title: string; entries: MasteryEntry[] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-wider">{title}</h3>
      <div className="space-y-1">
        {entries.map((e) => (
          <div key={e.label} className="flex items-center gap-2 text-sm">
            <span className="flex-1 text-slate-700 dark:text-zinc-200">
              {e.smallSample && <span className="text-slate-400 mr-1">~</span>}
              {e.label}
              {e.smallSample && (
                <span className="ml-1 text-xs text-amber-600 dark:text-amber-400">(small sample)</span>
              )}
            </span>
            <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
              {Math.round(e.accuracy * 100)}%
            </span>
            <span className="text-xs text-slate-400">({e.answerCount})</span>
          </div>
        ))}
      </div>
    </div>
  );
}
