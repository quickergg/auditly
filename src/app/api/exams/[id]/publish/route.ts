import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { logAudit, AuditAction } from "@/lib/audit";

export const runtime = "nodejs";

async function snapshotSubmittedAttempts(examId: string) {
  return prisma.examAttempt.findMany({
    where: { examId, status: "SUBMITTED" },
    include: { student: true },
  });
}

async function setExamPublishedState(
  examId: string,
  facultyId: string,
  now: Date
): Promise<number> {
  const { count } = await prisma.exam.updateMany({
    where: { id: examId, resultsPublished: false },
    data: { resultsPublished: true, resultsPublishedAt: now, publishedById: facultyId },
  });
  return count;
}

async function sendPublishNotifications(
  snapshot: Awaited<ReturnType<typeof snapshotSubmittedAttempts>>,
  examId: string,
  examTitle: string
): Promise<number> {
  if (snapshot.length === 0) return 0;
  await prisma.notification.createMany({
    data: snapshot.map((a) => ({
      userId: a.student.userId,
      type: "RESULTS_PUBLISHED",
      payload: JSON.stringify({ examTitle, examId, attemptId: a.id }),
    })),
  });
  return snapshot.length;
}

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: true },
  });
  if (!exam) return jsonError("Exam not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const now = new Date();

  // Step 1: snapshot BEFORE state change (clean boundary for notification fanout)
  const snapshot = await snapshotSubmittedAttempts(params.id);

  // Step 2: atomic publish — optimistic lock via updateMany
  const count = await setExamPublishedState(params.id, auth.user.facultyId, now);

  if (count === 0) {
    // Race condition or client retry — idempotent response
    // sendPublishNotifications is NOT called here — no duplicate notifications
    const existing = await prisma.exam.findUnique({
      where: { id: params.id },
      select: { resultsPublishedAt: true },
    });
    return NextResponse.json({
      ok: true,
      status: "already_published",
      publishedAt: existing?.resultsPublishedAt ?? null,
      studentCount: 0,
    });
  }

  // Audit: exam was just published
  logAudit({
    actorId:    auth.user.id,
    actorEmail: auth.user.email,
    actorRole:  auth.user.role,
    action:     AuditAction.RESULT_PUBLISHED,
    entityType: "Exam",
    entityId:   params.id,
    metadata:   { examTitle: exam.title },
  }).catch((err) => console.error("[audit] RESULT_PUBLISHED log failed:", err));

  // Step 3: notify using pre-publish snapshot (exam is now published)
  // No attempts were submitted at publish time — exam is published but no notifications sent.
  // Late submissions after this point will not receive a RESULTS_PUBLISHED notification.
  if (snapshot.length === 0) {
    return NextResponse.json({
      ok: true,
      status: "no_submissions",
      publishedAt: now,
      studentCount: 0,
    });
  }

  let studentCount = 0;
  try {
    studentCount = await sendPublishNotifications(snapshot, params.id, exam.title);
  } catch (err) {
    console.error("[publish] notification fanout failed:", err);
    // Exam is published — notification failure is logged, not surfaced to client
  }

  return NextResponse.json({
    ok: true,
    status: "published",
    publishedAt: now,
    studentCount,
  });
}
