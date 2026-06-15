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
