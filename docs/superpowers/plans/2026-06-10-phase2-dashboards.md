# Auditly UI/UX Modernization — Phase 2: Dashboard Showcase

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace all three dashboards (Faculty, Admin, Student) with the approved B+C StatCard pattern, staggered entrance animations, upgraded charts, and the visual scanning anchor system.

**Architecture:** Each dashboard is a Next.js server component that fetches data and passes it to client components for animated display. The StatCard, EmptyState, and upgraded Card/Table components from Phase 1 are the building blocks. No new data fetching is added — dashboards use the same queries as before.

**Prerequisite:** Phase 1 plan must be complete before starting this plan.

**Tech Stack:** Next.js 14 (App Router), TypeScript, Tailwind CSS, StatCard/EmptyState from Phase 1

---

## File Map

| File | Action |
|---|---|
| `src/app/(faculty)/faculty/page.tsx` | Rewrite — upgraded layout, StatCards, animations |
| `src/app/(admin)/admin/page.tsx` | Rewrite — upgraded layout, StatCards, animations |
| `src/app/(student)/student/page.tsx` | Rewrite — upgraded layout, StatCards, TrendChart tokens |
| `src/components/DashboardHeader.tsx` | Create — time-aware greeting header |
| `src/components/AnimatedBar.tsx` | Create — CSS-animated progress bar for charts |
| `src/components/TrendChart.tsx` | Modify — replace indigo with brand/navy tokens |

---

## Task 1: Create shared dashboard primitives

**Files:**
- Create: `src/components/DashboardHeader.tsx`
- Create: `src/components/AnimatedBar.tsx`
- Modify: `src/components/TrendChart.tsx`

- [ ] **Step 1: Create DashboardHeader.tsx**

```tsx
// src/components/DashboardHeader.tsx
import { ReactNode } from "react";

interface DashboardHeaderProps {
  firstName: string;
  subLine: string;
  actions?: ReactNode;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5  && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 21) return "Good evening";
  return "Working late,";
}

export function DashboardHeader({ firstName, subLine, actions }: DashboardHeaderProps) {
  const greeting = getGreeting();
  return (
    <div className="flex items-start justify-between gap-4 flex-wrap animate-fade-up">
      <div>
        <h1 className="text-2xl font-bold text-navy-600 tracking-tight">
          {greeting}, {firstName}
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">{subLine}</p>
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
```

- [ ] **Step 2: Create AnimatedBar.tsx**

```tsx
// src/components/AnimatedBar.tsx
"use client";
import { useEffect, useState } from "react";
import { clsx } from "clsx";

interface AnimatedBarProps {
  /** 0–100 */
  percent: number;
  colorClass?: string;
  height?: string;
  className?: string;
  /** Delay before animation starts (ms) */
  delay?: number;
}

export function AnimatedBar({
  percent,
  colorClass = "bg-brand-600",
  height = "h-2",
  className,
  delay = 0,
}: AnimatedBarProps) {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const t = setTimeout(
      () => setWidth(percent),
      prefersReduced ? 0 : delay
    );
    return () => clearTimeout(t);
  }, [percent, delay]);

  return (
    <div className={clsx("w-full bg-slate-100 rounded-full overflow-hidden", height, className)}>
      <div
        className={clsx("h-full rounded-full transition-[width]", colorClass)}
        style={{
          width: `${width}%`,
          transitionDuration: "600ms",
          transitionTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
        }}
      />
    </div>
  );
}
```

- [ ] **Step 3: Update TrendChart.tsx — replace indigo tokens**

Read `src/components/TrendChart.tsx` and replace:
- Any `#6366F1` or `indigo-500` stroke/fill → `#800000` (brand-600)
- Any `#E0E7FF` indigo fill → `#FBE8E8` (brand-100)
- The passing mark line color (if indigo) → `#F59E0B` (amber-400, dashed)
- Grid lines → `#F1F5F9` (slate-100)

The exact replacements depend on the current TrendChart implementation. Replace all indigo hex values and class references with the brand equivalents above.

- [ ] **Step 4: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 5: Commit**

```bash
git add src/components/DashboardHeader.tsx src/components/AnimatedBar.tsx src/components/TrendChart.tsx
git commit -m "feat: add DashboardHeader and AnimatedBar; update TrendChart brand tokens"
```

