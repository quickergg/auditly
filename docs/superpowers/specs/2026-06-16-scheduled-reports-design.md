# Phase 3.2 — Scheduled Reports Design

## Overview

Scheduled Reports allow admins to create recurring report delivery schedules. On each trigger, the scheduler creates an in-app notification containing a direct download link to the on-demand Report Engine (Phase 3.1). There is no report file storage, no email delivery, and no external queue infrastructure.

---

## Section 1: Data Model

### `ScheduledReport`

```prisma
model ScheduledReport {
  id           String    @id @default(cuid())
  entityType   String    // "exam" | "class" | "student"  — TS const + Zod enforced
  entityId     String    // PK of the target entity
  format       String    // "pdf" | "excel"               — TS const + Zod enforced
  academicYear String?   // optional; forwarded to the report generator
  frequency    String    // "ONCE" | "DAILY" | "WEEKLY" | "MONTHLY" — TS const + Zod enforced
  nextRunAt    DateTime? // null after a ONCE schedule completes
  lastRunAt    DateTime?
  lastError    String?   // cleared on success; set (≤ 500 chars) on failure
  isActive     Boolean   @default(true)
  createdById  String
  createdBy    User      @relation(fields: [createdById], references: [id], onDelete: Cascade)
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  @@index([isActive, nextRunAt])
  @@index([createdById])
  @@index([entityType, entityId])
}
```

**Design decisions:**
- `entityType + entityId` discriminator pair (not `reportType + entityId`) — avoids polymorphic FK confusion, mirrors the `AuditLog` pattern.
- `frequency` is a `String` column (not a Prisma enum) — SQLite + Prisma 5.18 cannot use real enums; app-layer TS const + Zod enforces the allowed values. Same pattern used throughout this codebase.
- `nextRunAt DateTime?` — nullable so ONCE schedules can be set to `null` after completion rather than leaving a stale timestamp.
- `onDelete: Cascade` on `createdBy` — a live job owned by a deleted admin should be cancelled automatically. (Contrast: `AuditLog.actorId` is a raw string with no FK because audit history must survive user deletion.)
- `lastError` stores failure messages for admin observability. It is cleared to `null` on success.
- `updatedAt @updatedAt` — enables cache-invalidation and conflict detection on the management UI layer (Phase 3.2-b).

### `SchedulerLock`

```prisma
model SchedulerLock {
  id       String   @id  // always "scheduled-reports"
  lockedAt DateTime
}
```

A single-row mutex. Prevents concurrent execution bursts when the `instrumentation.ts` poller overlaps with a manual trigger, or across PM2 cluster workers. Lock TTL is 60 seconds — any instance holding the lock for longer than that is considered stale.

### `Notification` (modified)

```prisma
model Notification {
  id        String    @id @default(cuid())
  userId    String
  user      User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  type      String
  payload   String    // JSON-encoded
  dedupeKey String?   @unique  // set by scheduler; null for all other notification types
  readAt    DateTime?
  createdAt DateTime  @default(now())

  @@index([userId, readAt])
}
```

`dedupeKey` is optional so existing notification creation paths require no changes. The scheduler sets it to `${scheduleId}:${originalNextRunAt.toISOString()}` — identifying the specific run slot. This prevents duplicate notifications if a retry succeeds after a partial failure.

### App-layer type constants

```ts
// src/lib/admin/reports/scheduledReports.ts

export const ReportFrequency = {
  ONCE:    "ONCE",
  DAILY:   "DAILY",
  WEEKLY:  "WEEKLY",
  MONTHLY: "MONTHLY",
} as const;
export type ReportFrequency = typeof ReportFrequency[keyof typeof ReportFrequency];

export const VALID_FREQUENCIES = Object.values(ReportFrequency);
```

Zod schema (used by `POST /schedules`):

```ts
export const CreateScheduleSchema = z.object({
  entityType:  z.enum(["exam", "class", "student"]),
  entityId:    z.string().min(1),
  format:      z.enum(["pdf", "excel"]),
  academicYear: z.string().optional(),
  frequency:   z.enum(["ONCE", "DAILY", "WEEKLY", "MONTHLY"]),
  nextRunAt:   z.string().datetime(), // ISO 8601; must be a future date
});
```

