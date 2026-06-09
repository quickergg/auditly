// src/hooks/__tests__/useCounter.test.ts
import { describe, it, expect } from "vitest";
import { getCounterSteps } from "../useCounter";

describe("getCounterSteps", () => {
  it("returns array of length equal to steps param", () => {
    const steps = getCounterSteps(0, 100, 10);
    expect(steps.length).toBe(10);
  });

  it("first value is 0 when start is 0", () => {
    const steps = getCounterSteps(0, 100, 10);
    expect(steps[0]).toBe(0);
  });

  it("last value equals target", () => {
    const steps = getCounterSteps(0, 100, 10);
    expect(steps[steps.length - 1]).toBe(100);
  });

  it("works with non-zero start", () => {
    const steps = getCounterSteps(50, 100, 5);
    expect(steps[0]).toBe(50);
    expect(steps[steps.length - 1]).toBe(100);
  });

  it("returns [target] when steps is 1", () => {
    const steps = getCounterSteps(0, 42, 1);
    expect(steps).toEqual([42]);
  });

  it("returns empty array when steps is 0", () => {
    const steps = getCounterSteps(0, 42, 0);
    expect(steps).toEqual([]);
  });
});
