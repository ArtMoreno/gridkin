import type { ActivityEntry } from "../types/activity";
import type { TrackerDefinition, TrackerEntry } from "../types/tracker";
import { evaluateTrackerEntry } from "./trackerEvaluation";
import { addLocalDays, todayLocal } from "./dates";

/**
 * Consecutive calendar days, ending today or yesterday, with intensity > 0.
 * An explicit intensity-zero entry breaks the streak; an unanswered past day
 * breaks it; an unanswered today does not erase a streak through yesterday.
 */
export function calculateActivityStreak(
  entries: ActivityEntry[],
  today = todayLocal(),
): number {
  const map = new Map(entries.map((entry) => [entry.date, entry]));

  const todayEntry = map.get(today);
  let cursor =
    todayEntry && todayEntry.intensity > 0 ? today : addLocalDays(today, -1);

  let streak = 0;

  while (true) {
    const entry = map.get(cursor);

    if (!entry || entry.intensity === 0) {
      return streak;
    }

    streak += 1;
    cursor = addLocalDays(cursor, -1);
  }
}

/**
 * Consecutive days where the tracker's configured goal was met. For display-only
 * (`none`) trackers this is not a success streak — callers should treat it as an
 * "entry streak" instead (see calculateTrackerEntryStreak).
 */
export function calculateTrackerStreak(
  tracker: TrackerDefinition,
  entries: TrackerEntry[],
  today = todayLocal(),
): number {
  const map = new Map(entries.map((entry) => [entry.trackerId + entry.date, entry]));
  const at = (date: string) => map.get(tracker.id + date) ?? null;

  const isMet = (date: string): boolean => {
    const evaluated = evaluateTrackerEntry(tracker, at(date));
    return evaluated?.completed === true;
  };

  let cursor = isMet(today) ? today : addLocalDays(today, -1);
  let streak = 0;

  while (isMet(cursor)) {
    streak += 1;
    cursor = addLocalDays(cursor, -1);
  }

  return streak;
}

/** Consecutive answered days (any value) for display-only trackers. */
export function calculateTrackerEntryStreak(
  tracker: TrackerDefinition,
  entries: TrackerEntry[],
  today = todayLocal(),
): number {
  const map = new Map(entries.map((entry) => [entry.trackerId + entry.date, entry]));
  const answered = (date: string): boolean => {
    const entry = map.get(tracker.id + date);
    if (!entry) return false;
    return entry.numericValue !== null || entry.booleanValue !== null;
  };

  let cursor = answered(today) ? today : addLocalDays(today, -1);
  let streak = 0;

  while (answered(cursor)) {
    streak += 1;
    cursor = addLocalDays(cursor, -1);
  }

  return streak;
}