---

## Section 2: Due-Checking Logic

The scheduler fetches due schedules with a single Prisma query:

```ts
const due = await prisma.scheduledReport.findMany({
  where:   { isActive: true, nextRunAt: { lte: now } },
  orderBy: { nextRunAt: "asc" }, // oldest-due first — correct priority under backlog
  take:    50,                   // batch cap; prevents catch-up spikes from blocking the loop
});
```

**`take: 50`** — processes at most 50 schedules per poll cycle. Under a backlog, `orderBy: nextRunAt asc` ensures the most overdue schedules are always prioritized. Remaining schedules are picked up on the next poll.

**`computeNextRunAt`** (pure function, no external dependency):

```ts
function computeNextRunAt(frequency: ReportFrequency, from: Date): Date | null {
  const d = new Date(from);
  switch (frequency) {
    case "ONCE":    return null;
    case "DAILY":   d.setDate(d.getDate() + 1);   return d;
    case "WEEKLY":  d.setDate(d.getDate() + 7);   return d;
    case "MONTHLY": d.setMonth(d.getMonth() + 1); return d;
  }
}
```

ONCE returns `null` → triggers `isActive: false` in the update.

---

## Section 3: `processDueScheduledReports()` — Core Function

### Concurrency lock (atomic acquisition)

```ts
const claimed = await prisma.$executeRaw`
  INSERT INTO SchedulerLock (id, lockedAt)
  VALUES ('scheduled-reports', ${now})
  ON CONFLICT(id) DO UPDATE SET lockedAt = excluded.lockedAt
  WHERE SchedulerLock.lockedAt <= datetime('now', '-60 seconds')
`;

if (claimed === 0) return; // another instance holds the lock
```

`$executeRaw` returns affected rows. `0` means the WHERE condition failed (lock is still valid) — the caller exits immediately without processing. This is a single atomic SQL write; it is not TOCTOU-prone.

### Per-schedule processing loop

```ts
for (const schedule of due) {
  try {
    const nextRunAt    = computeNextRunAt(schedule.frequency as ReportFrequency, now);
    const params       = new URLSearchParams({ format: schedule.format, id: schedule.entityId });
    if (schedule.academicYear) params.set("ay", schedule.academicYear);
    const downloadUrl  = `/api/admin/reports/${schedule.entityType}/generate?${params}`;

    // Atomic: advance nextRunAt + create notification in one transaction.
    // Both succeed or neither does. If notification.create throws P2002 (dedupeKey
    // conflict), the catch below swallows it — idempotent by design.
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
    ]).catch((err) => {
      if (err.code !== "P2002") throw err;
      // P2002 = dedupeKey conflict — notification already exists for this run slot.
      // Swallow silently; the schedule update inside the transaction still committed.
      // (Prisma sequential-write transactions: each statement runs independently;
      // $transaction([...]) here uses batching, not a true DB transaction for SQLite.
      // See note below.)
    });

  } catch (err) {
    // Record failure. Do NOT advance nextRunAt — natural retry on next poll.
    await prisma.scheduledReport.update({
      where: { id: schedule.id },
      data: {
        lastError: err instanceof Error ? err.message.slice(0, 500) : "Unknown error",
        updatedAt: now,
      },
    }).catch(() => {});
    console.error(`[scheduler] schedule ${schedule.id} failed:`, err);
  }
}
```

**Three invariants upheld:**
1. **No duplicate notifications** — `dedupeKey` unique constraint + P2002 swallow.
2. **Failure isolation** — one failing schedule does not abort the loop.
3. **Retry on failure** — `nextRunAt` is only advanced on success; a failed schedule remains due and retries on the next poll cycle.

