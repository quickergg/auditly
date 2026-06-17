import { describe, it, expect } from "vitest";
import { buildPredictions } from "../buildPredictions";
import type { InstitutionTrendsResult, TrendDataPoint } from "@/lib/analytics/types";

function makePoint(
  passRate: number | null,
  avgScore: number | null = null,
  publicationRate: number | null = null,
  activeExamCount = 1,
  year = 2020,
): TrendDataPoint {
  return {
    yearLabel:       `${year}`,
    startsOn:        new Date(`${year}-01-01`),
    examVolume:      activeExamCount,
    activeExamCount,
    passRate,
    avgScore,
    publicationRate,
  };
}

function makeTrends(points: TrendDataPoint[]): InstitutionTrendsResult {
  return {
    dataPoints:    points,
    yearsWithData: points.filter((p) => p.activeExamCount > 0).length,
  };
}

describe("buildPredictions", () => {
  describe("insufficient data → all null", () => {
    it("returns all null for 0 active years", () => {
      const result = buildPredictions(makeTrends([]));
      expect(result.activeYears).toBe(0);
      expect(result.passRateForecast).toBeNull();
      expect(result.avgScoreForecast).toBeNull();
      expect(result.publicationRateForecast).toBeNull();
    });

    it("returns all null for 1 active year", () => {
      const result = buildPredictions(makeTrends([makePoint(70)]));
      expect(result.activeYears).toBe(1);
      expect(result.passRateForecast).toBeNull();
    });

    it("returns all null for 2 active years", () => {
      const result = buildPredictions(makeTrends([makePoint(70), makePoint(75)]));
      expect(result.activeYears).toBe(2);
      expect(result.passRateForecast).toBeNull();
    });

    it("skips inactive data points (activeExamCount === 0)", () => {
      const result = buildPredictions(makeTrends([
        makePoint(70, null, null, 0),
        makePoint(75, null, null, 0),
        makePoint(80, null, null, 0),
      ]));
      expect(result.activeYears).toBe(0);
      expect(result.passRateForecast).toBeNull();
    });
  });

  describe("confidence tiers", () => {
    it("returns low confidence for basis === 3", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60, null, null, 1, 2022),
        makePoint(70, null, null, 1, 2023),
        makePoint(80, null, null, 1, 2024),
      ]));
      expect(result.passRateForecast?.confidence).toBe("low");
      expect(result.passRateForecast?.basis).toBe(3);
    });

    it("returns moderate confidence for basis === 4", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60, null, null, 1, 2021),
        makePoint(65, null, null, 1, 2022),
        makePoint(70, null, null, 1, 2023),
        makePoint(75, null, null, 1, 2024),
      ]));
      expect(result.passRateForecast?.confidence).toBe("moderate");
    });

    it("returns moderate confidence for basis === 5", () => {
      const points = [60, 65, 70, 75, 80].map((r, i) => makePoint(r, null, null, 1, 2020 + i));
      expect(buildPredictions(makeTrends(points)).passRateForecast?.confidence).toBe("moderate");
    });

    it("returns high confidence for basis >= 6", () => {
      const points = [60, 62, 64, 66, 68, 70].map((r, i) => makePoint(r, null, null, 1, 2019 + i));
      expect(buildPredictions(makeTrends(points)).passRateForecast?.confidence).toBe("high");
    });
  });

  describe("projection accuracy", () => {
    it("projects a rising series forward", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60, null, null, 1, 2022),
        makePoint(70, null, null, 1, 2023),
        makePoint(80, null, null, 1, 2024),
      ]));
      expect(result.passRateForecast!.value).toBeGreaterThan(80);
    });

    it("projects a declining series forward", () => {
      const result = buildPredictions(makeTrends([
        makePoint(80, null, null, 1, 2022),
        makePoint(70, null, null, 1, 2023),
        makePoint(60, null, null, 1, 2024),
      ]));
      expect(result.passRateForecast!.value).toBeLessThan(60);
    });

    it("projects a flat series as stable", () => {
      const result = buildPredictions(makeTrends([
        makePoint(70, null, null, 1, 2022),
        makePoint(70, null, null, 1, 2023),
        makePoint(70, null, null, 1, 2024),
      ]));
      expect(result.passRateForecast!.value).toBeCloseTo(70, 1);
    });

    it("clamps ceiling at 100", () => {
      const result = buildPredictions(makeTrends([
        makePoint(94, null, null, 1, 2022),
        makePoint(97, null, null, 1, 2023),
        makePoint(99, null, null, 1, 2024),
      ]));
      expect(result.passRateForecast!.value).toBe(100);
    });

    it("clamps floor at 0", () => {
      const result = buildPredictions(makeTrends([
        makePoint(8, null, null, 1, 2022),
        makePoint(4, null, null, 1, 2023),
        makePoint(1, null, null, 1, 2024),
      ]));
      expect(result.passRateForecast!.value).toBe(0);
    });
  });

  describe("lastObserved", () => {
    it("equals the last active data point value, rounded to 1 decimal", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60, null, null, 1, 2022),
        makePoint(70, null, null, 1, 2023),
        makePoint(77.777, null, null, 1, 2024),
      ]));
      expect(result.passRateForecast!.lastObserved).toBe(77.8);
    });
  });

  describe("independent series", () => {
    it("avgScore basis is lower when some years have null avgScore", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60, null, null, 1, 2021),
        makePoint(70, 65, null, 1, 2022),
        makePoint(80, 70, null, 1, 2023),
        makePoint(85, 75, null, 1, 2024),
      ]));
      expect(result.passRateForecast?.basis).toBe(4);
      expect(result.avgScoreForecast?.basis).toBe(3);
    });

    it("returns null for a metric with only null values even when activeYears >= 3", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60, null, null, 1, 2022),
        makePoint(70, null, null, 1, 2023),
        makePoint(80, null, null, 1, 2024),
      ]));
      expect(result.passRateForecast).not.toBeNull();
      expect(result.avgScoreForecast).toBeNull();
    });

    it("produces a publicationRateForecast when publication rate data exists", () => {
      const result = buildPredictions(makeTrends([
        makePoint(60, null, 70, 1, 2022),
        makePoint(70, null, 75, 1, 2023),
        makePoint(80, null, 80, 1, 2024),
      ]));
      expect(result.publicationRateForecast).not.toBeNull();
      expect(result.publicationRateForecast?.basis).toBe(3);
    });
  });

  describe("activeYears", () => {
    it("counts only data points with activeExamCount > 0", () => {
      const result = buildPredictions(makeTrends([
        makePoint(70, null, null, 1, 2022),
        makePoint(null, null, null, 0, 2023),
        makePoint(80, null, null, 1, 2024),
      ]));
      expect(result.activeYears).toBe(2);
    });
  });
});
