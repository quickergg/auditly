import { describe, it, expect, vi, beforeEach } from "vitest";
import { callOmrService, type OmrFile } from "@/lib/omr-client";

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

const fakeResult = {
  detected_student_no: "2023-12345-LQ-0",
  detected_name: "DELA CRUZ JUAN",
  ocr_confidence: 0.87,
  answers: { "1": "A", "2": "B", "3": null },
  bubble_issues: [],
  processing_error: null,
};

beforeEach(() => {
  mockFetch.mockReset();
});

describe("callOmrService", () => {
  it("sends files as multipart and returns sheets array", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ sheets: [fakeResult] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const files: OmrFile[] = [
      { name: "sheet.jpg", buffer: Buffer.from("fake-jpeg"), mimeType: "image/jpeg" },
    ];
    const results = await callOmrService(files);

    expect(results).toHaveLength(1);
    expect(results[0].detected_student_no).toBe("2023-12345-LQ-0");
    expect(results[0].answers["1"]).toBe("A");
    expect(results[0].bubble_issues).toEqual([]);
  });

  it("uses OMR_SERVICE_URL env var when set", async () => {
    process.env.OMR_SERVICE_URL = "http://omr-host:9000";
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ sheets: [] }), { status: 200 })
    );

    await callOmrService([
      { name: "x.jpg", buffer: Buffer.from("x"), mimeType: "image/jpeg" },
    ]);

    expect(mockFetch).toHaveBeenCalledWith(
      "http://omr-host:9000/process",
      expect.objectContaining({ method: "POST" })
    );
    delete process.env.OMR_SERVICE_URL;
  });

  it("throws on non-2xx response", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response("Internal Server Error", { status: 500 })
    );

    await expect(
      callOmrService([{ name: "x.jpg", buffer: Buffer.from("x"), mimeType: "image/jpeg" }])
    ).rejects.toThrow("OMR service error: 500");
  });

  it("returns multiple sheets for multi-page upload", async () => {
    const twoSheets = [fakeResult, { ...fakeResult, detected_student_no: "2023-99999-LQ-0" }];
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ sheets: twoSheets }), { status: 200 })
    );

    const results = await callOmrService([
      { name: "batch.zip", buffer: Buffer.from("zip-bytes"), mimeType: "application/zip" },
    ]);
    expect(results).toHaveLength(2);
  });
});
