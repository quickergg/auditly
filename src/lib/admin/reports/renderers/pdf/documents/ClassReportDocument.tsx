import React from "react";
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { ClassReportData } from "@/lib/admin/reports/types";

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

export function ClassReportDocument({ data }: { data: ClassReportData }) {
  const { raw, analytics, meta } = data;
  const { classStats } = analytics;
  const dateStr = meta.generatedAt.toISOString().slice(0, 10);

  return (
    <Document title={`${raw.class.code} Class Report`} author="Auditly">
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.section}>
          <Text style={styles.title}>{raw.class.name}</Text>
          <Text style={styles.subtitle}>{raw.class.code}  ·  AY {raw.class.academicYear}</Text>
          <Text style={styles.subtitle}>Faculty: {raw.class.faculty.firstName} {raw.class.faculty.lastName}</Text>
        </View>

        {/* KPIs */}
        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>STUDENTS</Text>
            <Text style={styles.kpiValue}>{classStats.totalStudents}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>EXAMS</Text>
            <Text style={styles.kpiValue}>{classStats.totalExams}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>OVERALL PASS RATE</Text>
            <Text style={styles.kpiValue}>{fmt(classStats.overallPassRate)}</Text>
          </View>
          <View style={[styles.kpi, { marginRight: 0 }]}>
            <Text style={styles.kpiLabel}>AVG SCORE</Text>
            <Text style={styles.kpiValue}>{fmt(classStats.overallAvgPercent)}</Text>
          </View>
        </View>

        {/* Exam Summary */}
        <View style={styles.section}>
          <Text style={styles.sectionHead}>Exam Summary</Text>
          <View style={styles.headRow}>
            <Text style={styles.cell2}>Exam</Text>
            <Text style={styles.cell}>Pass Rate</Text>
            <Text style={styles.cell}>Avg Score</Text>
          </View>
          {raw.exams.map((exam, i) => {
            const ea = analytics.perExam.find((e) => e.id === exam.id);
            return (
              <View key={i} style={styles.row}>
                <Text style={styles.cell2}>{exam.title}</Text>
                <Text style={styles.cell}>{ea ? fmt(ea.passRate) : "—"}</Text>
                <Text style={styles.cell}>{ea ? fmt(ea.avgPercent) : "—"}</Text>
              </View>
            );
          })}
        </View>

        {/* Student Roster */}
        <View style={styles.section}>
          <Text style={styles.sectionHead}>Student Performance</Text>
          <View style={styles.headRow}>
            <Text style={styles.cell}>Student No.</Text>
            <Text style={styles.cell2}>Name</Text>
            <Text style={styles.cell}>Avg Score</Text>
            <Text style={styles.cell}>Passed</Text>
          </View>
          {raw.students.map((student, i) => {
            const sa = analytics.perStudent.find((s) => s.studentNumber === student.studentNumber);
            return (
              <View key={i} style={styles.row}>
                <Text style={styles.cell}>{student.studentNumber}</Text>
                <Text style={styles.cell2}>{student.lastName}, {student.firstName}</Text>
                <Text style={styles.cell}>{sa ? fmt(sa.avgPercent) : "—"}</Text>
                <Text style={styles.cell}>{sa?.passCount ?? 0} / {raw.exams.length}</Text>
              </View>
            );
          })}
        </View>

        <View style={styles.footer} fixed>
          <Text>Auditly — Confidential</Text>
          <Text>Generated {dateStr} by {meta.generatedBy}</Text>
        </View>
      </Page>
    </Document>
  );
}
