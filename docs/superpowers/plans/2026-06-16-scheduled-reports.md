# Phase 3.2 — Scheduled Reports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a lightweight DB-backed scheduler that creates in-app notifications containing download links to the Phase 3.1 Report Engine on a per-schedule cadence (ONCE / DAILY / WEEKLY / MONTHLY).

**Architecture:** A single core function `processDueScheduledReports()` acquires a `SchedulerLock` row atomically, fetches due `ScheduledReport` rows, and for each one advances `nextRunAt` + creates a `Notification` inside one `$transaction`. Two thin entry points expose this: `instrumentation.ts` (background poller) and `POST /api/admin/reports/scheduler/run` (manual trigger). No files are stored; the notification payload contains a download URL that hits the existing on-demand report generator.

**Tech Stack:** Next.js 14 App Router, TypeScript, Prisma 5.18 / SQLite, Vitest, Zod

---

## File Map

| File | Status | Responsibility |
|------|--------|---------------|
| `prisma/schema.prisma` | Modify | Add `ScheduledReport`, `SchedulerLock`, `Notification.dedupeKey` |
| `next.config.mjs` | Modify | Enable `experimental.instrumentationHook` |
| `src/lib/admin/reports/scheduledReports.ts` | Create | `ReportFrequency` const + `CreateScheduleSchema` Zod |
| `src/lib/__tests__/scheduledReports.test.ts` | Create | Tests for constants and Zod schema |
| `src/lib/admin/reports/scheduler/computeNextRunAt.ts` | Create | Pure helper — advances a Date by frequency |
| `src/lib/__tests__/computeNextRunAt.test.ts` | Create | Tests for all four frequency branches |
| `src/lib/admin/reports/scheduler/processDueScheduledReports.ts` | Create | Core scheduler function |
| `src/lib/__tests__/processDueScheduledReports.test.ts` | Create | Tests for lock, processing loop, error isolation |
| `src/app/api/admin/reports/schedules/route.ts` | Create | `POST /api/admin/reports/schedules` |
| `src/app/api/admin/reports/schedules/[id]/route.ts` | Create | `DELETE /api/admin/reports/schedules/[id]` |
| `src/app/api/admin/reports/scheduler/run/route.ts` | Create | `POST /api/admin/reports/scheduler/run` |
| `src/instrumentation.ts` | Create | Background polling loop |

---

## Context for All Tasks

**Imports you'll use:**
- Prisma client: `import { prisma } from "@/lib/db"`
- Auth: `import { getCurrentUser } from "@/lib/session"`
- Test runner: `npx vitest run` (Vitest, NOT Jest)
- Mock pattern: `vi.mock("@/lib/db", () => ({ prisma: { ... } }))` — see `src/lib/__tests__/audit.test.ts` for reference

**Security rules — enforce in every route:**
- All three routes require `user.role === "ADMIN"` — return 401 otherwise
- Never expose `passwordHash`, `User.id` in API responses (not relevant here but keep the habit)

---

## Task 1: Prisma Schema Migration

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Add `ScheduledReport`, `SchedulerLock` models and `dedupeKey` field to `Notification`**

Open `prisma/schema.prisma`. Add the `dedupeKey` field to the existing `Notification` model:

```prisma
model Notification {
  id        String    @id @default(cuid())
  userId    String
  user      User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  type      String
  payload   String    // JSON-encoded; SQLite has no native JSON
  dedupeKey String?   @unique  // set by scheduler; null for all other notification types
  readAt    DateTime?
  createdAt DateTime  @default(now())

  @@index([userId, readAt])
}
```

Append the two new models at the end of the schema file (after `AuditLog`):

