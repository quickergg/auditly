export type InsightBadge = "Strong" | "Satisfactory" | "At Risk" | "Needs Review";
export type RowState = "NOT_ENCODED" | "ENCODED_PENDING_RELEASE" | "RELEASED";

export function buildInsightBadge(percent: number, passingPercent: number): InsightBadge {
  if (percent >= 85) return "Strong";
  if (percent >= passingPercent) return "Satisfactory";
  if (percent >= passingPercent - 15) return "At Risk";
  return "Needs Review";
}

export function deriveRowState(hasAttempt: boolean, resultsPublished: boolean): RowState {
  if (!hasAttempt) return "NOT_ENCODED";
  if (!resultsPublished) return "ENCODED_PENDING_RELEASE";
  return "RELEASED";
}

// ─── Assessment Engine ────────────────────────────────────────────────────────

export interface DimStat {
  level: string;  // raw value: topic name | "Easy" | "Remember" etc.
  label: string;  // student-friendly display label
  correct: number;
  total: number;
  percent: number;
}

export interface AssessmentStrength {
  label: string;
  percent: number;
  detail: string; // e.g. "26/26 correct"
}

export interface AssessmentResult {
  insight: string;
  strengths: AssessmentStrength[];
  improvements: AssessmentStrength[];
  recommendations: string[];
}

export interface RawAnswerForAssessment {
  isCorrect: boolean;
  question: {
    topic?: string | null;
    aiDifficulty?: string | null;
    aiCognitiveLevel?: string | null;
  } | null;
}

// Coverage threshold: dimension is only used if ≥ 2 tagged questions exist
const MIN_TAGGED = 2;
const STRENGTH_THRESHOLD = 75;
const WEAKNESS_THRESHOLD = 60;

const DIFFICULTY_LABEL: Record<string, string> = {
  Easy: "Easy questions",
  Medium: "Medium questions",
  Hard: "Hard questions",
};

const COGNITIVE_LABEL: Record<string, string> = {
  Remember: "Recall",
  Understand: "Understanding",
  Apply: "Application",
  Analyze: "Analysis",
  Evaluate: "Evaluation",
  Create: "Creation",
};

const DIFFICULTY_ORDER = ["Easy", "Medium", "Hard"];
const COGNITIVE_ORDER = ["Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create"];

function aggregateDimStats(
  answers: RawAnswerForAssessment[],
  getLevel: (q: RawAnswerForAssessment["question"]) => string | null | undefined,
  getLabel: (level: string) => string,
  order?: string[]
): DimStat[] {
  const map = new Map<string, { correct: number; total: number }>();
  for (const a of answers) {
    const level = getLevel(a.question)?.trim() || null;
    if (!level) continue;
    const cur = map.get(level) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (a.isCorrect) cur.correct += 1;
    map.set(level, cur);
  }
  const entries: DimStat[] = Array.from(map.entries()).map(([level, { correct, total }]) => ({
    level,
    label: getLabel(level),
    correct,
    total,
    percent: total > 0 ? Math.round((correct / total) * 100) : 0,
  }));
  if (order) {
    entries.sort((a, b) => {
      const ai = order.indexOf(a.level);
      const bi = order.indexOf(b.level);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    });
  }
  return entries;
}

export function buildTopicStats(answers: RawAnswerForAssessment[]): DimStat[] {
  const stats = aggregateDimStats(answers, (q) => q?.topic, (l) => l);
  return stats.sort((a, b) => b.percent - a.percent);
}

export function buildDiffStats(answers: RawAnswerForAssessment[]): DimStat[] {
  const stats = aggregateDimStats(
    answers,
    (q) => q?.aiDifficulty,
    (l) => DIFFICULTY_LABEL[l] ?? l,
    DIFFICULTY_ORDER
  );
  const totalTagged = stats.reduce((s, d) => s + d.total, 0);
  return totalTagged >= MIN_TAGGED ? stats : [];
}

