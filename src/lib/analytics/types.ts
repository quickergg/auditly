// src/lib/analytics/types.ts

export type AnalyticsScope =
  | { type: "exam";        examId: string }
  | { type: "class";       classId: string }
  | { type: "faculty";     facultyId: string }
  | { type: "institution" };

export type DifficultyLevel = "Easy" | "Medium" | "Hard";
export type CognitiveLevel  =
  | "Remember" | "Understand" | "Apply"
  | "Analyze"  | "Evaluate"   | "Create";

export const MIN_MASTERY_ANSWERS = 3;
export const MIN_QUALITY_ANSWERS = 5;

// ── Raw input types (consumed by builders) ─────────────────────────────────

export type StudentAnswerRaw = {
  isCorrect:      boolean;
  cognitiveLevel: CognitiveLevel | null;
  topic:          string | null;
};

export type StudentRaw = {
  id:            string;
  name:          string;
  studentNumber: string;
  attempts: Array<{
    percent:        number | null;
    passed:         boolean | null;
    passingPercent: number;
  }>;
  answers: StudentAnswerRaw[];
};

export type AnswerRaw = {
  isCorrect:    boolean;
  topic:        string | null;
  aiDifficulty: DifficultyLevel | null;
  aiCognitive:  CognitiveLevel  | null;
};

export type QuestionRaw = {
  number:       number;
  correctCount: number;
  totalAnswers: number;
};

export type ExamRaw = {
  id:        string;
  title:     string;
  questions: QuestionRaw[];
};

// ── Result types (returned by builders) ────────────────────────────────────

export type StudentRiskEntry = {
  studentId:     string;
  studentName:   string;
  studentNumber: string;
  riskLevel:     "high_risk" | "at_risk" | "declining" | "no_activity";
  reasons:       string[];
  stats: {
    totalAttempts:       number;
    failCount:           number;
    avgPercent:          number | null;
    avgPassingThreshold: number;
    trend:               "improving" | "declining" | "stable" | "insufficient_data";
  };
};

export type StudentRiskReport = {
  highRisk:   StudentRiskEntry[];
  atRisk:     StudentRiskEntry[];
  declining:  StudentRiskEntry[];
  noActivity: StudentRiskEntry[];
};

export type MasteryEntry = {
  label:       string;
  accuracy:    number;
  answerCount: number;
  smallSample: boolean;
};

export type TopicMasteryResult = {
  topicMastery:      MasteryEntry[] | null;
  difficultyMastery: MasteryEntry[] | null;
  cognitiveMastery:  MasteryEntry[] | null;
  coverage: {
    taggedAnswers: number;
    totalAnswers:  number;
  };
};

export type QuestionQualityFlag = "too_easy" | "too_difficult" | "healthy" | "unchecked";

export type QuestionQuality = {
  number:          number;
  difficultyIndex: number;
  flag:            QuestionQualityFlag;
  explanation:     string;
};

export type ExamQualityResult = {
  examId:         string;
  examTitle:      string;
  totalQuestions: number;
  flaggedCount:   number;
  healthyCount:   number;
  uncheckedCount: number;
  questions:      QuestionQuality[];
};

// ── Institution Trends raw input types ───────────────────────────────────────

export type TrendAttemptRaw = {
  passed:  boolean | null;
  percent: number  | null;
};

export type TrendExamRaw = {
  academicYearId:    string;
  resultsPublished:  boolean;
  submittedAttempts: TrendAttemptRaw[];
};

export type AcademicYearRaw = {
  id:       string;
  label:    string;
  startsOn: Date;
};

// ── Institution Trends result types ──────────────────────────────────────────

export type TrendDataPoint = {
  yearLabel:       string;
  startsOn:        Date;
  examVolume:      number;         // count of PUBLISHED + CLOSED exams in this year
  activeExamCount: number;         // exams with ≥ 1 SUBMITTED attempt
  passRate:        number | null;  // null when activeExamCount === 0; 0–100
  avgScore:        number | null;  // null when activeExamCount === 0 or all percents null; 0–100
  publicationRate: number | null;  // null when activeExamCount === 0; denominator is active exams only; 0–100
};

export type InstitutionTrendsResult = {
  dataPoints:    TrendDataPoint[];  // sorted by startsOn ascending
  yearsWithData: number;            // count of points where activeExamCount > 0
};

// ── Tag Trends types ──────────────────────────────────────────────────────────

export type TagTrendAnswerRaw = {
  yearId:       string;
  yearLabel:    string;
  startsOn:     Date;
  isCorrect:    boolean;
  topic:        string | null;
  aiDifficulty: string | null;
  aiCognitive:  string | null;
};

export type TagTrendDimension = "topic" | "difficulty" | "cognitive";

export type TagTrendYear = {
  yearLabel: string;
  startsOn:  Date;
  entries:   MasteryEntry[];  // sorted by accuracy ascending (worst first)
};

export type TagTrendResult = {
  dimension: TagTrendDimension;
  years:     TagTrendYear[];  // sorted by startsOn ascending
};

export type TagTrendsResult = {
  topicTrend:      TagTrendResult | null;  // null when no answers carry topic metadata
  difficultyTrend: TagTrendResult | null;  // null when no answers carry difficulty metadata
  cognitiveTrend:  TagTrendResult | null;  // null when no answers carry cognitive metadata
  yearsWithData:   number;                 // years that had at least one tagged answer
};
