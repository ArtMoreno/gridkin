import { describe, expect, it } from "vitest";
import { evaluateTrackerEntry } from "./trackerEvaluation";
import type { TrackerDefinition, TrackerEntry } from "../types/tracker";

const tracker = (rule: TrackerDefinition["goalRule"], target = 100): TrackerDefinition => ({
  id: "test", name: "Test", description: null, inputType: "number", goalRule: rule,
  unit: null, prompt: null, targetValue: target, targetMin: 80, targetMax: 120,
  booleanTarget: null, ratingMin: 1, ratingMax: 5, colorKey: "teal", tolerancePercent: 10,
  showStreak: true, showInWidget: true, isArchived: false, sortOrder: 0,
  createdAt: "", updatedAt: "",
});
const entry = (value: number): TrackerEntry => ({ trackerId: "test", date: "2026-07-27", numericValue: value, booleanValue: null, note: null, createdAt: "", updatedAt: "" });

describe("tracker evaluation", () => {
  it("keeps zero as an answered numeric value", () => expect(evaluateTrackerEntry(tracker("at_least"), entry(0))?.displayValue).toBe("0"));
  it("treats all at-most values below the limit as complete", () => {
    expect(evaluateTrackerEntry(tracker("at_most", 2200), entry(1200))?.level).toBe(4);
    expect(evaluateTrackerEntry(tracker("at_most", 2200), entry(2199))?.level).toBe(4);
  });
  it("evaluates a between range", () => {
    expect(evaluateTrackerEntry(tracker("between"), entry(100))?.completed).toBe(true);
    expect(evaluateTrackerEntry(tracker("between"), entry(130))?.completed).toBe(false);
  });
});