```prisma
model ScheduledReport {
  id           String    @id @default(cuid())
  entityType   String    // "exam" | "class" | "student" — TS const + Zod enforced
  entityId     String
  format       String    // "pdf" | "excel" — TS const + Zod enforced
  academicYear String?
  frequency    String    // "ONCE" | "DAILY" | "WEEKLY" | "MONTHLY" — TS const + Zod enforced
  nextRunAt    DateTime? // null after a ONCE schedule completes
  lastRunAt    DateTime?
  lastError    String?   // cleared to null on success; set (≤ 500 chars) on failure
  isActive     Boolean   @default(true)
  createdById  String
  createdBy    User      @relation(fields: [createdById], references: [id], onDelete: Cascade)
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  @@index([isActive, nextRunAt])
  @@index([createdById])
  @@index([entityType, entityId])
}

model SchedulerLock {
  id       String   @id  // always "scheduled-reports"
  lockedAt DateTime
}
```

- [ ] **Step 2: Add `ScheduledReport` relation to `User`**

In the `User` model, add the relation field (alongside the existing `notifications` field):

```prisma
model User {
  // ... existing fields ...
  notifications      Notification[]
  scheduledReports   ScheduledReport[]
}
```

- [ ] **Step 3: Run migration**

```bash
npx prisma migrate dev --name add-scheduled-reports
```

Expected output: `The following migration(s) have been applied: .../add-scheduled-reports/migration.sql`

- [ ] **Step 4: Regenerate Prisma client**

```bash
npx prisma generate
```

Expected output: `Generated Prisma Client`

- [ ] **Step 5: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no errors

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(schema): add ScheduledReport, SchedulerLock, Notification.dedupeKey"
```

---

## Task 2: ReportFrequency Constants + Zod Schema (TDD)

**Files:**
- Create: `src/lib/admin/reports/scheduledReports.ts`
- Create: `src/lib/__tests__/scheduledReports.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/__tests__/scheduledReports.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  ReportFrequency,
  VALID_FREQUENCIES,
  CreateScheduleSchema,
} from "@/lib/admin/reports/scheduledReports";

describe("ReportFrequency", () => {
  it("has ONCE, DAILY, WEEKLY, MONTHLY values", () => {
    expect(ReportFrequency.ONCE).toBe("ONCE");
    expect(ReportFrequency.DAILY).toBe("DAILY");
    expect(ReportFrequency.WEEKLY).toBe("WEEKLY");
    expect(ReportFrequency.MONTHLY).toBe("MONTHLY");
  });

  it("VALID_FREQUENCIES contains exactly four entries", () => {
    expect(VALID_FREQUENCIES).toHaveLength(4);
    expect(VALID_FREQUENCIES).toContain("ONCE");
    expect(VALID_FREQUENCIES).toContain("DAILY");
    expect(VALID_FREQUENCIES).toContain("WEEKLY");
    expect(VALID_FREQUENCIES).toContain("MONTHLY");
  });
});

const validBody = {
  entityType:  "exam",
  entityId:    "clm123",
  format:      "pdf",
  frequency:   "DAILY",
  nextRunAt:   new Date(Date.now() + 60_000).toISOString(), // 1 min in future
};

