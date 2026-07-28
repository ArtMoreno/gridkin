import { describe, expect, it } from "vitest";
import type { ProviderRecord } from "../types/integration";
import { summarizeProviderDays } from "./integrationRepository";

const record = (
  patch: Partial<ProviderRecord> = {},
): ProviderRecord => ({
  provider: "apple_health",
  externalId: "record",
  date: "2026-07-27",
  metricType: "steps",
  numericValue: 1000,
  unit: "count",
  activityType: null,
  sourceLabel: "Apple Health",
  metadataJson: null,
  ...patch,
});

describe("provider daily summaries", () => {
  it("aggregates several records in one range operation", () => {
    const result = summarizeProviderDays([
      record({ externalId: "steps-a", numericValue: 1000 }),
      record({ externalId: "steps-b", numericValue: 500 }),
      record({
        provider: "strava",
        externalId: "workout",
        metricType: "workout_minutes",
        numericValue: 42,
        unit: "min",
        activityType: "Run",
      }),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].steps).toBe(1500);
    expect(result[0].workoutMinutes).toBe(42);
    expect(result[0].providers).toEqual(["apple_health", "strava"]);
    expect(result[0].activities).toEqual(["Run"]);
  });

  it("keeps dates separate", () => {
    expect(
      summarizeProviderDays([
        record(),
        record({ externalId: "next", date: "2026-07-28" }),
      ]),
    ).toHaveLength(2);
  });
});