export function buildCogStats(answers: RawAnswerForAssessment[]): DimStat[] {
  const stats = aggregateDimStats(
    answers,
    (q) => q?.aiCognitiveLevel,
    (l) => COGNITIVE_LABEL[l] ?? l,
    COGNITIVE_ORDER
  );
  const totalTagged = stats.reduce((s, d) => s + d.total, 0);
  return totalTagged >= MIN_TAGGED ? stats : [];
}

export function buildAssessment(
  topicStats: DimStat[],
  diffStats: DimStat[],
  cogStats: DimStat[],
  percent: number | null,
  passed: boolean | null,
  score?: number,
  total?: number
): AssessmentResult {
  const pct = percent ?? 0;

  const topicStrengths = topicStats.filter((t) => t.percent >= STRENGTH_THRESHOLD);
  const topicWeaknesses = topicStats.filter((t) => t.percent < WEAKNESS_THRESHOLD);
  const diffWeaknesses = diffStats.filter((d) => d.percent < WEAKNESS_THRESHOLD);
  const diffStrengths = diffStats.filter((d) => d.percent >= STRENGTH_THRESHOLD);
  const cogWeaknesses = cogStats.filter((c) => c.percent < WEAKNESS_THRESHOLD);
  const cogStrengths = cogStats.filter((c) => c.percent >= STRENGTH_THRESHOLD);

  // ── Insight paragraph (cross-dimensional priority) ─────────────────────────
  const hasAnyData = topicStats.length > 0 || diffStats.length > 0 || cogStats.length > 0;
  const allWeaknessCount = topicWeaknesses.length + diffWeaknesses.length + cogWeaknesses.length;

  const topStrong = topicStrengths.slice(0, 2).map((t) => t.level);
  const topWeak   = topicWeaknesses.slice(0, 2).map((t) => t.level);
  const easyStat  = diffStats.find((d) => d.level === "Easy");
  const hardStat  = diffStats.find((d) => d.level === "Hard");
  const medStat   = diffStats.find((d) => d.level === "Medium");
  const cogStrongLabels = cogStrengths.slice(0, 2).map((c) => c.label.toLowerCase());
  const cogWeakLabels   = cogWeaknesses.slice(0, 2).map((c) => c.label.toLowerCase());
  const hasEasyStrong = !!easyStat && easyStat.percent >= STRENGTH_THRESHOLD;
  const hasHardStrong = !!hardStat && hardStat.percent >= STRENGTH_THRESHOLD;
  const hasHardWeak   = !!hardStat && hardStat.percent < WEAKNESS_THRESHOLD;
  const hasMedWeak    = !!medStat  && medStat.percent  < WEAKNESS_THRESHOLD && !hasHardWeak;

  let insight: string;

  if (!hasAnyData) {
    if (score !== undefined && total !== undefined) {
      insight = `You answered ${score} out of ${total} questions correctly. Continue reviewing the course materials to ${passed ? "maintain" : "improve"} your performance.`;
    } else if (passed) {
      insight = "Congratulations — you passed this exam. Keep up the excellent work!";
    } else if (pct >= 65) {
      insight = "You are close to the passing threshold. Review the exam topics and try again.";
    } else {
      insight = "Review the exam topics carefully. Focused preparation will improve your next result.";
    }
  } else if (allWeaknessCount === 0) {
    // All dimensions performing well
    const coverParts: string[] = [];
    if (topicStats.length > 0) coverParts.push("topics");
    if (diffStats.length > 0) coverParts.push("difficulty levels");

    if (coverParts.length > 0 && cogStrongLabels.length > 0) {
      insight = `You consistently performed well across ${coverParts.join(" and ")}, showing balanced ${cogStrongLabels.join(" and ")} skills.`;
    } else if (coverParts.length > 0) {
      insight = `You consistently performed well across ${coverParts.join(" and ")}.`;
    } else if (cogStrongLabels.length > 0) {
      insight = `You demonstrated strong ${cogStrongLabels.join(" and ")} skills throughout the exam.`;
    } else {
      insight = "You demonstrated strong performance across all assessed areas.";
    }
  } else {
    // Has weaknesses — build a compound cross-dimensional insight sentence

    // Strength clause
    let strengthClause = "";
    if (topStrong.length > 0 && cogStrongLabels.length > 0) {
      strengthClause = `You performed well in ${topStrong.join(" and ")} and demonstrated strong ${cogStrongLabels.join(" and ")}`;
    } else if (topStrong.length > 0) {
      strengthClause = `You performed well in ${topStrong.join(" and ")}`;
    } else if (hasHardStrong) {
      strengthClause = "You perform well even on advanced problems";
    } else if (hasEasyStrong && cogStrongLabels.length > 0) {
      strengthClause = `You demonstrate strong foundational knowledge and ${cogStrongLabels.join(" and ")}`;
    } else if (hasEasyStrong) {
      strengthClause = "You show strong performance on foundational questions";
    } else if (cogStrongLabels.length > 0) {
      strengthClause = `You show strong ${cogStrongLabels.join(" and ")} skills`;
    }

    // Weakness bits
    const weaknessBits: string[] = [];
    if (topWeak.length > 0) weaknessBits.push(`reviewing ${topWeak.join(" and ")}`);
    if (hasHardWeak) {
      weaknessBits.push(hasEasyStrong ? "practicing harder questions" : "challenging yourself with more difficult problems");
    } else if (hasMedWeak) {
      weaknessBits.push("working on intermediate questions");
    }
    if (cogWeakLabels.length > 0) weaknessBits.push(`${cogWeakLabels.join(" and ")} exercises`);

    // Compose
    if (strengthClause && weaknessBits.length > 0) {
      insight = `${strengthClause}. However, you may benefit from ${weaknessBits.join(" and ")}.`;
    } else if (strengthClause) {
      insight = `${strengthClause}.`;
    } else if (weaknessBits.length > 0) {
      insight = `You may benefit from ${weaknessBits.join(" and ")}.`;
    } else {
      insight = passed
        ? "Good work on this exam. Continue reinforcing your strong areas."
        : "Review your weaker topics to improve your next result.";
    }
  }

  // ── Strengths (cross-dimensional, sorted desc) ────────────────────────────
  const strengths: AssessmentStrength[] = [
    ...topicStrengths.map((t) => ({ label: t.level,  percent: t.percent, detail: `${t.correct}/${t.total} correct` })),
    ...diffStrengths.map((d)  => ({ label: d.label,  percent: d.percent, detail: `${d.correct}/${d.total} correct` })),
    ...cogStrengths.map((c)   => ({ label: c.label,  percent: c.percent, detail: `${c.correct}/${c.total} correct` })),
  ].sort((a, b) => b.percent - a.percent);

  // ── Improvements (cross-dimensional, sorted asc) ──────────────────────────
  const improvements: AssessmentStrength[] = [
    ...topicWeaknesses.map((t) => ({ label: t.level, percent: t.percent, detail: `${t.correct}/${t.total} correct` })),
    ...diffWeaknesses.map((d)  => ({ label: d.label, percent: d.percent, detail: `${d.correct}/${d.total} correct` })),
    ...cogWeaknesses.map((c)   => ({ label: c.label, percent: c.percent, detail: `${c.correct}/${c.total} correct` })),
  ].sort((a, b) => a.percent - b.percent);

  // ── Recommendations ───────────────────────────────────────────────────────
  const recommendations: string[] = [];

  topicWeaknesses.slice(0, 2).forEach((t) => {
    recommendations.push(`Review course materials related to ${t.level}.`);
  });

  if (diffWeaknesses.some((d) => d.level === "Hard")) {
    recommendations.push("Practice more advanced-level questions to strengthen mastery.");
  } else if (diffWeaknesses.some((d) => d.level === "Medium")) {
    recommendations.push("Work on more intermediate-level practice questions.");
  }

  cogWeaknesses.slice(0, 2).forEach((c) => {
    recommendations.push(`Work on exercises that require ${c.label.toLowerCase()}.`);
  });

  if (recommendations.length === 0 && !passed) {
    recommendations.push("Continue reviewing all exam topics to improve your overall score.");
  }

  return { insight, strengths, improvements, recommendations };
}
