// src/lib/insights/constants.ts

// Trigger when year-over-year pass rate drop (in percentage points) exceeds this threshold.
export const PASS_RATE_DROP_WARNING  = 10;
export const PASS_RATE_DROP_CRITICAL = 20;

// Trigger when topic accuracy (%) falls BELOW this threshold (lower = worse).
export const LOW_TOPIC_ACCURACY_WARNING  = 50;
export const LOW_TOPIC_ACCURACY_CRITICAL = 40;

// Trigger when publication rate (%) falls BELOW this threshold (lower = worse).
export const LOW_PUBLICATION_RATE_WARNING  = 80;
export const LOW_PUBLICATION_RATE_CRITICAL = 60;

export const RISK_CLUSTER_SIZE = 5;

// Fraction in [0, 1], not a percentage — matches ExamQualityResult question difficultyIndex.
export const EXAM_DIFFICULTY_THRESHOLD = 0.20;
export const EXAM_EASY_THRESHOLD       = 0.90;
