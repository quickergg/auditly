import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { StudentReportData } from "@/lib/admin/reports/types";

const TREND_LABEL: Record<string, string> = {
  improving:        "Improving ↑",
  declining:        "Declining ↓",
  stable:           "Stable →",
  insufficient_data: "Insufficient Data",
};

const styles = StyleSheet.create({
  page:        { padding: 40, fontSize: 9, fontFamily: "Helvetica", color: "#1e293b" },
  title:       { fontSize: 16, fontWeight: "bold", marginBottom: 4 },
  subtitle:    { fontSize: 10, color: "#64748b", marginBottom: 2 },
  section:     { marginBottom: 16 },
  sectionHead: { fontSize: 11, fontWeight: "bold", borderBottomWidth: 1, borderBottomColor: "#e2e8f0", paddingBottom: 3, marginBottom: 6 },
  row:         { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#f1f5f9", paddingVertical: 3 },
  headRow:     { flexDirection: "row", fontWeight: "bold", borderBottomWidth: 1, borderBottomColor: "#cbd5e1", paddingVertical: 3 },
  cell:        { flex: 1, paddingRight: 4 },
  cell2:       { flex: 2, paddingRight: 4 },
  kpiRow:      { flexDirection: "row", marginBottom: 10 },
  kpi:         { flex: 1, backgroundColor: "#f8fafc", borderRadius: 4, padding: 8, marginRight: 6 },
  kpiLabel:    { fontSize: 8, color: "#64748b", marginBottom: 2 },
  kpiValue:    { fontSize: 14, fontWeight: "bold" },
  footer:      { position: "absolute", bottom: 24, left: 40, right: 40, fontSize: 8, color: "#94a3b8", flexDirection: "row", justifyContent: "space-between" },
});

function fmt(n: number | null, dec = 1) { return n !== null ? `${n.toFixed(dec)}%` : "—"; }

export function StudentReportDocument({ data }: { data: StudentReportData }) {
  const { raw, analytics, meta } = data;
  const { student } = raw;
  const { stats, trend } = analytics;
  const dateStr = meta.generatedAt.toISOString().slice(0, 10);

  return (
    <Document title={`${student.lastName}, ${student.firstName} — Performance Report`} author="Auditly">
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.section}>
          <Text style={styles.title}>{student.lastName}, {student.firstName}</Text>
          <Text style={styles.subtitle}>Student No: {student.studentNumber}  ·  Year Level: {student.yearLevel}</Text>
          <Text style={styles.subtitle}>Email: {student.email}</Text>
        </View>

        {/* KPIs */}
        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>EXAMS TAKEN</Text>
            <Text style={styles.kpiValue}>{stats.totalAttempts}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>PASSED</Text>
            <Text style={styles.kpiValue}>{stats.passCount}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>AVG SCORE</Text>
            <Text style={styles.kpiValue}>{fmt(stats.avgPercent)}</Text>
          </View>
          <View style={[styles.kpi, { marginRight: 0 }]}>
            <Text style={styles.kpiLabel}>TREND</Text>
            <Text style={styles.kpiValue}>{TREND_LABEL[trend] ?? trend}</Text>
          </View>
        </View>

        {/* Exam History */}
        <View style={styles.section}>
          <Text style={styles.sectionHead}>Exam History (Chronological)</Text>
          <View style={styles.headRow}>
            <Text style={styles.cell2}>Exam</Text>
            <Text style={styles.cell}>Class</Text>
            <Text style={styles.cell}>Score</Text>
            <Text style={styles.cell}>Status</Text>
          </View>
          {raw.attempts.map((a, i) => (
            <View key={i} style={styles.row}>
              <Text style={styles.cell2}>{a.exam.title}</Text>
              <Text style={styles.cell}>{a.exam.class}</Text>
              <Text style={styles.cell}>{fmt(a.percent)}</Text>
              <Text style={styles.cell}>{a.passed === true ? "PASS" : a.passed === false ? "FAIL" : "—"}</Text>
            </View>
          ))}
        </View>

        <View style={styles.footer} fixed>
          <Text>Auditly — Confidential</Text>
          <Text>Generated {dateStr} by {meta.generatedBy}</Text>
        </View>
      </Page>
    </Document>
  );
}
