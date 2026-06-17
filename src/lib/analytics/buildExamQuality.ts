// src/lib/analytics/buildExamQuality.ts
import type {
  ExamRaw, ExamQualityResult, QuestionQuality, QuestionQualityFlag,
} from "./types";
import { MIN_QUALITY_ANSWERS } from "./types";

export function buildExamQuality(exams: ExamRaw[]): ExamQualityResult[] {
  return exams.map((exam) => {
    const questions: QuestionQuality[] = exam.questions.map((q) => classifyQuestion(q));

    const flaggedCount   = questions.filter((q) => q.flag === "too_easy" || q.flag === "too_difficult").length;
    const healthyCount   = questions.filter((q) => q.flag === "healthy").length;
    const uncheckedCount = questions.filter((q) => q.flag === "unchecked").length;

    return {
      examId:         exam.id,
      examTitle:      exam.title,
      totalQuestions: exam.questions.length,
      flaggedCount,
      healthyCount,
      uncheckedCount,
      questions,
    };
  });
}

function classifyQuestion(q: ExamRaw["questions"][number]): QuestionQuality {
  const { number, correctCount, totalAnswers } = q;
  const difficultyIndex = totalAnswers > 0 ? correctCount / totalAnswers : 0;

  if (totalAnswers < MIN_QUALITY_ANSWERS) {
    return {
      number,
      difficultyIndex,
      flag:        "unchecked",
      explanation: `Insufficient data (${totalAnswers} answer${totalAnswers === 1 ? "" : "s"})`,
    };
  }

  let flag: QuestionQualityFlag;
  let explanation: string;
  const idxStr = difficultyIndex.toFixed(2);

  if (difficultyIndex <= 0.20) {
    flag        = "too_difficult";
    explanation = `Too Difficult (index ${idxStr})`;
  } else if (difficultyIndex >= 0.90) {
    flag        = "too_easy";
    explanation = `Too Easy (index ${idxStr})`;
  } else {
    flag        = "healthy";
    explanation = `Healthy (index ${idxStr})`;
  }

  return { number, difficultyIndex, flag, explanation };
}
