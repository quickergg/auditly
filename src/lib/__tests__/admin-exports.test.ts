import { describe, it, expect } from "vitest";
import { toCsv } from "@/lib/admin/exports/toCsv";

describe("toCsv()", () => {
  it("produces header + data rows joined by newlines", () => {
    const result = toCsv(["Name", "Age"], [["Alice", "30"]]);
    expect(result).toBe("Name,Age\nAlice,30");
  });

  it("wraps fields containing commas in double quotes", () => {
    const result = toCsv(["Title"], [["Hello, World"]]);
    expect(result).toBe('Title\n"Hello, World"');
  });

  it("escapes internal double quotes by doubling them", () => {
    const result = toCsv(["Quote"], [['He said "hi"']]);
    expect(result).toBe('Quote\n"He said ""hi"""');
  });

  it("wraps fields containing newlines in double quotes", () => {
    const result = toCsv(["Text"], [["line1\nline2"]]);
    expect(result).toBe('Text\n"line1\nline2"');
  });

  it("returns only the header row when rows array is empty", () => {
    const result = toCsv(["A", "B"], []);
    expect(result).toBe("A,B");
  });

  it("preserves empty string fields as empty cells (no quotes)", () => {
    const result = toCsv(["A", "B"], [["", "val"]]);
    expect(result).toBe("A,B\n,val");
  });

  it("handles multiple rows", () => {
    const result = toCsv(["X"], [["a"], ["b"], ["c"]]);
    expect(result).toBe("X\na\nb\nc");
  });
});
