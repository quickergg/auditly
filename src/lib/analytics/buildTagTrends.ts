// src/lib/analytics/buildTagTrends.ts
import type {
  TagTrendAnswerRaw,
  TagTrendResult,
  TagTrendsResult,
  MasteryEntry,
} from "./types";
import { MIN_MASTERY_ANSWERS } from "./types";

type AccMap = Map<string, { correct: number; total: number }>;

type YearAccumulator = {
  yearLabel:  string;
  startsOn:   Date;
  topic:      AccMap;
  difficulty: AccMap;
  cognitive:  AccMap;
};

export function buildTagTrends(rows: TagTrendAnswerRaw[]): TagTrendsResult {
  const byYear = new Map<string, YearAccumulator>();

  for (const row of rows) {
    if (!byYear.has(row.yearId)) {
      byYear.set(row.yearId, {
        yearLabel:  row.yearLabel,
        startsOn:   row.startsOn,
        topic:      new Map(),
        difficulty: new Map(),
        cognitive:  new Map(),
      });
    }
    const year = byYear.get(row.yearId)!;

    if (row.topic        !== null) addToMap(year.topic,      row.topic,        row.isCorrect);
    if (row.aiDifficulty !== null) addToMap(year.difficulty, row.aiDifficulty, row.isCorrect);
    if (row.aiCognitive  !== null) addToMap(year.cognitive,  row.aiCognitive,  row.isCorrect);
  }

  const sortedYears = [...byYear.values()].sort(
    (a, b) => a.startsOn.getTime() - b.startsOn.getTime(),
  );

  const yearsWithData = sortedYears.filter(
    (y) => y.topic.size > 0 || y.difficulty.size > 0 || y.cognitive.size > 0,
  ).length;

  return {
    topicTrend:      buildDimension("topic",      sortedYears, (y) => y.topic),
    difficultyTrend: buildDimension("difficulty", sortedYears, (y) => y.difficulty),
    cognitiveTrend:  buildDimension("cognitive",  sortedYears, (y) => y.cognitive),
    yearsWithData,
  };
}

function addToMap(map: AccMap, key: string, isCorrect: boolean): void {
  const cur = map.get(key) ?? { correct: 0, total: 0 };
  cur.total  += 1;
  if (isCorrect) cur.correct += 1;
  map.set(key, cur);
}

function buildDimension(
  dimension: TagTrendResult["dimension"],
  sortedYears: YearAccumulator[],
  getMap: (y: YearAccumulator) => AccMap,
): TagTrendResult | null {
  const hasAnyData = sortedYears.some((y) => getMap(y).size > 0);
  if (!hasAnyData) return null;

  const years = sortedYears
    .map((y) => {
      const map = getMap(y);
      if (map.size === 0) return null;
      const entries: MasteryEntry[] = [...map.entries()]
        .map(([label, { correct, total }]) => ({
          label,
          accuracy:    total > 0 ? correct / total : 0,
          answerCount: total,
          smallSample: total < MIN_MASTERY_ANSWERS,
        }))
        .sort((a, b) => a.accuracy - b.accuracy); // worst first
      return { yearLabel: y.yearLabel, startsOn: y.startsOn, entries };
    })
    .filter((y): y is NonNullable<typeof y> => y !== null);

  return { dimension, years };
}
