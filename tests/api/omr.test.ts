/**
 * Slice 8B integration tests: OMR upload, status, override, image, confirm.
 */
import { describe, it, beforeAll, expect, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "@/lib/password";
import { jsonReq, clearTestCookies, captureSessionCookie } from "./_helpers";

// Mock file system — no actual disk writes in tests
vi.mock("node:fs/promises", () => ({
  mkdir: vi.fn().mockResolvedValue(undefined),
  writeFile: vi.fn().mockResolvedValue(undefined),
  readFile: vi.fn().mockResolvedValue(Buffer.from("fake-image-bytes")),
}));

// Mock the OMR client — no Python service in tests
vi.mock("@/lib/omr-client", () => ({
  callOmrService: vi.fn(),
}));

import { POST as loginPOST } from "@/app/api/auth/login/route";
import { POST as uploadPOST } from "@/app/api/exams/[id]/omr-upload/route";
import { GET as uploadGET } from "@/app/api/omr-uploads/[id]/route";
import { PATCH as sheetPATCH } from "@/app/api/omr-sheets/[id]/route";
import { GET as imageGET } from "@/app/api/omr-sheets/[id]/image/route";
import { POST as confirmPOST } from "@/app/api/omr-uploads/[id]/confirm/route";
import { callOmrService } from "@/lib/omr-client";

const mockCallOmrService = vi.mocked(callOmrService);

// ── Test state ───────────────────────────────────────────────────────────────
let examId = "";
let uploadId = "";
let sheetId = "";
let studentId = "";
let studentNumber = "";

beforeAll(async () => {
  clearTestCookies();
  const prisma = new PrismaClient();
  const pw = await hashPassword("pass1234");

  // Clean slate for OMR test tables
  await prisma.omrSheet.deleteMany();
  await prisma.omrUpload.deleteMany();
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
    data: {
      label: "2025-2026-omr",
      startsOn: new Date(),
      endsOn: new Date(),
      isActive: true,
    },
  });

  const fUser = await prisma.user.create({
    data: {
      email: "faculty@omr.test",
      passwordHash: pw,
      role: "FACULTY",
      faculty: {
        create: { firstName: "OMR", lastName: "Faculty", employeeId: "EMP-OMR" },
      },
    },
    include: { faculty: true },
  });

  const sUser = await prisma.user.create({
    data: {
      email: "student@omr.test",
      passwordHash: pw,
      role: "STUDENT",
      student: {
        create: {
          firstName: "Test",
          lastName: "Student",
          studentNumber: "2023-12345-LQ-0",
          yearLevel: 3,
        },
      },
    },
    include: { student: true },
  });
  studentId = sUser.student!.id;
  studentNumber = sUser.student!.studentNumber;

  const klass = await prisma.class.create({
    data: {
      name: "OMR Test Class",
      code: "OMR-1",
      facultyId: fUser.faculty!.id,
      academicYearId: year.id,
    },
  });

  await prisma.classEnrollment.create({
    data: { classId: klass.id, studentId },
  });

  const exam = await prisma.exam.create({
    data: {
      classId: klass.id,
      title: "OMR Test Exam",
      totalItems: 3,
      passingPercent: 67,
      status: "PUBLISHED",
    },
  });
  examId = exam.id;

  // 3 questions with correct answer A
  await prisma.question.createMany({
    data: [1, 2, 3].map((n) => ({
      examId: exam.id,
      number: n,
      prompt: `Q${n}`,
      choiceA: "A",
      choiceB: "B",
      choiceC: "C",
      choiceD: "D",
      choiceE: "E",
      correctChoice: "A",
    })),
  });

  await prisma.$disconnect();
});

// ── Tests ────────────────────────────────────────────────────────────────────