---

## Task 2: Faculty Dashboard

**Files:**
- Modify: `src/app/(faculty)/faculty/page.tsx`

The data fetching queries are unchanged. Only the render section is replaced.

- [ ] **Step 1: Replace the return statement in FacultyDashboard**

Keep all data fetching (lines 1–130 of the current file) unchanged. Replace only the `return (...)` block:

```tsx
// Replace the return (...) block in src/app/(faculty)/faculty/page.tsx
// Keep all imports and data-fetching logic above unchanged.
// Add these imports at the top of the file:
// import { DashboardHeader } from "@/components/DashboardHeader";
// import { StatCard } from "@/components/ui/StatCard";
// import { AnimatedBar } from "@/components/AnimatedBar";
// import { EmptyState } from "@/components/EmptyState";
// import Link from "next/link";

  const firstName = user.firstName ?? user.email.split("@")[0];
  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-PH", {
    weekday: "long", month: "long", day: "numeric",
  });

  return (
    <div className="space-y-6">

      {/* Header */}
      <DashboardHeader
        firstName={firstName}
        subLine={`${dateLabel} · ${classCount} active class${classCount !== 1 ? "es" : ""}`}
      />

      {/* Row 1: 5 stat cards — staggered entrance */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {/* HERO: Pass Rate */}
        <div className="col-span-2 sm:col-span-1 animate-fade-up" style={{ animationDelay: "80ms" }}>
          <StatCard
            hero
            icon={
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                  d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
              </svg>
            }
            metric={passRate != null ? `${Math.round(passRate)}%` : "—"}
            label="Pass Rate"
            context={
              passRate != null
                ? `${Math.round((gradedAttempts.filter(a => a.passed).length))} of ${gradedAttempts.length} students`
                : "No graded attempts yet"
            }
          />
        </div>

        {/* Classes */}
        <div className="animate-fade-up" style={{ animationDelay: "120ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>}
            metric={classCount.toString()}
            label="Classes"
            context="Active this semester"
            iconColor="navy"
          />
        </div>

        {/* Exams */}
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>}
            metric={examCount.toString()}
            label="Exams"
            context="Across all classes"
            iconColor="brand"
          />
        </div>

        {/* In Progress */}
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" strokeWidth="1.8" /><polyline points="12 6 12 12 16 14" strokeWidth="1.8" strokeLinecap="round" /></svg>}
            metric={pendingCount.toString()}
            label="In Progress"
            context={pendingCount > 0 ? "Students currently taking" : "No active attempts"}
            iconColor={pendingCount > 0 ? "warning" : "neutral"}
          />
        </div>

        {/* Avg Score */}
        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            metric={avgPercent != null ? `${Math.round(avgPercent)}%` : "—"}
            label="Avg Score"
            context={scoredAttempts.length > 0 ? `From ${scoredAttempts.length} submission${scoredAttempts.length !== 1 ? "s" : ""}` : "No submissions yet"}
            iconColor={avgPercent != null && avgPercent >= 75 ? "success" : avgPercent != null ? "brand" : "neutral"}
          />
        </div>
      </div>

      {/* Row 2: Needs Attention + Topic Weakness */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Needs Attention */}
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <Card className="border-l-4 border-l-amber-400">
            <CardHeader>
              <h2 className="card-title">Needs Attention</h2>
              {needsAttentionExams.length > 0 && (
                <Badge variant="warning">{needsAttentionExams.length}</Badge>
              )}
            </CardHeader>
            <CardBody>
              {needsAttentionExams.length === 0 ? (
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
                  title="All exams ready"
                  message="All exams are published and have questions."
                />
              ) : (
                <div className="space-y-1">
                  {needsAttentionExams.map((ex) => (
                    <Link
                      key={ex.id}
                      href={`/faculty/exams/${ex.id}`}
                      className="flex items-center justify-between text-sm px-2 py-2 rounded-lg hover:bg-amber-50/40 transition-colors group"
                    >
                      <div className="min-w-0">
                        <p className="font-medium truncate text-slate-800 group-hover:text-brand-700">{ex.title}</p>
                        <p className="mono-label text-slate-400">{ex.class.code}</p>
                      </div>
                      <div className="shrink-0 ml-3 flex gap-1">
                        {ex._count.questions === 0 && <Badge variant="danger">0 questions</Badge>}
                        {ex.status === "DRAFT" && ex._count.questions > 0 && <Badge variant="draft" dot>Draft</Badge>}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        {/* Topic Weakness */}
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <Card>
            <CardHeader>
              <h2 className="card-title">Topic Weakness</h2>
              <span className="caption-text">Weakest first</span>
            </CardHeader>
            <CardBody>
              {topicWeakness.length === 0 ? (
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" strokeWidth="1.5" /><path strokeLinecap="round" strokeWidth="1.5" d="M3 9h18M9 21V9" /></svg>}
                  title="No topic data yet"
                  message="Add topics to your questions to see weakness breakdown."
                />
              ) : (
                <div className="space-y-3">
                  {topicWeakness.map(({ topic, percent }, i) => (
                    <div key={topic}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span className="text-slate-700 font-medium truncate mr-2">{topic}</span>
                        <Badge variant={topicVariant(percent)}>{Math.round(percent)}%</Badge>
                      </div>
                      <AnimatedBar
                        percent={percent}
                        colorClass={percent < 60 ? "bg-red-400" : percent < 75 ? "bg-amber-400" : "bg-emerald-500"}
                        delay={300 + i * 80}
                      />
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {/* Row 3: Recent Submissions */}
      <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
        <Card>
          <CardHeader>
            <h2 className="card-title">Recent Submissions</h2>
            <span className="caption-text">{recentSubmissions.length} recent</span>
          </CardHeader>
          <CardBody className="p-0">
            {recentSubmissions.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>}
                  title="No submissions yet"
                  message="Submissions will appear here once students complete exams."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <THead>
                    <TR>
                      <TH>Student</TH>
                      <TH>Exam</TH>
                      <TH>Score</TH>
                      <TH>Result</TH>
                      <TH>When</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {recentSubmissions.map((a) => (
                      <TR key={a.id}>
                        <TD>
                          <Link href={`/faculty/attempts/${a.id}`} className="font-medium text-slate-900 hover:text-brand-700 transition-colors">
                            {a.student.lastName}, {a.student.firstName}
                          </Link>
                        </TD>
                        <TD>
                          <span className="text-slate-600">{a.exam.class.code}</span>
                          <span className="text-slate-400 mx-1">·</span>
                          <span className="text-slate-600">{a.exam.title}</span>
                        </TD>
                        <TD>
                          <span className={`font-semibold tabular-nums ${a.percent != null && a.percent >= 75 ? "text-emerald-600" : a.percent != null ? "text-red-500" : "text-slate-400"}`}>
                            {a.percent != null ? `${Math.round(a.percent)}%` : "—"}
                          </span>
                        </TD>
                        <TD>
                          <Badge variant={a.passed === true ? "success" : a.passed === false ? "danger" : "default"} dot>
                            {a.passed === true ? "Passed" : a.passed === false ? "Failed" : "—"}
                          </Badge>
                        </TD>
                        <TD><span className="caption-text">{a.enteredAt ? relativeTime(a.enteredAt) : "—"}</span></TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
```

