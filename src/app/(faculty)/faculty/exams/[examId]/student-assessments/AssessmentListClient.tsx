"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { buildInsightBadge, deriveRowState } from "@/lib/assessment-list";
import type { InsightBadge, RowState } from "@/lib/assessment-list";

type Student = {
  studentId: string;
  firstName: string;
  lastName: string;
};

type Attempt = {
  id: string;
  studentId: string;
  score: number | null;
  percent: number | null;
  passed: boolean | null;
  insightText: string;
};

type ExamMeta = {
  id: string;
  title: string;
  classCode: string;
  passingPercent: number;
  resultsPublished: boolean;
};

type DerivedRow = {
  studentId: string;
  firstName: string;
  lastName: string;
  attempt: Attempt | null;
  state: RowState;
  insightBadge: InsightBadge | null;
};

type Filter = "all" | "encoded" | "not-encoded";

const BADGE_VARIANT: Record<InsightBadge, "success" | "info" | "warning" | "danger"> = {
  Strong: "success",
  Satisfactory: "info",
  "At Risk": "warning",
  "Needs Review": "danger",
};

const FILTER_LABELS: Record<Filter, string> = {
  all: "All Students",
  encoded: "Encoded only",
  "not-encoded": "Not Encoded only",
};

function buildDerivedRows(
  students: Student[],
  attempts: Attempt[],
  resultsPublished: boolean,
  passingPercent: number
): DerivedRow[] {
  const attemptMap = new Map(attempts.map((a) => [a.studentId, a]));
  return students.map((s) => {
    const attempt = attemptMap.get(s.studentId) ?? null;
    const state = deriveRowState(attempt !== null, resultsPublished);
    const insightBadge =
      attempt !== null && attempt.percent !== null
        ? buildInsightBadge(attempt.percent, passingPercent)
        : null;
    return {
      studentId: s.studentId,
      firstName: s.firstName,
      lastName: s.lastName,
      attempt,
      state,
      insightBadge,
    };
  });
}

export function AssessmentListClient({
  students,
  attempts,
  exam,
}: {
  students: Student[];
  attempts: Attempt[];
  exam: ExamMeta;
}) {
  const [filter, setFilter] = useState<Filter>("all");

  // Derive all rows and groups ONCE — not inside a conditional or after filter state
  const allRows = buildDerivedRows(
    students,
    attempts,
    exam.resultsPublished,
    exam.passingPercent
  );

  const encodedRows: DerivedRow[] = allRows
    .filter((r) => r.state !== "NOT_ENCODED")
    .sort((a, b) => (b.attempt?.percent ?? 0) - (a.attempt?.percent ?? 0));

  const notEncodedRows: DerivedRow[] = allRows
    .filter((r) => r.state === "NOT_ENCODED")
    .sort((a, b) => a.lastName.localeCompare(b.lastName));

  const encodedCount = encodedRows.length;
  const notEncodedCount = notEncodedRows.length;
  const totalCount = allRows.length;

  // Apply filter to each group independently — never regroup
  const showEncoded = filter !== "not-encoded";
  const showNotEncoded = filter !== "encoded";
  const visibleCount =
    (showEncoded ? encodedRows.length : 0) +
    (showNotEncoded ? notEncodedRows.length : 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
          <Link
            href={`/faculty/exams/${exam.id}/results`}
            className="hover:text-slate-700 transition-colors"
          >
            ← Results
          </Link>
          <span>/</span>
          <span className="text-slate-700 font-medium">All Students</span>
        </div>
        <h1 className="page-title">{exam.title}</h1>
        <p className="body-text mt-1">
          {exam.classCode} &middot; {encodedCount} encoded &middot; {notEncodedCount} not
          encoded &middot; {totalCount} total enrolled
        </p>
      </div>

      {/* Filter toggle */}
      <div className="flex gap-2 flex-wrap">
        {(["all", "encoded", "not-encoded"] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={[
              "px-3 py-1.5 text-sm rounded-lg border font-medium transition-colors",
              filter === f
                ? "bg-brand-600 text-white border-brand-600"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50",
            ].join(" ")}
          >
            {FILTER_LABELS[f]}
          </button>
        ))}
      </div>

      {/* Empty state — only when no rows at all */}
      {visibleCount === 0 && (
        <p className="text-sm text-slate-400 py-8 text-center">
          No students match this filter.
        </p>
      )}

      {/* Table — always rendered when there are rows to show */}
      {visibleCount > 0 && (
        <Table density="compact">
          <THead>
            <TR>
              <TH>Name</TH>
              <TH>Status</TH>
              <TH>Score</TH>
              <TH>Insight</TH>
              <TH />
            </TR>
          </THead>
          <TBody>
            {/* Group 1: Encoded Students */}
            {showEncoded &&
              encodedRows.map((row) => (
                <TR key={row.studentId}>
                  {/* td 1 */}
                  <TD className="font-medium">
                    {row.lastName}, {row.firstName}
                  </TD>
                  {/* td 2 */}
                  <TD>
                    {row.state === "RELEASED" ? (
                      <Badge variant="success" dot>
                        Released
                      </Badge>
                    ) : (
                      <Badge variant="warning" dot>
                        Pending Release
                      </Badge>
                    )}
                  </TD>
                  {/* td 3 */}
                  <TD className="tabular-nums">
                    {row.attempt?.percent != null ? (
                      <span
                        className={
                          row.attempt.passed
                            ? "font-semibold text-emerald-600"
                            : "font-semibold text-red-500"
                        }
                      >
                        {row.attempt.percent.toFixed(1)}%
                      </span>
                    ) : (
                      "—"
                    )}
                  </TD>
                  {/* td 4 */}
                  <TD>
                    {row.insightBadge ? (
                      <Badge
                        variant={BADGE_VARIANT[row.insightBadge]}
                        title={row.attempt?.insightText}
                      >
                        {row.insightBadge}
                      </Badge>
                    ) : null}
                  </TD>
                  {/* td 5 */}
                  <TD>
                    {row.attempt ? (
                      <Link
                        href={`/faculty/exams/${exam.id}/preview/${row.attempt.id}`}
                        className="text-sm font-medium text-brand-600 hover:text-brand-800 transition-colors"
                      >
                        View →
                      </Link>
                    ) : null}
                  </TD>
                </TR>
              ))}

            {/* Group divider — rendered when both groups have data and filter is "all" */}
            {filter === "all" && encodedRows.length > 0 && notEncodedRows.length > 0 && (
              <TR>
                <TD
                  colSpan={5}
                  className="!py-1 bg-slate-50 !border-t !border-b border-slate-200"
                >
                  <span className="sr-only">Not encoded students below</span>
                </TD>
              </TR>
            )}

            {/* Group 2: Not Encoded Students */}
            {showNotEncoded &&
              notEncodedRows.map((row) => (
                <TR key={row.studentId}>
                  {/* td 1 */}
                  <TD className="font-medium">
                    {row.lastName}, {row.firstName}
                  </TD>
                  {/* td 2 */}
                  <TD>
                    <Badge variant="default">Not Encoded</Badge>
                  </TD>
                  {/* td 3 — empty, preserves column alignment */}
                  <TD>—</TD>
                  {/* td 4 — empty */}
                  <TD />
                  {/* td 5 — empty */}
                  <TD />
                </TR>
              ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