**SQLite `$transaction` note:** Prisma's `$transaction([...])` with an array argument uses a sequential batch (BEGIN → statement1 → statement2 → COMMIT) which IS atomic in SQLite. If statement2 (notification) fails and the error is not P2002, Prisma rolls back statement1 (schedule update) as well. This means a transient failure leaves the schedule un-advanced and it retries naturally.

---

## Section 4: Entry Points

### A: `instrumentation.ts` (production poller)

```ts
// src/instrumentation.ts
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { processDueScheduledReports } = await import(
    "@/lib/admin/reports/scheduler/processDueScheduledReports"
  );

  (async function loop() {
    while (true) {
      try {
        await processDueScheduledReports();
      } catch (err) {
        console.error("[scheduler] unhandled error:", err);
      }
      await new Promise((r) => setTimeout(r, 5 * 60 * 1000));
    }
  })();
}
```

**Design decisions:**
- `NEXT_RUNTIME !== "nodejs"` guard — `instrumentation.ts` runs in both the Node.js and Edge runtimes; the scheduler must only run in Node.js (Prisma is Node-only).
- Dynamic `import()` — prevents Prisma from being pulled into the Edge bundle at module load time.
- Self-scheduling `while (true)` loop instead of `setInterval` — avoids interval stacking if `register()` is called more than once (HMR in dev). Each loop iteration awaits the previous one, so at most one `processDueScheduledReports()` call is in-flight per process at any time.
- `SchedulerLock` handles cross-process deduplication (PM2 cluster, multi-instance serverless).
- Poll interval: 5 minutes. Granularity is intentionally coarse — the finest supported schedule is DAILY.

### B: `POST /api/admin/reports/scheduler/run` (manual trigger)

```ts
// src/app/api/admin/reports/scheduler/run/route.ts
export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { processDueScheduledReports } from "@/lib/admin/reports/scheduler/processDueScheduledReports";

export async function POST() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await processDueScheduledReports();

  return NextResponse.json({ ok: true });
}
```

Three responsibilities only: auth check, delegate, respond. No request body. No query params.

### Prisma singleton prerequisite

`processDueScheduledReports` imports Prisma at the module level. The Prisma client must be a singleton to avoid connection pool exhaustion across loop iterations:

```ts
// src/lib/prisma.ts  (must follow this pattern)
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
```

---

## API Surface

### Phase 3.2 (this implementation)

| Method | Route | Auth | Purpose |
|--------|-------|------|---------|
| `POST` | `/api/admin/reports/scheduler/run` | ADMIN | Manual scheduler trigger |
| `POST` | `/api/admin/reports/schedules` | ADMIN | Create a schedule |
| `DELETE` | `/api/admin/reports/schedules/[id]` | ADMIN | Delete a schedule |

### Phase 3.2-b (deferred — requires scheduler management UI)

| Method | Route | Auth | Purpose |
|--------|-------|------|---------|
| `GET` | `/api/admin/reports/schedules` | ADMIN | List schedules (pagination + filtering) |
| `PATCH` | `/api/admin/reports/schedules/[id]` | ADMIN | Update / deactivate |

GET and PATCH are deferred because they require an admin scheduler management UI that has not been designed yet.

---

## File Map

```
prisma/schema.prisma                                         — add ScheduledReport, SchedulerLock, Notification.dedupeKey

src/lib/admin/reports/
  scheduler/
    processDueScheduledReports.ts                            — core function
    computeNextRunAt.ts                                      — pure helper
  scheduledReports.ts                                        — ReportFrequency const + CreateScheduleSchema

src/instrumentation.ts                                       — poller entry point

src/app/api/admin/reports/
  scheduler/run/route.ts                                     — manual trigger
  schedules/route.ts                                         — POST (create)
  schedules/[id]/route.ts                                    — DELETE
```

---

## What Is Explicitly Out of Scope

- Email delivery or any external SMTP
- Bull, Redis, or any external queue infrastructure
- Report file storage (reports are generated on-demand by the existing Report Engine)
- Scheduler management UI (Phase 3.2-b)
- GET /schedules or PATCH /schedules/[id] (Phase 3.2-b)
- Multi-tenant or per-faculty schedules (admin-only in this phase)