Also add these imports at the top of the file (after existing imports):

```tsx
import { DashboardHeader } from "@/components/DashboardHeader";
import { StatCard } from "@/components/ui/StatCard";
import { AnimatedBar } from "@/components/AnimatedBar";
import { EmptyState } from "@/components/EmptyState";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Start dev server and verify faculty dashboard visually**

```bash
npm run dev
```

Open `http://localhost:3000/faculty` and verify:
- Greeting with time-aware message
- 5 stat cards with icons, hero gradient for Pass Rate
- Animated counters play on load
- Needs Attention card has amber left border
- Topic bars animate in
- Table rows have brand hover

- [ ] **Step 4: Commit**

```bash
git add src/app/\(faculty\)/faculty/page.tsx
git commit -m "feat: upgrade Faculty Dashboard with StatCards, stagger animations, animated bars"
```

---

## Task 3: Admin Dashboard

**Files:**
- Modify: `src/app/(admin)/admin/page.tsx`

Keep all data fetching unchanged. Replace only the return block.

- [ ] **Step 1: Add imports and replace return block in AdminDashboard**

Add imports (after existing imports):
```tsx
import { DashboardHeader } from "@/components/DashboardHeader";
import { StatCard } from "@/components/ui/StatCard";
import { AnimatedBar } from "@/components/AnimatedBar";
import { EmptyState } from "@/components/EmptyState";
import { CardFooter } from "@/components/ui/Card";
```

