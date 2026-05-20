import { describe, it, beforeAll, expect } from "vitest";
import { PrismaClient } from "@prisma/client";
import { jsonReq, captureSessionCookie, clearTestCookies } from "./_helpers";
import { hashPassword } from "@/lib/password";

import { POST as loginPOST } from "@/app/api/auth/login/route";
import { GET as attemptsGET } from "@/app/api/student/attempts/route";
import { GET as attemptDetailGET } from "@/app/api/student/attempts/[id]/route";
import { GET as notificationsGET } from "@/app/api/student/notifications/route";
import { PATCH as notifPATCH } from "@/app/api/student/notifications/[id]/route";
import {
  POST as feedbackPOST,
  GET as feedbackGET,
} from "@/app/api/attempts/[id]/feedback/route";

// Switch which auditly_session cookie is "active" for next route call.
function setSession(cookieStr: string) {
  clearTestCookies();
  const m = cookieStr.match(/auditly_session=([^;]+)/);
  if (m) (globalThis as typeof globalThis & { __TEST_COOKIES__: Record<string, string> }).__TEST_COOKIES__["auditly_session"] = m[1];
}

let studentCookie = "";
let facultyCookie = "";
let attemptId = "";

beforeAll(async () => {
  const prisma = new PrismaClient();
  const pw = await hashPassword("password123");

  // Full clean-slate for this test suite
  await prisma.attemptAnswer.deleteMany();
  await prisma.attemptFeedback.deleteMany();
  await prisma.examAttempt.deleteMany();
  await prisma.question.deleteMany();
  await prisma.exam.deleteMany();
  await prisma.classEnrollment.deleteMany();
  await prisma.class.deleteMany();
  await prisma.academicYear.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.facultyProfile.deleteMany();
  await prisma.studentProfile.deleteMany();
  await prisma.user.deleteMany();

  const year = await prisma.academicYear.create({
    data: { label: "2025-2026", startsOn: new Date(), endsOn: new Date(), isActive: true },
  });

  const facultyUser = await prisma.user.create({
    data: {
      email: "faculty@student.test",
      passwordHash: pw,
      role: "FACULTY",
      faculty: { create: { firstName: "Test", lastName: "Faculty", employeeId: "EMP-ST" } },
    },
    include: { faculty: true },
  });

  const klass = await prisma.class.create({
    data: {
      name: "Test Class",
      code: "TC-1",
      facultyId: facultyUser.faculty!.id,
      academicYearId: year.id,
    },
  });

  const studentUser = await prisma.user.create({
    data: {
      email: "student@student.test",
      passwordHash: pw,
      role: "STUDENT",
      student: {
        create: {
          firstName: "Test",
          lastName: "Student",
          studentNumber: "S-T001",
          yearLevel: 4,
        },
      },
    },
    include: { student: true },
  });

  await prisma.classEnrollment.create({
    data: { classId: klass.id, studentId: studentUser.student!.id },
  });

  const exam = await prisma.exam.create({
    data: {
      classId: klass.id,
      title: "Student Test Exam",
      passingPercent: 75,
      status: "PUBLISHED",
      totalItems: 5,
    },
  });

  // 5 questions: 3 in "Topic A", 2 in "Topic B"
  const questions = await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      prisma.question.create({
        data: {
          examId: exam.id,
          number: i + 1,
          prompt: `Q${i + 1}`,
          choiceA: "A",
          choiceB: "B",
          choiceC: "C",
          choiceD: "D",
          choiceE: "E",
          correctChoice: "A",
          topic: i < 3 ? "Topic A" : "Topic B",
        },
      })
    )
  );

  // Create a submitted attempt directly (bypassing HTTP for setup speed)
  const attempt = await prisma.examAttempt.create({
    data: { examId: exam.id, studentId: studentUser.student!.id },
  });
  attemptId = attempt.id;

  await prisma.$transaction([
    // 4 correct (chose A = correct), 1 wrong (chose B ≠ A)
    ...questions.map((q, i) =>
      prisma.attemptAnswer.create({
        data: {
          attemptId: attempt.id,
          questionId: q.id,
          chosen: i < 4 ? "A" : "B",
          isCorrect: i < 4,
        },
      })
    ),
    prisma.examAttempt.update({
      where: { id: attempt.id },
      data: {
        score: 4,
        percent: 80,
        passed: true,
        status: "SUBMITTED",
        enteredAt: new Date(),
        enteredByFacultyId: facultyUser.faculty!.id,
      },
    }),
    prisma.notification.create({
      data: {
        userId: studentUser.id,
        type: "RESULT_RELEASED",
        payload: JSON.stringify({
          examTitle: "Student Test Exam",
          examId: exam.id,
          attemptId: attempt.id,
        }),
      },
    }),
  ]);

  await prisma.$disconnect();
});

