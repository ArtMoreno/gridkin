import { describe, expect, it } from "vitest";
import type { TrackerDefinition, TrackerEntry } from "../types/tracker";
import { calculateTrackerStreak } from "./streaks";

const tracker: TrackerDefinition = {
  id: "water",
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
  ratingMin: null,
  ratingMax: null,
  colorKey: "cyan",
  tolerancePercent: 10,
  showStreak: true,
  showInWidget: true,
  isArchived: false,
  sortOrder: 0,
  createdAt: "",
  updatedAt: "",
};

const entry = (date: string, value: number): TrackerEntry => ({
  trackerId: tracker.id,
  date,
  numericValue: value,
  booleanValue: null,
  note: null,
  createdAt: "",
  updatedAt: "",
});

describe("tracker streaks", () => {
  it("preserves yesterday's streak when today is unanswered", () => {
    expect(
      calculateTrackerStreak(
        tracker,
        [entry("2026-07-25", 70), entry("2026-07-26", 80)],
        "2026-07-27",
      ),
    ).toBe(2);
  });

  it("breaks on a missed goal", () => {
    expect(
      calculateTrackerStreak(
        tracker,
        [
          entry("2026-07-24", 80),
          entry("2026-07-25", 20),
          entry("2026-07-26", 80),
        ],
        "2026-07-27",
      ),
    ).toBe(1);
  });

  it("breaks on an unanswered past day", () => {
    expect(
      calculateTrackerStreak(
        tracker,
        [entry("2026-07-24", 80), entry("2026-07-26", 80)],
        "2026-07-27",
      ),
    ).toBe(1);
  });
});