describe("Slice 8B — OMR API routes", () => {
  it("faculty logs in", async () => {
    const res = await loginPOST(
      jsonReq("/api/auth/login", "POST", {
        email: "faculty@omr.test",
        password: "pass1234",
      })
    );
    expect(res.status).toBe(200);
    const cookie = captureSessionCookie(res);
    expect(cookie).not.toBe("");
  });

  it("POST /api/exams/[id]/omr-upload — creates OmrUpload + OmrSheet", async () => {
    mockCallOmrService.mockResolvedValueOnce([
      {
        detected_student_no: studentNumber,
        detected_name: "STUDENT TEST",
        ocr_confidence: 0.9,
        answers: { "1": "A", "2": "B", "3": "C" },
        bubble_issues: [],
        processing_error: null,
      },
    ]);

    const formData = new FormData();
    formData.append(
      "files",
      new Blob([Buffer.from("fake-jpeg")], { type: "image/jpeg" }),
      "sheet.jpg"
    );
    const req = new Request(
      `http://localhost/api/exams/${examId}/omr-upload`,
      { method: "POST", body: formData }
    );

    const res = await uploadPOST(req as unknown as import("next/server").NextRequest, {
      params: { id: examId },
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.uploadId).toBeDefined();
    uploadId = body.uploadId;
  });

  it("GET /api/omr-uploads/[id] — returns upload with matched sheets", async () => {
    const res = await uploadGET(
      jsonReq(`/api/omr-uploads/${uploadId}`, "GET"),
      { params: { id: uploadId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.upload.id).toBe(uploadId);
    expect(body.upload.status).toBe("READY");
    expect(body.upload.sheets).toHaveLength(1);

    const sheet = body.upload.sheets[0];
    expect(sheet.matchStatus).toBe("MATCHED");
    expect(sheet.matchedStudentId).toBe(studentId);
    expect(sheet.rawAnswers["1"]).toBe("A");
    sheetId = sheet.id;
  });

  it("PATCH /api/omr-sheets/[id] — faculty fixes Q2 answer from B to A", async () => {
    const res = await sheetPATCH(
      jsonReq(`/api/omr-sheets/${sheetId}`, "PATCH", {
        rawAnswers: { "2": "A" },
      }),
      { params: { id: sheetId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sheet.id).toBe(sheetId);

    // Verify Q2 is now "A" by re-fetching
    const getRes = await uploadGET(
      jsonReq(`/api/omr-uploads/${uploadId}`, "GET"),
      { params: { id: uploadId } }
    );
    const getBody = await getRes.json();
    expect(getBody.upload.sheets[0].rawAnswers["2"]).toBe("A");
  });

  it("GET /api/omr-sheets/[id]/image — returns 200 with content-type", async () => {
    const res = await imageGET(
      jsonReq(`/api/omr-sheets/${sheetId}/image`, "GET"),
      { params: { id: sheetId } }
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBeTruthy();
  });

  it("POST /api/omr-uploads/[id]/confirm — saves ExamAttempt, returns saved=1", async () => {
    const res = await confirmPOST(
      jsonReq(`/api/omr-uploads/${uploadId}/confirm`, "POST", {
        sheetIds: [sheetId],
      }),
      { params: { id: uploadId } }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.saved).toBe(1);
    expect(body.skipped).toHaveLength(0);

    // Verify ExamAttempt was created
    const prisma = new PrismaClient();
    const attempt = await prisma.examAttempt.findUnique({
      where: { examId_studentId: { examId, studentId } },
      include: { answers: true },
    });
    await prisma.$disconnect();

    expect(attempt).not.toBeNull();
    expect(attempt!.status).toBe("SUBMITTED");
    expect(attempt!.answers).toHaveLength(3);
    // Q1=A(correct), Q2=A after patch(correct), Q3=C(wrong) → score 2
    expect(attempt!.score).toBe(2);
  });

  it("POST confirm again — returns 409 upload already confirmed", async () => {
    const res = await confirmPOST(
      jsonReq(`/api/omr-uploads/${uploadId}/confirm`, "POST", {
        sheetIds: [sheetId],
      }),
      { params: { id: uploadId } }
    );
    expect(res.status).toBe(409);
  });

  it("PATCH with empty body — returns 400", async () => {
    const res = await sheetPATCH(
      jsonReq(`/api/omr-sheets/${sheetId}`, "PATCH", {}),
      { params: { id: sheetId } }
    );
    expect(res.status).toBe(400);
  });

  it("GET upload without auth — returns 401", async () => {
    clearTestCookies();
    const res = await uploadGET(
      jsonReq(`/api/omr-uploads/${uploadId}`, "GET"),
      { params: { id: uploadId } }
    );
    expect(res.status).toBe(401);
  });
});
