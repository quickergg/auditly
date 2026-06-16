import type { ClassRaw, ClassAnalytics } from "@/lib/admin/reports/types";

export function computeClassAnalytics(raw: ClassRaw): ClassAnalytics {
  const totalStudents = raw.students.length;
  const totalExams    = raw.exams.length;
  const totalAttempts = raw.attempts.length;
  const totalPassed   = raw.attempts.filter((a) => a.passed === true).length;

  const allPercents = raw.attempts
    .map((a) => a.percent)
    .filter((p): p is number => p !== null);

  const overallPassRate =
    totalAttempts > 0 ? (totalPassed / totalAttempts) * 100 : null;
  const overallAvgPercent =
    allPercents.length > 0
      ? allPercents.reduce((s, p) => s + p, 0) / allPercents.length
      : null;

  const perExam = raw.exams.map((exam) => {
    const examAttempts = raw.attempts.filter((a) => a.examId === exam.id);
    const passed       = examAttempts.filter((a) => a.passed === true).length;
    const count        = examAttempts.length;
    const percents     = examAttempts
      .map((a) => a.percent)
      .filter((p): p is number => p !== null);
    return {
      id: exam.id,
      passRate:   count > 0 ? (passed / count) * 100 : null,
      avgPercent: percents.length > 0 ? percents.reduce((s, p) => s + p, 0) / percents.length : null,
    };
  });

  const perStudent = raw.students.map((student) => {
    const studentAttempts = raw.attempts.filter(
      (a) => a.studentNumber === student.studentNumber
    );
    const passCount   = studentAttempts.filter((a) => a.passed === true).length;
    const percents    = studentAttempts
      .map((a) => a.percent)
      .filter((p): p is number => p !== null);
    const avgPercent  =
      percents.length > 0 ? percents.reduce((s, p) => s + p, 0) / percents.length : null;
    return { studentNumber: student.studentNumber, avgPercent, passCount };
  });

  return {
    classStats: { totalStudents, totalExams, overallPassRate, overallAvgPercent },
    perExam,
    perStudent,
  };
}
