import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { ExamReportData } from "@/lib/admin/reports/types";

const styles = StyleSheet.create({
  page:        { padding: 40, fontSize: 9, fontFamily: "Helvetica", color: "#1e293b" },
  title:       { fontSize: 16, fontWeight: "bold", marginBottom: 4 },
  subtitle:    { fontSize: 10, color: "#64748b", marginBottom: 2 },
  section:     { marginBottom: 16 },
  sectionHead: { fontSize: 11, fontWeight: "bold", borderBottomWidth: 1, borderBottomColor: "#e2e8f0", paddingBottom: 3, marginBottom: 6 },
  row:         { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#f1f5f9", paddingVertical: 3 },
  headRow:     { flexDirection: "row", fontWeight: "bold", borderBottomWidth: 1, borderBottomColor: "#cbd5e1", paddingVertical: 3, backgroundColor: "#f8fafc" },
  cell:        { flex: 1, paddingRight: 4 },
  cell2:       { flex: 2, paddingRight: 4 },
  kpiRow:      { flexDirection: "row", marginBottom: 8 },
  kpi:         { flex: 1, backgroundColor: "#f8fafc", borderRadius: 4, padding: 8, marginRight: 6 },
  kpiLabel:    { fontSize: 8, color: "#64748b", marginBottom: 2 },
  kpiValue:    { fontSize: 14, fontWeight: "bold" },
  footer:      { position: "absolute", bottom: 24, left: 40, right: 40, fontSize: 8, color: "#94a3b8", flexDirection: "row", justifyContent: "space-between" },
});

function fmt(n: number | null, decimals = 1): string {
  return n !== null ? n.toFixed(decimals) : "—";
}

export function ExamReportDocument({ data }: { data: ExamReportData }) {
  const { raw, analytics, meta } = data;
  const { exam } = raw;
  const { stats } = analytics;
  const dateStr = meta.generatedAt.toISOString().slice(0, 10);

  return (
    <Document title={exam.title} author="Auditly">
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.section}>
          <Text style={styles.title}>{exam.title}</Text>
          <Text style={styles.subtitle}>{exam.class.code} — {exam.class.name}  ·  AY {exam.class.academicYear}</Text>
          <Text style={styles.subtitle}>Faculty: {exam.faculty.firstName} {exam.faculty.lastName}</Text>
          <Text style={styles.subtitle}>Passing Score: {exam.passingPercent}%  ·  Total Items: {exam.totalItems}</Text>
        </View>

        {/* KPIs */}
        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>ATTEMPTS</Text>
            <Text style={styles.kpiValue}>{stats.attemptCount}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>PASS RATE</Text>
            <Text style={styles.kpiValue}>{fmt(stats.passRate)}%</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>AVG SCORE</Text>
            <Text style={styles.kpiValue}>{fmt(stats.avgPercent)}%</Text>
          </View>
          <View style={[styles.kpi, { marginRight: 0 }]}>
            <Text style={styles.kpiLabel}>PASSED / FAILED</Text>
            <Text style={styles.kpiValue}>{stats.passCount} / {stats.failCount}</Text>
          </View>
        </View>

        {/* Student Results */}
        <View style={styles.section}>
          <Text style={styles.sectionHead}>Student Results</Text>
          <View style={styles.headRow}>
            <Text style={styles.cell}>Student No.</Text>
            <Text style={styles.cell2}>Name</Text>
            <Text style={styles.cell}>Score</Text>
            <Text style={styles.cell}>%</Text>
            <Text style={styles.cell}>Status</Text>
            <Text style={styles.cell}>Insight</Text>
          </View>
          {raw.attempts.map((a, i) => {
            const badge = analytics.perAttempt.find(
              (p) => p.studentNumber === a.student.studentNumber
            )?.insightBadge;
            return (
              <View key={i} style={styles.row}>
                <Text style={styles.cell}>{a.student.studentNumber}</Text>
                <Text style={styles.cell2}>{a.student.lastName}, {a.student.firstName}</Text>
                <Text style={styles.cell}>{a.score ?? "—"}</Text>
                <Text style={styles.cell}>{fmt(a.percent)}%</Text>
                <Text style={styles.cell}>{a.passed === true ? "PASS" : a.passed === false ? "FAIL" : "—"}</Text>
                <Text style={styles.cell}>{badge ?? "—"}</Text>
              </View>
            );
          })}
        </View>

        {/* Item Analysis */}
        {raw.questions.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionHead}>Item Analysis</Text>
            <View style={styles.headRow}>
              <Text style={styles.cell}>Q#</Text>
              <Text style={styles.cell2}>Topic</Text>
              <Text style={styles.cell}>Difficulty</Text>
              <Text style={styles.cell}>Correct</Text>
              <Text style={styles.cell}>Total</Text>
              <Text style={styles.cell}>DI</Text>
            </View>
            {raw.questions.map((q, i) => {
              const qi = analytics.perQuestion.find((p) => p.number === q.number);
              return (
                <View key={i} style={styles.row}>
                  <Text style={styles.cell}>{q.number}</Text>
                  <Text style={styles.cell2}>{q.topic ?? "—"}</Text>
                  <Text style={styles.cell}>{q.aiDifficulty ?? "—"}</Text>
                  <Text style={styles.cell}>{q.correctCount}</Text>
                  <Text style={styles.cell}>{q.totalAnswers}</Text>
                  <Text style={styles.cell}>{qi ? qi.difficultyIndex.toFixed(2) : "—"}</Text>
                </View>
              );
            })}
          </View>
        )}

        {/* Footer */}
        <View style={styles.footer} fixed>
          <Text>Auditly — Confidential</Text>
          <Text>Generated {dateStr} by {meta.generatedBy}</Text>
        </View>
      </Page>
    </Document>
  );
}
