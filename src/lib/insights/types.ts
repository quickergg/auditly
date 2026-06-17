// src/lib/insights/types.ts
import type {
  AnalyticsScope,
  StudentRiskReport,
  TopicMasteryResult,
  ExamQualityResult,
  InstitutionTrendsResult,
} from "@/lib/analytics/types";

export type InsightSeverity = "info" | "warning" | "critical";

export type InsightKind =
  | "pass_rate_drop"
  | "topic_weakness"
  | "publication_delay"
  | "risk_cluster"
  | "exam_quality";

export type Insight = {
  id:       string;
  kind:     InsightKind;
  severity: InsightSeverity;
  data:     Record<string, unknown>;
};

// Derived from AnalyticsScope["type"] — prevents silent drift when new scope types are added.
export type RuleScope = AnalyticsScope["type"];

export interface InsightRule {
  id:              string;
  priority:        number;
  supportedScopes: RuleScope[];
  evaluate(ctx: InsightContext): Insight | null;
}

export type PublicationStats = {
  totalActive:     number;
  published:       number;
  unpublished:     number;
  publicationRate: number | null;  // null when totalActive === 0
};

export type AnalyticsBundle = {
  risk:         StudentRiskReport;
  mastery:      TopicMasteryResult;
  quality:      ExamQualityResult[];
  publication?: PublicationStats;
  trends?:      InstitutionTrendsResult;
};

export type InsightContext = {
  scope:  AnalyticsScope;
  bundle: AnalyticsBundle;
};
