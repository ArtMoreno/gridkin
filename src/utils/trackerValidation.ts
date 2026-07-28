import type {
  TrackerDefinition,
  TrackerEntryDraft,
} from "../types/tracker";
import { isFutureDate } from "./dates";

export function validateTracker(
  tracker: TrackerDefinition,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = tracker.name.trim();
  if (!name) errors.name = "Name is required.";
  else if (name.length > 40) errors.name = "Name must be 40 characters or less.";
  if ((tracker.description?.length ?? 0) > 160)
    errors.description = "Description must be 160 characters or less.";
  if ((tracker.prompt?.length ?? 0) > 120)
    errors.prompt = "Prompt must be 120 characters or less.";
  if ((tracker.unit?.length ?? 0) > 12)
    errors.unit = "Unit must be 12 characters or less.";
  if (
    tracker.tolerancePercent < 0 ||
    tracker.tolerancePercent > 100
  )
    errors.tolerancePercent = "Tolerance must be between 0 and 100.";

  if (
    tracker.inputType !== "boolean" &&
    ["at_least", "at_most", "equals"].includes(tracker.goalRule) &&
    (tracker.targetValue === null || !Number.isFinite(tracker.targetValue))
  )
    errors.targetValue = "This goal requires a target.";
  if (tracker.goalRule === "between") {
    if (tracker.targetMin === null || tracker.targetMax === null)
      errors.range = "Enter both a minimum and maximum.";
    else if (tracker.targetMin > tracker.targetMax)
      errors.range = "Minimum cannot be greater than maximum.";
  }
  if (
    tracker.inputType === "rating" &&
    ((tracker.ratingMin ?? 1) >= (tracker.ratingMax ?? 5) ||
      (tracker.ratingMax ?? 5) - (tracker.ratingMin ?? 1) > 10)
  )
    errors.rating = "Rating range must increase and contain at most 10 values.";
  if (tracker.inputType === "boolean" && tracker.booleanTarget === null)
    errors.booleanTarget = "Choose the desired Yes or No answer.";
  return errors;
}

export function validateTrackerEntry(
  tracker: TrackerDefinition,
  draft: TrackerEntryDraft,
): string | null {
  if (isFutureDate(draft.date)) return "Future dates cannot be entered.";
  if (draft.note.length > 500) return "Note must be 500 characters or less.";
  if (tracker.inputType === "boolean")
    return draft.booleanValue === null ? "Choose Yes or No." : null;
  const value = draft.numericValue;
  if (value === null || !Number.isFinite(value))
    return "Enter a valid number.";
  if (tracker.inputType === "duration" && (value < 0 || value > 1440))
    return "Duration must be between 0 and 1,440 minutes.";
  if (
    tracker.inputType === "rating" &&
    (value < (tracker.ratingMin ?? 1) || value > (tracker.ratingMax ?? 5))
  )
    return "Rating is outside this tracker’s range.";
  return null;
}
