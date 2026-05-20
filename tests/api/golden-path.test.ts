import { describe, it, beforeAll, expect } from "vitest";
import { PrismaClient } from "@prisma/client";
import { jsonReq, captureSessionCookie, clearTestCookies } from "./_helpers";
import { hashPassword } from "@/lib/password";

import { POST as loginPOST } from "@/app/api/auth/login/route";
import { GET as classesGET, POST as classesPOST } from "@/app/api/classes/route";
import { POST as studentsPOST } from "@/app/api/classes/[id]/students/route";
import { POST as examsPOST } from "@/app/api/exams/route";
import { PATCH as examsPATCH } from "@/app/api/exams/[id]/route";
import { POST as questionsPOST } from "@/app/api/exams/[id]/questions/route";
import { POST as attemptsPOST } from "@/app/api/exams/[id]/attempts/route";
import { PUT as answersPUT } from "@/app/api/attempts/[id]/answers/route";
import { POST as submitPOST } from "@/app/api/attempts/[id]/submit/route";

let yearId = "";

beforeAll(async () => {
  const prisma = new PrismaClient();
  await prisma.attemptAnswer.deleteMany();
  await prisma.examAttempt.deleteMany();
  await prisma.question.deleteMany();
  await prisma.exam.deleteMany();
  await prisma.classEnrollment.deleteMany();
  await prisma.class.deleteMany();
  await prisma.academicYear.deleteMany();
  await prisma.facultyProfile.deleteMany();
  await prisma.studentProfile.deleteMany();
  await prisma.user.deleteMany();
  const pw = await hashPassword("password123");
  const year = await prisma.academicYear.create({
    data: { label: "2025-2026", startsOn: new Date(), endsOn: new Date(), isActive: true },
  });
  yearId = year.id;
  await prisma.user.create({
    data: {
      email: "f@test.local", passwordHash: pw, role: "FACULTY",
      faculty: { create: { firstName: "F", lastName: "Test", employeeId: "EMP-X" } },
    },
  });
  await prisma.$disconnect();
});

describe("golden path", () => {
  it("rejects unauthenticated access", async () => {
    clearTestCookies();
    const res = await classesGET();
    expect(res.status).toBe(401);
  });

  it("rejects wrong password", async () => {
    const res = await loginPOST(jsonReq("/api/auth/login", "POST", {
      email: "f@test.local", password: "WRONG",
    }));
    expect(res.status).toBe(401);
  });

  it("login → create class → add student → exam → questions → attempt → submit", async () => {
    const loginRes = await loginPOST(jsonReq("/api/auth/login", "POST", {
      email: "f@test.local", password: "password123",
    }));
    expect(loginRes.status).toBe(200);
    const cookie = captureSessionCookie(loginRes);
    expect(cookie).not.toBe("");

    const classRes = await classesPOST(jsonReq("/api/classes", "POST", {
      name: "Test class", code: "T-1", academicYearId: yearId,
    }, cookie));
    expect(classRes.status).toBe(201);
    const classId: string = (await classRes.json()).class.id;

    const studentRes = await studentsPOST(
      jsonReq(`/api/classes/${classId}/students`, "POST", {
        firstName: "Stu", lastName: "Dent", studentNumber: "S-001",
        yearLevel: 4, email: "s1@test.local", password: "password123",
      }, cookie),
      { params: { id: classId } }
    );
    expect(studentRes.status).toBe(201);
    const studentId: string = (await studentRes.json()).studentId;

    const examRes = await examsPOST(jsonReq("/api/exams", "POST", {
      classId, title: "QE", passingPercent: 75,
    }, cookie));
    expect(examRes.status).toBe(201);
    const examId: string = (await examRes.json()).exam.id;

    const questions = Array.from({ length: 75 }, (_, i) => ({
      number: i + 1,
      prompt: `Q${i + 1}`,
      choiceA: "A", choiceB: "B", choiceC: "C", choiceD: "D", choiceE: "E",
      correctChoice: "A" as const,
    }));
    const qRes = await questionsPOST(
      jsonReq(`/api/exams/${examId}/questions`, "POST", { questions }, cookie),
      { params: { id: examId } }
    );
    expect(qRes.status).toBe(200);

    const pubRes = await examsPATCH(
      jsonReq(`/api/exams/${examId}`, "PATCH", { status: "PUBLISHED" }, cookie),
      { params: { id: examId } }
    );
    expect(pubRes!.status).toBe(200);

    const attRes = await attemptsPOST(
      jsonReq(`/api/exams/${examId}/attempts`, "POST", { studentId }, cookie),
      { params: { id: examId } }
    );
    expect(attRes.status).toBe(201);
    const attemptId: string = (await attRes.json()).attempt.id;

    const prisma = new PrismaClient();
    const qs = await prisma.question.findMany({ where: { examId }, orderBy: { number: "asc" } });
    await prisma.$disconnect();
    const questionIds = qs.map((q) => q.id);

    const answers = questionIds.map((qid, i) => ({
      questionId: qid,
      chosen: (i < 60 ? "A" : "B") as "A" | "B",
    }));
    const ansRes = await answersPUT(
      jsonReq(`/api/attempts/${attemptId}/answers`, "PUT", { answers }, cookie),
      { params: { id: attemptId } }
    );
    expect(ansRes.status).toBe(200);

    const subRes = await submitPOST(
      jsonReq(`/api/attempts/${attemptId}/submit`, "POST", undefined, cookie),
      { params: { id: attemptId } }
    );
    expect(subRes.status).toBe(200);
    const body = await subRes.json();
    expect(body.score).toBe(60);
    expect(body.percent).toBeCloseTo(80, 4);
    expect(body.passed).toBe(true);
  });
});