describe("student portal", () => {
  it("student logs in", async () => {
    clearTestCookies();
    const res = await loginPOST(
      jsonReq("/api/auth/login", "POST", {
        email: "student@student.test",
        password: "password123",
      })
    );
    expect(res.status).toBe(200);
    studentCookie = captureSessionCookie(res);
    expect(studentCookie).not.toBe("");
  });

  it("faculty logs in", async () => {
    clearTestCookies();
    const res = await loginPOST(
      jsonReq("/api/auth/login", "POST", {
        email: "faculty@student.test",
        password: "password123",
      })
    );
    expect(res.status).toBe(200);
    facultyCookie = captureSessionCookie(res);
  });

  it("unauthenticated request to student attempts → 401", async () => {
    clearTestCookies();
    const res = await attemptsGET();
    expect(res.status).toBe(401);
  });

  it("faculty cannot access student attempts list → 403", async () => {
    setSession(facultyCookie);
    const res = await attemptsGET();
    expect(res.status).toBe(403);
  });

  it("student can list their submitted attempts", async () => {
    setSession(studentCookie);
    const res = await attemptsGET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.attempts).toHaveLength(1);
    expect(body.attempts[0].percent).toBeCloseTo(80, 4);
    expect(body.attempts[0].passed).toBe(true);
  });

  it("student can view attempt detail — correctChoice is NOT exposed", async () => {
    setSession(studentCookie);
    const res = await attemptDetailGET(
      jsonReq(`/api/student/attempts/${attemptId}`, "GET", undefined, studentCookie),
      { params: { id: attemptId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.attempt.score).toBe(4);
    expect(body.attempt.percent).toBeCloseTo(80, 4);
    expect(body.attempt.passed).toBe(true);

    // Critical: answer key must NOT be in any answer object
    for (const ans of body.answers) {
      expect(ans).not.toHaveProperty("correctChoice");
    }

    // Topic breakdown present
    expect(body.topicBreakdown).toBeInstanceOf(Array);
    expect(body.topicBreakdown.length).toBeGreaterThan(0);
    const topicNames = body.topicBreakdown.map((t: { topic: string }) => t.topic);
    expect(topicNames).toContain("Topic A");
    expect(topicNames).toContain("Topic B");

    // No feedback yet
    expect(body.feedback).toBeNull();
  });

  it("faculty cannot access student detail via student API → 403", async () => {
    setSession(facultyCookie);
    const res = await attemptDetailGET(
      jsonReq(`/api/student/attempts/${attemptId}`, "GET", undefined, facultyCookie),
      { params: { id: attemptId } }
    );
    expect(res.status).toBe(403);
  });

  it("faculty adds feedback — returns 201", async () => {
    setSession(facultyCookie);
    const res = await feedbackPOST(
      jsonReq(`/api/attempts/${attemptId}/feedback`, "POST", {
        remarks: "Good effort.",
        recommendations: "Review Topic B.",
        remediation: "Practice questions 4–5.",
      }),
      { params: { id: attemptId } }
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.feedback.remarks).toBe("Good effort.");
    expect(body.feedback.recommendations).toBe("Review Topic B.");
  });

  it("faculty updates feedback — idempotent upsert returns 200", async () => {
    setSession(facultyCookie);
    const res = await feedbackPOST(
      jsonReq(`/api/attempts/${attemptId}/feedback`, "POST", {
        remarks: "Updated remarks.",
        recommendations: "Focus on Topic B.",
      }),
      { params: { id: attemptId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.feedback.remarks).toBe("Updated remarks.");
  });

  it("faculty can read back the feedback they saved", async () => {
    setSession(facultyCookie);
    const res = await feedbackGET(
      jsonReq(`/api/attempts/${attemptId}/feedback`, "GET"),
      { params: { id: attemptId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.feedback.remarks).toBe("Updated remarks.");
  });

  it("student sees feedback in attempt detail after it is added", async () => {
    setSession(studentCookie);
    const res = await attemptDetailGET(
      jsonReq(`/api/student/attempts/${attemptId}`, "GET"),
      { params: { id: attemptId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.feedback).not.toBeNull();
    expect(body.feedback.remarks).toBe("Updated remarks.");
    expect(body.feedback).not.toHaveProperty("correctChoice");
  });

  it("student can list notifications — includes RESULT_RELEASED", async () => {
    setSession(studentCookie);
    const res = await notificationsGET();
    expect(res.status).toBe(200);
    const body = await res.json();
    const types = (body.notifications as { type: string }[]).map((n) => n.type);
    expect(types).toContain("RESULT_RELEASED");
    // Feedback notification should also exist (from the two feedback saves above)
    expect(types).toContain("FEEDBACK_ADDED");
    expect(body.unreadCount).toBeGreaterThanOrEqual(1);
  });

  it("student can mark a notification as read", async () => {
    setSession(studentCookie);
    const listRes = await notificationsGET();
    const list = await listRes.json();
    const unread = (list.notifications as { id: string; readAt: string | null }[]).find(
      (n) => !n.readAt
    );
    expect(unread).toBeDefined();

    const patchRes = await notifPATCH(
      jsonReq(`/api/student/notifications/${unread!.id}`, "PATCH"),
      { params: { id: unread!.id } }
    );
    expect(patchRes.status).toBe(200);

    // Verify it's now read
    const afterRes = await notificationsGET();
    const afterList = await afterRes.json();
    const nowRead = (afterList.notifications as { id: string; readAt: string | null }[]).find(
      (n) => n.id === unread!.id
    );
    expect(nowRead?.readAt).not.toBeNull();
  });

  it("mark-as-read is idempotent — calling twice returns 200", async () => {
    setSession(studentCookie);
    const listRes = await notificationsGET();
    const list = await listRes.json();
    const alreadyRead = (list.notifications as { id: string; readAt: string | null }[]).find(
      (n) => !!n.readAt
    );
    expect(alreadyRead).toBeDefined();

    const res = await notifPATCH(
      jsonReq(`/api/student/notifications/${alreadyRead!.id}`, "PATCH"),
      { params: { id: alreadyRead!.id } }
    );
    expect(res.status).toBe(200);
  });
});
