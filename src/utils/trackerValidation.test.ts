import { describe, expect, it } from "vitest";
import type { TrackerDefinition, TrackerEntryDraft } from "../types/tracker";
import { validateTracker, validateTrackerEntry } from "./trackerValidation";

const definition = (
  patch: Partial<TrackerDefinition> = {},
): TrackerDefinition => ({
  id: "tracker",
  name: "Water",
  description: null,
  inputType: "number",
  goalRule: "at_least",
  unit: "oz",
  prompt: null,
  targetValue: 64,
  targetMin: null,
  targetMax: null,
  booleanTarget: null,
  ratingMin: 1,
  ratingMax: 5,
  colorKey: "cyan",
  tolerancePercent: 10,
  showStreak: true,
  showInWidget: true,
  isArchived: false,
  sortOrder: 0,
  createdAt: "",
  updatedAt: "",
  ...patch,
});

const draft = (
  patch: Partial<TrackerEntryDraft> = {},
): TrackerEntryDraft => ({
  trackerId: "tracker",
  date: "2026-07-26",
  numericValue: 0,
  booleanValue: null,
  note: "",
  ...patch,
});

describe("tracker validation", () => {
  it("requires a target for goal trackers", () => {
    expect(validateTracker(definition({ targetValue: null })).targetValue).toBeTruthy();
  });

  it("allows a boolean tracker without a numeric target", () => {
    expect(
      validateTracker(
        definition({
          inputType: "boolean",
          goalRule: "equals",
          targetValue: null,
          booleanTarget: false,
        }),
      ),
    ).toEqual({});
  });

  it("rejects an inverted range", () => {
    expect(
      validateTracker(
        definition({
          goalRule: "between",
          targetValue: null,
          targetMin: 10,
          targetMax: 5,
        }),
      ).range,
    ).toBeTruthy();
  });

  it("stores numeric zero as an answer", () => {
    expect(validateTrackerEntry(definition(), draft({ numericValue: 0 }))).toBeNull();
  });

  it("stores boolean false as an answer", () => {
    expect(
      validateTrackerEntry(
        definition({ inputType: "boolean", goalRule: "equals", booleanTarget: true }),
        draft({ numericValue: null, booleanValue: false }),
      ),
    ).toBeNull();
  });

  it("rejects durations above one day", () => {
    expect(
      validateTrackerEntry(
        definition({ inputType: "duration" }),
        draft({ numericValue: 1441 }),
      ),
    ).toMatch(/1,440/);
  });

  it("rejects ratings outside the configured range", () => {
    expect(
      validateTrackerEntry(
        definition({ inputType: "rating", ratingMin: 1, ratingMax: 5 }),
        draft({ numericValue: 6 }),
      ),
    ).toMatch(/outside/);
  });
});