Replace the return block:

```tsx
  const firstName = user.firstName ?? user.email.split("@")[0];
  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="space-y-6">

      {/* Header */}
      <DashboardHeader
        firstName={firstName}
        subLine={`${dateLabel}${activeYear ? ` · ${activeYear.label} Active` : ""}`}
      />

      {/* Row 1: 5 stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {/* HERO: Total Students */}
        <div className="col-span-2 sm:col-span-1 animate-fade-up" style={{ animationDelay: "80ms" }}>
          <StatCard
            hero
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" strokeWidth="1.8" /><path strokeLinecap="round" strokeWidth="1.8" d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" /></svg>}
            metric={studentCount.toString()}
            label="Total Students"
            context={`${facultyCount} faculty managing ${classCount} classes`}
            className="bg-gradient-to-br from-navy-600 to-navy-800"
          />
        </div>

        {/* Faculty */}
        <div className="animate-fade-up" style={{ animationDelay: "120ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>}
            metric={facultyCount.toString()}
            label="Faculty"
            context="Active instructors"
            iconColor="brand"
          />
        </div>

        {/* Classes */}
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>}
            metric={classCount.toString()}
            label="Classes"
            context="Across all faculty"
            iconColor="navy"
          />
        </div>

        {/* Exams */}
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>}
            metric={examCount.toString()}
            label="Exams"
            context={`${draftCount} draft · ${publishedCount} published · ${closedCount} closed`}
            iconColor="neutral"
          />
        </div>

        {/* Submitted */}
        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            metric={pendingCount.toString()}
            label="Submitted"
            context="Total attempt submissions"
            iconColor="success"
          />
        </div>
      </div>

      {/* Row 2: Exam Status + Faculty Activity + Spotlight Issues */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

        {/* Exam Status Distribution */}
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <Card>
            <CardHeader>
              <h2 className="card-title">Exam Status</h2>
            </CardHeader>
            <CardBody className="space-y-3">
              {([ 
                { label: "Draft",     count: draftCount,     colorClass: "bg-slate-400" },
                { label: "Published", count: publishedCount, colorClass: "bg-brand-600" },
                { label: "Closed",    count: closedCount,    colorClass: "bg-emerald-500" },
              ] as const).map(({ label, count, colorClass }, i) => (
                <div key={label} className="flex items-center gap-2">
                  <span className="w-16 text-right text-xs text-slate-500 shrink-0">{label}</span>
                  <AnimatedBar
                    percent={(count / maxStatusCount) * 100}
                    colorClass={colorClass}
                    height="h-3"
                    delay={400 + i * 100}
                    className="flex-1"
                  />
                  <span className="w-6 text-xs tabular-nums text-slate-600 shrink-0">{count}</span>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>

        {/* Faculty Activity */}
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <Card>
            <CardHeader>
              <h2 className="card-title">Faculty Activity</h2>
            </CardHeader>
            <CardBody>
              {facultyActivity.length === 0 ? (
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>}
                  title="No faculty yet"
                  message="Add faculty accounts to see activity."
                />
              ) : (
                <div className="space-y-3">
                  {facultyActivity.slice(0, 5).map((f) => {
                    const maxExams = Math.max(...facultyActivity.map(x => x.exams), 1);
                    return (
                      <div key={f.id} className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-navy-600 text-white text-xs font-semibold flex items-center justify-center shrink-0 select-none">
                          {f.name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm text-slate-700 truncate">{f.name}</div>
                          <AnimatedBar
                            percent={(f.exams / maxExams) * 100}
                            colorClass="bg-brand-500"
                            height="h-1.5"
                            delay={300}
                          />
                        </div>
                        <span className="caption-text shrink-0">{f.exams}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        {/* Spotlight Issues */}
        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <Card className={examsWithNoQuestions > 0 || classesWithNoExams > 0 ? "border-l-4 border-l-red-400" : ""}>
            <CardHeader>
              <h2 className="card-title">Spotlight Issues</h2>
            </CardHeader>
            <CardBody>
              {examsWithNoQuestions === 0 && classesWithNoExams === 0 ? (
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
                  title="No issues found"
                  message="System health is good."
                />
              ) : (
                <div className="space-y-2">
                  {examsWithNoQuestions > 0 && (
                    <div className="flex items-center justify-between text-sm py-1">
                      <span className="text-slate-700">Exams with no questions</span>
                      <Badge variant="danger">{examsWithNoQuestions}</Badge>
                    </div>
                  )}
                  {classesWithNoExams > 0 && (
                    <div className="flex items-center justify-between text-sm py-1">
                      <span className="text-slate-700">Classes with no exams</span>
                      <Badge variant="warning">{classesWithNoExams}</Badge>
                    </div>
                  )}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {/* Row 3: Recent Submissions */}
      <div className="animate-fade-up" style={{ animationDelay: "280ms" }}>
        <Card>
          <CardHeader>
            <h2 className="card-title">Recent Submissions</h2>
          </CardHeader>
          <CardBody className="p-0">
            {recentSubmissions.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" /></svg>}
                  title="No submissions yet"
                  message="Submissions will appear here once students complete exams."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <THead>
                    <TR><TH>Student</TH><TH>Exam</TH><TH>Score</TH><TH>When</TH></TR>
                  </THead>
                  <TBody>
                    {recentSubmissions.map((a) => (
                      <TR key={a.id}>
                        <TD><span className="font-medium">{a.student.lastName}, {a.student.firstName}</span></TD>
                        <TD><span className="text-slate-500">{a.exam.class.code} · {a.exam.title}</span></TD>
                        <TD><span className="font-semibold tabular-nums text-slate-800">{a.percent != null ? `${Math.round(a.percent)}%` : "—"}</span></TD>
                        <TD><span className="caption-text">{a.enteredAt ? relativeTime(a.enteredAt) : "—"}</span></TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(admin\)/admin/page.tsx
git commit -m "feat: upgrade Admin Dashboard with StatCards, navy hero, animated charts, faculty activity bars"
```

