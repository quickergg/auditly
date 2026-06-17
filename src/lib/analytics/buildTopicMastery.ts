// src/lib/analytics/buildTopicMastery.ts
import type { AnswerRaw, MasteryEntry, TopicMasteryResult } from "./types";
import { MIN_MASTERY_ANSWERS } from "./types";

export function buildTopicMastery(answers: AnswerRaw[]): TopicMasteryResult {
  const taggedAnswers = answers.filter(
    (a) => a.topic !== null || a.aiDifficulty !== null || a.aiCognitive !== null,
  ).length;

  return {
    topicMastery:      computeDimension(answers, (a) => a.topic),
    difficultyMastery: computeDimension(answers, (a) => a.aiDifficulty),
    cognitiveMastery:  computeDimension(answers, (a) => a.aiCognitive),
    coverage: { taggedAnswers, totalAnswers: answers.length },
  };
}

function computeDimension<K extends string>(
  answers: AnswerRaw[],
  getKey: (a: AnswerRaw) => K | null,
): MasteryEntry[] | null {
  const map = new Map<K, { correct: number; total: number }>();

  for (const a of answers) {
    const key = getKey(a);
    if (key === null) continue;
    const cur = map.get(key) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (a.isCorrect) cur.correct += 1;
    map.set(key, cur);
  }

  if (map.size === 0) return null;

  return [...map.entries()]
    .map(([label, { correct, total }]) => ({
      label,
      accuracy:    total > 0 ? correct / total : 0,
      answerCount: total,
      smallSample: total < MIN_MASTERY_ANSWERS,
    }))
    .sort((a, b) => a.accuracy - b.accuracy);
}
