"use client";

import Link from "next/link";
import { useState } from "react";
import { clsx } from "clsx";
import { Card, CardBody, CardFooter } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/EmptyState";

type Attempt = {
  id: string;
  enteredAt: Date | null;
  passed: boolean | null;
  percent: number | null;
  score: number | null;
  exam: {
    title: string;
    totalItems: number;
    passingPercent: number;
    resultsPublished: boolean;
    class: {
      code: string;
      faculty: {
        firstName: string;
        lastName: string;
      };
    };
  };
};

interface ExamsClientProps {
  attempts: Attempt[];
  emptyMessage?: string;
}

export function ExamsClient({ attempts, emptyMessage }: ExamsClientProps) {
  const [filter, setFilter] = useState<"All" | "Passed" | "Failed">("All");

  const filtered =
    filter === "All"
      ? attempts
      : attempts.filter((a) =>
          filter === "Passed" ? a.passed === true : a.passed === false
        );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-4">
        <h1 className="page-title">My Exams</h1>
      </div>

      <div className="flex gap-2 mb-4">
        {(["All", "Passed", "Failed"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={clsx(
              "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
              filter === f
                ? "bg-brand-100 text-brand-700 dark:bg-brand-900/30 dark:text-brand-400"
                : "text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700/50"
            )}
          >
            {f}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={
            <svg
              className="w-7 h-7"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2"
              />
            </svg>
          }
          title={
            filter === "All"
              ? "No exam results yet"
              : `No ${filter.toLowerCase()} exams`
          }
          message={
            filter === "All"
              ? (emptyMessage ?? "Your results will appear here after faculty records your scores.")
              : `You have no ${filter.toLowerCase()} exams.`
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((attempt) => {
            const borderClass = attempt.exam.resultsPublished && attempt.passed ? "border-l-4 border-l-emerald-300" : "";
            const cardBody = (
              <CardBody>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-zinc-100 truncate">
                      {attempt.exam.title}
                    </p>
                    <p className="mono-label text-slate-400 mt-0.5">
                      {attempt.exam.class?.code ?? ""}
                      {attempt.enteredAt
                        ? ` · ${new Date(attempt.enteredAt).toLocaleDateString(
                            "en-PH",
                            { year: "numeric", month: "short", day: "numeric" }
                          )}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {attempt.exam.resultsPublished ? (
                      <>
                        <span className={["text-2xl font-bold tabular-nums", (attempt.percent ?? 0) >= 75 ? "text-emerald-600" : "text-red-500"].join(" ")}>
                          {attempt.percent?.toFixed(1)}%
                        </span>
                        <Badge variant={attempt.passed ? "success" : "danger"} dot>
                          {attempt.passed ? "PASSED" : "FAILED"}
                        </Badge>
                      </>
                    ) : (
                      <Badge variant="default">Pending Release</Badge>
                    )}
                  </div>
                </div>
              </CardBody>
            );

            if (attempt.exam.resultsPublished) {
              return (
                <Link key={attempt.id} href={`/student/exams/${attempt.id}`} className="block group focus-visible:outline-none">
                  <Card hoverable className={borderClass}>
                    {cardBody}
                  </Card>
                </Link>
              );
            }
            return (
              <Card key={attempt.id} className={borderClass}>
                {cardBody}
                <CardFooter>
                  <p className="text-sm text-slate-400">Results pending faculty release</p>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
