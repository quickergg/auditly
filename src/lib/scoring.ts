export type Choice = "A" | "B" | "C" | "D" | "E";
export type Answer = { questionId: string; chosen: Choice | null };
export type ScoreResult = {
  rawScore: number;
  percent: number;
  passed: boolean;
  marked: Array<Answer & { isCorrect: boolean }>;
};

export function score(
  answers: Answer[],
  key: ReadonlyMap<string, Choice>,
  passingPercent: number
): ScoreResult {
  const total = key.size;
  const byQ = new Map(answers.map((a) => [a.questionId, a]));
  const marked: ScoreResult["marked"] = [];
  let correct = 0;
  for (const [qid, right] of key.entries()) {
    const a = byQ.get(qid);
    const chosen = a?.chosen ?? null;
    const isCorrect = chosen != null && chosen === right;
    if (isCorrect) correct++;
    marked.push({ questionId: qid, chosen, isCorrect });
  }
  const percent = total === 0 ? 0 : (correct / total) * 100;
  return { rawScore: correct, percent, passed: percent >= passingPercent, marked };
}