describe("CreateScheduleSchema", () => {
  it("accepts a valid request body", () => {
    const result = CreateScheduleSchema.safeParse(validBody);
    expect(result.success).toBe(true);
  });

  it("accepts an optional academicYear", () => {
    const result = CreateScheduleSchema.safeParse({ ...validBody, academicYear: "2025-2026" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.academicYear).toBe("2025-2026");
  });

  it("rejects an invalid entityType", () => {
    const result = CreateScheduleSchema.safeParse({ ...validBody, entityType: "teacher" });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid format", () => {
    const result = CreateScheduleSchema.safeParse({ ...validBody, format: "word" });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid frequency", () => {
    const result = CreateScheduleSchema.safeParse({ ...validBody, frequency: "HOURLY" });
    expect(result.success).toBe(false);
  });

  it("rejects a missing entityId", () => {
    const { entityId: _, ...rest } = validBody;
    const result = CreateScheduleSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it("rejects a non-ISO-8601 nextRunAt", () => {
    const result = CreateScheduleSchema.safeParse({ ...validBody, nextRunAt: "tomorrow" });
    expect(result.success).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npx vitest run src/lib/__tests__/scheduledReports.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement the module**

Create `src/lib/admin/reports/scheduledReports.ts`:

```ts
import { z } from "zod";

export const ReportFrequency = {
  ONCE:    "ONCE",
  DAILY:   "DAILY",
  WEEKLY:  "WEEKLY",
  MONTHLY: "MONTHLY",
} as const;

export type ReportFrequency = typeof ReportFrequency[keyof typeof ReportFrequency];

export const VALID_FREQUENCIES = Object.values(ReportFrequency);

export const CreateScheduleSchema = z.object({
  entityType:   z.enum(["exam", "class", "student"]),
  entityId:     z.string().min(1),
  format:       z.enum(["pdf", "excel"]),
  academicYear: z.string().optional(),
  frequency:    z.enum(["ONCE", "DAILY", "WEEKLY", "MONTHLY"]),
  nextRunAt:    z.string().datetime(),
});

export type CreateScheduleInput = z.infer<typeof CreateScheduleSchema>;
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npx vitest run src/lib/__tests__/scheduledReports.test.ts
```

Expected: all 8 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/admin/reports/scheduledReports.ts src/lib/__tests__/scheduledReports.test.ts
git commit -m "feat(scheduler): add ReportFrequency constants and CreateScheduleSchema"
```

---

## Task 3: `computeNextRunAt` (TDD)

**Files:**
- Create: `src/lib/admin/reports/scheduler/computeNextRunAt.ts`
- Create: `src/lib/__tests__/computeNextRunAt.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/__tests__/computeNextRunAt.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { computeNextRunAt } from "@/lib/admin/reports/scheduler/computeNextRunAt";

const BASE = new Date("2026-06-16T10:00:00.000Z");

describe("computeNextRunAt()", () => {
  it("returns null for ONCE", () => {
    expect(computeNextRunAt("ONCE", BASE)).toBeNull();
  });

  it("adds exactly 1 day for DAILY", () => {
    const result = computeNextRunAt("DAILY", BASE);
    expect(result?.toISOString()).toBe("2026-06-17T10:00:00.000Z");
  });

  it("adds exactly 7 days for WEEKLY", () => {
    const result = computeNextRunAt("WEEKLY", BASE);
    expect(result?.toISOString()).toBe("2026-06-23T10:00:00.000Z");
  });

  it("adds exactly 1 month for MONTHLY", () => {
    const result = computeNextRunAt("MONTHLY", BASE);
    expect(result?.toISOString()).toBe("2026-07-16T10:00:00.000Z");
  });

  it("does not mutate the input date", () => {
    const original = new Date(BASE);
    computeNextRunAt("DAILY", BASE);
    expect(BASE.toISOString()).toBe(original.toISOString());
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npx vitest run src/lib/__tests__/computeNextRunAt.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement the function**

Create `src/lib/admin/reports/scheduler/computeNextRunAt.ts`:

```ts
import type { ReportFrequency } from "@/lib/admin/reports/scheduledReports";

export function computeNextRunAt(frequency: ReportFrequency, from: Date): Date | null {
  const d = new Date(from); // copy — do not mutate input
  switch (frequency) {
    case "ONCE":    return null;
    case "DAILY":   d.setDate(d.getDate() + 1);   return d;
    case "WEEKLY":  d.setDate(d.getDate() + 7);   return d;
    case "MONTHLY": d.setMonth(d.getMonth() + 1); return d;
  }
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npx vitest run src/lib/__tests__/computeNextRunAt.test.ts
```

Expected: all 5 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/admin/reports/scheduler/computeNextRunAt.ts src/lib/__tests__/computeNextRunAt.test.ts
git commit -m "feat(scheduler): add computeNextRunAt pure helper"
```

---

## Task 4: `processDueScheduledReports` (TDD)

**Files:**
- Create: `src/lib/admin/reports/scheduler/processDueScheduledReports.ts`
- Create: `src/lib/__tests__/processDueScheduledReports.test.ts`

This is the core function. Read the full spec at `docs/superpowers/specs/2026-06-16-scheduled-reports-design.md` Section 3 before implementing.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/__tests__/processDueScheduledReports.test.ts`:

```ts
import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    $executeRaw:     vi.fn(),
    $transaction:    vi.fn(),
    scheduledReport: { findMany: vi.fn(), update: vi.fn() },
    notification:    { create: vi.fn() },
  },
}));

import { processDueScheduledReports } from "@/lib/admin/reports/scheduler/processDueScheduledReports";
import { prisma } from "@/lib/db";

const mockSchedule = {
  id:           "sched-1",
  entityType:   "exam",
  entityId:     "exam-abc",
  format:       "pdf",
  academicYear: null,
  frequency:    "DAILY",
  nextRunAt:    new Date("2026-06-15T10:00:00.000Z"), // in the past
  createdById:  "user-1",
};

beforeEach(() => {
  vi.clearAllMocks();
  // Default: lock acquired, no due schedules
  vi.mocked(prisma.$executeRaw).mockResolvedValue(1);
  vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([]);
  vi.mocked(prisma.$transaction).mockResolvedValue([undefined, undefined]);
  vi.mocked(prisma.scheduledReport.update).mockResolvedValue({} as never);
});

describe("processDueScheduledReports()", () => {
  describe("lock acquisition", () => {
    it("returns early without querying schedules when lock is not acquired", async () => {
      vi.mocked(prisma.$executeRaw).mockResolvedValue(0);

      await processDueScheduledReports();

      expect(prisma.scheduledReport.findMany).not.toHaveBeenCalled();
    });

    it("proceeds to query schedules when lock is acquired", async () => {
      await processDueScheduledReports();

      expect(prisma.scheduledReport.findMany).toHaveBeenCalledOnce();
    });
  });

  describe("schedule processing", () => {
    it("calls $transaction with update and notification when a due schedule is found", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);

      await processDueScheduledReports();

      expect(prisma.$transaction).toHaveBeenCalledOnce();
      expect(prisma.scheduledReport.update).toHaveBeenCalledOnce();
      expect(prisma.notification.create).toHaveBeenCalledOnce();
    });

    it("sets isActive=false and nextRunAt=null for a ONCE schedule", async () => {
      const onceSchedule = { ...mockSchedule, frequency: "ONCE" };
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([onceSchedule] as never);

      await processDueScheduledReports();

      expect(prisma.scheduledReport.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ isActive: false, nextRunAt: null }),
        })
      );
    });

    it("sets isActive=true and a future nextRunAt for a DAILY schedule", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);

      await processDueScheduledReports();

      const updateCall = vi.mocked(prisma.scheduledReport.update).mock.calls[0][0];
      expect(updateCall.data.isActive).toBe(true);
      expect(updateCall.data.nextRunAt).toBeInstanceOf(Date);
    });

    it("uses the original nextRunAt as the dedupeKey prefix", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);

      await processDueScheduledReports();

      const createCall = vi.mocked(prisma.notification.create).mock.calls[0][0];
      expect(createCall.data.dedupeKey).toContain("sched-1");
      expect(createCall.data.dedupeKey).toContain(mockSchedule.nextRunAt.toISOString());
    });

    it("constructs a download URL with entityType and entityId", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);

      await processDueScheduledReports();

      const createCall = vi.mocked(prisma.notification.create).mock.calls[0][0];
      const payload = JSON.parse(createCall.data.payload);
      expect(payload.downloadUrl).toContain("/api/admin/reports/exam/generate");
      expect(payload.downloadUrl).toContain("id=exam-abc");
    });

    it("includes academicYear in the download URL when present", async () => {
      const scheduleWithAY = { ...mockSchedule, academicYear: "2025-2026" };
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([scheduleWithAY] as never);

      await processDueScheduledReports();

      const createCall = vi.mocked(prisma.notification.create).mock.calls[0][0];
      const payload = JSON.parse(createCall.data.payload);
      expect(payload.downloadUrl).toContain("ay=2025-2026");
    });
  });

  describe("error handling", () => {
    it("records lastError when $transaction throws a non-P2002 error", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);
      vi.mocked(prisma.$transaction).mockRejectedValueOnce(new Error("DB connection lost"));

      await processDueScheduledReports();

      // The advancement call sets lastError: null (clearing it).
      // The error-recording call sets lastError to a string.
      // Use typeof === "string" to find only the error-recording call.
      const calls = vi.mocked(prisma.scheduledReport.update).mock.calls;
      const errorCall = calls.find((c) => typeof c[0].data.lastError === "string");
      expect(errorCall?.[0].data.lastError).toBe("DB connection lost");
    });

    it("does not record lastError when $transaction throws P2002 (dedupeKey conflict)", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);
      const p2002 = Object.assign(new Error("Unique constraint"), { code: "P2002" });
      vi.mocked(prisma.$transaction).mockRejectedValueOnce(p2002);

      await processDueScheduledReports();

      // P2002 is swallowed — no error-recording update should be made
      const calls = vi.mocked(prisma.scheduledReport.update).mock.calls;
      const errorCall = calls.find((c) => typeof c[0].data.lastError === "string");
      expect(errorCall).toBeUndefined();
    });

    it("continues processing remaining schedules after one fails", async () => {
      const scheduleA = { ...mockSchedule, id: "sched-a" };
      const scheduleB = { ...mockSchedule, id: "sched-b" };
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([scheduleA, scheduleB] as never);
      // First schedule fails, second succeeds
      vi.mocked(prisma.$transaction)
        .mockRejectedValueOnce(new Error("fail"))
        .mockResolvedValueOnce([undefined, undefined]);

      await processDueScheduledReports();

      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    });
  });
});
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
npx vitest run src/lib/__tests__/processDueScheduledReports.test.ts
```

Expected: FAIL — module not found

- [ ] **Step 3: Implement the function**

Create `src/lib/admin/reports/scheduler/processDueScheduledReports.ts`:

```ts
import { prisma } from "@/lib/db";
import { computeNextRunAt } from "./computeNextRunAt";
import type { ReportFrequency } from "@/lib/admin/reports/scheduledReports";

const LOCK_ID    = "scheduled-reports";
const BATCH_SIZE = 50;

export async function processDueScheduledReports(): Promise<void> {
  const now = new Date();

  // Atomic lock acquisition — 1 = we won, 0 = another instance holds it
  const claimed = await prisma.$executeRaw`
    INSERT INTO SchedulerLock (id, lockedAt)
    VALUES (${LOCK_ID}, ${now})
    ON CONFLICT(id) DO UPDATE SET lockedAt = excluded.lockedAt
    WHERE SchedulerLock.lockedAt <= datetime('now', '-60 seconds')
  `;

  if (claimed === 0) return;

  const due = await prisma.scheduledReport.findMany({
    where:   { isActive: true, nextRunAt: { lte: now } },
    orderBy: { nextRunAt: "asc" },
    take:    BATCH_SIZE,
  });

  for (const schedule of due) {
    try {
      const nextRunAt = computeNextRunAt(schedule.frequency as ReportFrequency, now);

      const params = new URLSearchParams({ format: schedule.format, id: schedule.entityId });
      if (schedule.academicYear) params.set("ay", schedule.academicYear);
      const downloadUrl = `/api/admin/reports/${schedule.entityType}/generate?${params}`;

      await prisma.$transaction([
        prisma.scheduledReport.update({
          where: { id: schedule.id },
          data: {
            lastRunAt: now,
            lastError: null,
            isActive:  nextRunAt !== null,
            nextRunAt: nextRunAt,
          },
        }),
        prisma.notification.create({
          data: {
            userId:    schedule.createdById,
            type:      "SCHEDULED_REPORT_READY",
            dedupeKey: `${schedule.id}:${schedule.nextRunAt!.toISOString()}`,
            payload:   JSON.stringify({
              scheduleId:   schedule.id,
              entityType:   schedule.entityType,
              entityId:     schedule.entityId,
              format:       schedule.format,
              academicYear: schedule.academicYear ?? null,
              scheduledAt:  now.toISOString(),
              downloadUrl,
            }),
          },
        }),
      ]).catch((err: unknown) => {
        if ((err as { code?: string }).code !== "P2002") throw err;
        // P2002 = dedupeKey conflict — notification already exists for this run slot
      });

    } catch (err) {
      await prisma.scheduledReport.update({
        where: { id: schedule.id },
        data: {
          lastError: err instanceof Error ? err.message.slice(0, 500) : "Unknown error",
        },
      }).catch(() => {});
      console.error(`[scheduler] schedule ${schedule.id} failed:`, err);
    }
  }
}
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
npx vitest run src/lib/__tests__/processDueScheduledReports.test.ts
```

Expected: all 11 tests PASS

- [ ] **Step 5: Run the full test suite to confirm nothing is broken**

```bash
npx vitest run
```

Expected: all existing tests still pass + 11 new tests pass

- [ ] **Step 6: Commit**

```bash
git add src/lib/admin/reports/scheduler/processDueScheduledReports.ts src/lib/__tests__/processDueScheduledReports.test.ts
git commit -m "feat(scheduler): add processDueScheduledReports core function"
```

---

## Task 5: `POST /api/admin/reports/schedules`

**Files:**
- Create: `src/app/api/admin/reports/schedules/route.ts`

This route creates a new `ScheduledReport`. ADMIN only.

- [ ] **Step 1: Create the route**

Create `src/app/api/admin/reports/schedules/route.ts`:

```ts
export const runtime = "nodejs";

import { NextResponse }          from "next/server";
import { getCurrentUser }        from "@/lib/session";
import { prisma }                from "@/lib/db";
import { CreateScheduleSchema }  from "@/lib/admin/reports/scheduledReports";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = CreateScheduleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request", issues: parsed.error.issues }, { status: 400 });
  }

  const { nextRunAt: nextRunAtStr, ...rest } = parsed.data;
  const nextRunAt = new Date(nextRunAtStr);

  if (nextRunAt <= new Date()) {
    return NextResponse.json({ error: "nextRunAt must be in the future" }, { status: 400 });
  }

  const schedule = await prisma.scheduledReport.create({
    data: {
      ...rest,
      nextRunAt,
      createdById: user.id,
    },
    select: {
      id:           true,
      entityType:   true,
      entityId:     true,
      format:       true,
      academicYear: true,
      frequency:    true,
      nextRunAt:    true,
      isActive:     true,
      createdAt:    true,
    },
  });

  return NextResponse.json(schedule, { status: 201 });
}
```

- [ ] **Step 2: Verify the route compiles**

```bash
npx tsc --noEmit
```

Expected: no errors

- [ ] **Step 3: Manual smoke test**

Start the dev server (`npm run dev`) in a separate terminal, then:

```bash
curl -s -X POST http://localhost:3000/api/admin/reports/schedules \
  -H "Content-Type: application/json" \
  -d '{"entityType":"exam","entityId":"test-id","format":"pdf","frequency":"DAILY","nextRunAt":"2026-12-01T00:00:00.000Z"}' \
  -b "next-auth.session-token=<your-admin-session-token>"
```

Expected: 201 with the created schedule object (or 401 if not authenticated as ADMIN — auth is expected here in manual testing).

- [ ] **Step 4: Commit**

```bash
git add src/app/api/admin/reports/schedules/route.ts
git commit -m "feat(scheduler): add POST /api/admin/reports/schedules route"
```

---

## Task 6: `DELETE /api/admin/reports/schedules/[id]`

**Files:**
- Create: `src/app/api/admin/reports/schedules/[id]/route.ts`

Deletes a `ScheduledReport` by id. ADMIN only. Returns 404 if not found (Prisma P2025).

- [ ] **Step 1: Create the route**

Create `src/app/api/admin/reports/schedules/[id]/route.ts`:

```ts
export const runtime = "nodejs";

import { NextResponse }   from "next/server";
import { getCurrentUser } from "@/lib/session";
import { prisma }         from "@/lib/db";

export async function DELETE(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await prisma.scheduledReport.delete({ where: { id: params.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if ((err as { code?: string }).code === "P2025") {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    throw err;
  }
}
```

- [ ] **Step 2: Verify the route compiles**

```bash
npx tsc --noEmit
```

Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add src/app/api/admin/reports/schedules/[id]/route.ts
git commit -m "feat(scheduler): add DELETE /api/admin/reports/schedules/[id] route"
```

---

## Task 7: `POST /api/admin/reports/scheduler/run` (Manual Trigger)

**Files:**
- Create: `src/app/api/admin/reports/scheduler/run/route.ts`

Thin wrapper — auth check, delegate, respond. ADMIN only.

- [ ] **Step 1: Create the route**

Create `src/app/api/admin/reports/scheduler/run/route.ts`:

```ts
export const runtime = "nodejs";

import { NextResponse }                    from "next/server";
import { getCurrentUser }                  from "@/lib/session";
import { processDueScheduledReports }      from "@/lib/admin/reports/scheduler/processDueScheduledReports";

export async function POST() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await processDueScheduledReports();

  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: Verify the route compiles**

```bash
npx tsc --noEmit
```

Expected: no errors

- [ ] **Step 3: Run the full test suite**

```bash
npx vitest run
```

Expected: all tests pass

- [ ] **Step 4: Commit**

```bash
git add src/app/api/admin/reports/scheduler/run/route.ts
git commit -m "feat(scheduler): add POST /api/admin/reports/scheduler/run manual trigger"
```

---

## Task 8: `instrumentation.ts` Background Poller

**Files:**
- Modify: `next.config.mjs`
- Create: `src/instrumentation.ts`

The poller runs as a self-scheduling async loop. It must not block requests and must guard against the Edge runtime (Prisma is Node-only).

- [ ] **Step 1: Enable `instrumentationHook` in `next.config.mjs`**

Open `next.config.mjs`. Add `instrumentationHook: true` to the `experimental` object:

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    instrumentationHook: true,
    serverComponentsExternalPackages: ["pdf-parse", "@google/generative-ai"],
  },
  transpilePackages: ["@react-pdf/renderer"],
};
export default nextConfig;
```

- [ ] **Step 2: Create `src/instrumentation.ts`**

```ts
export async function register() {
  // Guard: Prisma and the scheduler are Node.js only.
  // instrumentation.ts runs in both Node.js and Edge runtimes — skip Edge.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Dynamic import keeps Prisma out of the Edge bundle at module load time.
  const { processDueScheduledReports } = await import(
    "@/lib/admin/reports/scheduler/processDueScheduledReports"
  );

  // Self-scheduling loop instead of setInterval — avoids interval stacking
  // if register() is called more than once (e.g., HMR in dev).
  (async function loop() {
    while (true) {
      try {
        await processDueScheduledReports();
      } catch (err) {
        console.error("[scheduler] unhandled error in polling loop:", err);
      }
      // Poll every 5 minutes. Granularity is coarse by design —
      // the finest supported schedule frequency is DAILY.
      await new Promise<void>((resolve) => setTimeout(resolve, 5 * 60 * 1000));
    }
  })();
}
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: no errors

- [ ] **Step 4: Run the full test suite**

```bash
npx vitest run
```

Expected: all tests pass (instrumentation.ts has no direct test — it is validated by integration with the core function tests)

- [ ] **Step 5: Manual smoke test**

Start the dev server and watch the terminal output:

```bash
npm run dev
```

Expected: No crash on startup. After ~5 minutes you should see no scheduler errors in the console (the lock will be acquired and released; with no due schedules, nothing further happens).

- [ ] **Step 6: Commit**

```bash
git add next.config.mjs src/instrumentation.ts
git commit -m "feat(scheduler): add instrumentation.ts background poller and enable instrumentationHook"
```

---

## Self-Review Checklist

After all tasks are complete, run the full test suite one final time:

```bash
npx vitest run
```

Expected: all tests pass (existing 166 + new tests from Tasks 2, 3, 4).

Verify TypeScript is clean:

```bash
npx tsc --noEmit
```

Verify the three new routes exist:

```bash
ls src/app/api/admin/reports/schedules/
ls src/app/api/admin/reports/schedules/\[id\]/
ls src/app/api/admin/reports/scheduler/run/
```