---

## Task 4: Student Dashboard

**Files:**
- Modify: `src/app/(student)/student/page.tsx`

- [ ] **Step 1: Add imports and replace return block in StudentDashboard**

Add imports after existing:
```tsx
import { DashboardHeader } from "@/components/DashboardHeader";
import { StatCard } from "@/components/ui/StatCard";
import { AnimatedBar } from "@/components/AnimatedBar";
import { EmptyState } from "@/components/EmptyState";
import { CardFooter } from "@/components/ui/Card";
```

Replace return block:

```tsx
  const firstName = user.firstName ?? user.email.split("@")[0];
  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" });

  // Dynamic hero gradient class based on average
  const heroGradient = overallAvg !== null && overallAvg >= 75
    ? "bg-gradient-to-br from-emerald-500 to-emerald-700"
    : "bg-gradient-to-br from-brand-600 to-brand-800";

  const passRatePct = attempts.length > 0
    ? (passCount / attempts.length) * 100
    : 0;

  return (
    <div className="space-y-6">

      {/* Header */}
      <DashboardHeader
        firstName={firstName}
        subLine={`${dateLabel} · Your academic performance`}
      />

      {/* Row 1: Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* HERO: Overall Average */}
        <div className="col-span-2 sm:col-span-1 animate-fade-up" style={{ animationDelay: "80ms" }}>
          <StatCard
            hero
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            metric={overallAvg !== null ? `${overallAvg.toFixed(1)}%` : "—"}
            label="Overall Average"
            context={attempts.length > 0 ? `Across ${attempts.length} exam${attempts.length !== 1 ? "s" : ""} · Passing mark: 75%` : "No exams yet"}
            className={heroGradient}
          />
        </div>

        {/* Exams Taken */}
        <div className="animate-fade-up" style={{ animationDelay: "120ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" /></svg>}
            metric={attempts.length.toString()}
            label="Exams Taken"
            context="Total submitted attempts"
            iconColor="navy"
          />
        </div>

        {/* Passed */}
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            metric={passCount.toString()}
            label="Passed"
            context={attempts.length > 0 ? `${Math.round(passRatePct)}% pass rate` : "No results yet"}
            iconColor="success"
          />
        </div>

        {/* Failed */}
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18" strokeWidth="1.8" strokeLinecap="round" /><line x1="6" y1="6" x2="18" y2="18" strokeWidth="1.8" strokeLinecap="round" /></svg>}
            metric={failCount.toString()}
            label="Failed"
            context={failCount > 0 ? "Review these exams" : "Clean record"}
            iconColor={failCount > 0 ? "brand" : "neutral"}
          />
        </div>
      </div>

      {/* Row 2: Latest Result + Performance Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Latest Result */}
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          {latest ? (
            <Card>
              <CardHeader>
                <h2 className="card-title">Latest Result</h2>
              </CardHeader>
              <CardBody>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{latest.exam.title}</p>
                    <p className="mono-label text-slate-400 mt-0.5">
                      {latest.exam.class.code}
                      {latest.enteredAt ? ` · ${new Date(latest.enteredAt).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" })}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="metric-hero text-slate-900 tabular-nums">{latest.percent?.toFixed(1)}%</span>
                    <Badge variant={latest.passed ? "gold" : "danger"} dot>
                      {latest.passed ? "PASSED" : "FAILED"}
                    </Badge>
                  </div>
                </div>
              </CardBody>
              <CardFooter>
                <Link href={`/student/exams/${latest.id}`} className="text-sm font-medium text-brand-600 hover:text-brand-700 transition-colors">
                  View full result →
                </Link>
              </CardFooter>
            </Card>
          ) : (
            <Card>
              <CardBody>
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" /></svg>}
                  title="No results yet"
                  message="Results appear after your faculty records your scores."
                />
              </CardBody>
            </Card>
          )}
        </div>

        {/* Performance Summary */}
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <Card>
            <CardHeader>
              <h2 className="card-title">Performance Summary</h2>
            </CardHeader>
            <CardBody>
              {attempts.length === 0 ? (
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>}
                  title="No data yet"
                  message="Your pass/fail breakdown will appear here after your first exam."
                />
              ) : (
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <span className="font-medium text-slate-700">Pass / Fail Ratio</span>
                      <span className="caption-text">{Math.round(passRatePct)}% pass rate</span>
                    </div>
                    <div className="flex h-3 rounded-full overflow-hidden bg-slate-100">
                      <AnimatedBar
                        percent={passRatePct}
                        colorClass="bg-emerald-500"
                        height="h-3"
                        delay={300}
                        className="flex-none"
                        style={{ width: "100%" }}
                      />
                    </div>
                    <div className="flex justify-between mt-1.5 text-xs">
                      <span className="text-emerald-600 font-medium">{passCount} passed</span>
                      <span className="text-red-500 font-medium">{failCount} failed</span>
                    </div>
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {/* Row 3: Score Trend */}
      {scoreTrend.length > 1 && (
        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <Card>
            <CardHeader>
              <div>
                <h2 className="card-title">Score Trend</h2>
                <p className="caption-text mt-0.5">Last {scoreTrend.length} exams · dashed line = 75% passing mark</p>
              </div>
            </CardHeader>
            <CardBody>
              <TrendChart data={scoreTrend} />
            </CardBody>
          </Card>
        </div>
      )}

      {/* View all link */}
      {attempts.length > 0 && (
        <div className="text-center animate-fade-up" style={{ animationDelay: "280ms" }}>
          <Link href="/student/exams" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700 transition-colors">
            View all exam history
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      )}
    </div>
  );
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(student\)/student/page.tsx
git commit -m "feat: upgrade Student Dashboard with dynamic hero gradient, performance summary, brand tokens"
```

---

## Phase 2 Complete ✓

- ✅ Faculty Dashboard — maroon hero, 5 stat cards, animated bars, brand table
- ✅ Admin Dashboard — navy hero, exam status bars, faculty activity rows, spotlight issues
- ✅ Student Dashboard — dynamic gradient hero, latest result with gold badge, performance ratio
- ✅ All dashboards — stagger animations, time-aware greeting, empty states
- ✅ Shared DashboardHeader and AnimatedBar components
- ✅ TrendChart tokens updated to brand palette

**Proceed to:** `docs/superpowers/plans/2026-06-10-phase3-pages.md`
