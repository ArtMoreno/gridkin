import type {
  EvaluatedTrackerEntry,
  TrackerDefinition,
  TrackerEntry,
  TrackerLevel,
} from "../types/tracker";

function clampLevel(value: number): TrackerLevel {
  return Math.max(0, Math.min(4, Math.round(value))) as TrackerLevel;
}

function percentageLevel(current: number, target: number): TrackerLevel {
  if (target <= 0) {
    return current > 0 ? 4 : 0;
  }

  const ratio = current / target;

  if (ratio >= 1) return 4;
  if (ratio >= 0.75) return 3;
  if (ratio >= 0.5) return 2;
  if (ratio >= 0.25) return 1;

  return 0;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(
    value,
  );
}

export function formatDuration(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  const hours = Math.floor(rounded / 60);
  const remaining = rounded % 60;

  if (hours === 0) return `${remaining} min`;
  if (remaining === 0) return `${hours} hr`;
  return `${hours} hr ${remaining} min`;
}

function displayValue(tracker: TrackerDefinition, entry: TrackerEntry): string {
  if (tracker.inputType === "boolean") {
    return entry.booleanValue ? "Yes" : "No";
  }

  const value = entry.numericValue ?? 0;

  if (tracker.inputType === "duration") {
    return formatDuration(value);
  }

  const formatted = formatNumber(value);
  return tracker.unit ? `${formatted} ${tracker.unit}` : formatted;
}

export function evaluateTrackerEntry(
  tracker: TrackerDefinition,
  entry: TrackerEntry | null,
): EvaluatedTrackerEntry | null {
  if (!entry) {
    return null;
  }

  // Boolean answers are complete even when the stored value is `false`.
  if (tracker.inputType === "boolean") {
    if (entry.booleanValue === null) {
      return null;
    }

    const actual = entry.booleanValue;
    const desired = tracker.booleanTarget ?? true;
    const completed = actual === desired;
    const shownValue = actual ? "Yes" : "No";

    return {
      level: completed ? 4 : 0,
      completed,
      displayValue: shownValue,
      accessibleDescription: completed
        ? `${tracker.name}: ${shownValue}, goal met`
        : `${tracker.name}: ${shownValue}, goal not met`,
    };
  }

  const value = entry.numericValue;

  // A stored numeric 0 is a real answer; only null means unanswered.
  if (value === null || !Number.isFinite(value)) {
    return null;
  }

  const shownValue = displayValue(tracker, entry);

  if (tracker.goalRule === "none") {
    const min = tracker.ratingMin ?? 1;
    const max = tracker.ratingMax ?? 5;
    const denominator = Math.max(1, max - min);
    const normalized = (value - min) / denominator;

    return {
      level: clampLevel(normalized * 4),
      completed: null,
      displayValue: shownValue,
      accessibleDescription: `${tracker.name}: ${shownValue}`,
    };
  }

  if (tracker.goalRule === "at_least") {
    const target = tracker.targetValue ?? tracker.targetMin ?? 0;
    const completed = value >= target;

    return {
      level: percentageLevel(value, target),
      completed,
      displayValue: shownValue,
      accessibleDescription: completed
        ? `${tracker.name}: ${shownValue}, goal met`
        : `${tracker.name}: ${shownValue}, goal not met`,
    };
  }

  if (tracker.goalRule === "at_most") {
    const target = tracker.targetValue ?? tracker.targetMax ?? 0;
    const tolerance = Math.max(0, tracker.tolerancePercent) / 100;

    let level: TrackerLevel;

    // Every value at or below the limit earns the same completed level.
    if (value <= target) {
      level = 4;
    } else if (value <= target * (1 + tolerance)) {
      level = 3;
    } else if (value <= target * (1 + tolerance * 2)) {
      level = 2;
    } else if (value <= target * (1 + tolerance * 3)) {
      level = 1;
    } else {
      level = 0;
    }

    return {
      level,
      completed: value <= target,
      displayValue: shownValue,
      accessibleDescription:
        value <= target
          ? `${tracker.name}: ${shownValue}, limit met`
          : `${tracker.name}: ${shownValue}, over limit`,
    };
  }

  if (tracker.goalRule === "between") {
    const min = tracker.targetMin ?? 0;
    const max = tracker.targetMax ?? min;
    const completed = value >= min && value <= max;

    let level: TrackerLevel;

    if (completed) {
      level = 4;
    } else if (value < min) {
      level = percentageLevel(value, min);
    } else {
      const tolerance = Math.max(0, tracker.tolerancePercent) / 100;
      const overRatio =
        max === 0 ? Number.POSITIVE_INFINITY : (value - max) / max;

      if (overRatio <= tolerance) level = 3;
      else if (overRatio <= tolerance * 2) level = 2;
      else if (overRatio <= tolerance * 3) level = 1;
      else level = 0;
    }

    return {
      level,
      completed,
      displayValue: shownValue,
      accessibleDescription: completed
        ? `${tracker.name}: ${shownValue}, target range met`
        : `${tracker.name}: ${shownValue}, outside target range`,
    };
  }

  // equals
  const target = tracker.targetValue ?? 0;
  const completed = value === target;

  return {
    level: completed ? 4 : 0,
    completed,
    displayValue: shownValue,
    accessibleDescription: completed
      ? `${tracker.name}: ${shownValue}, target met`
      : `${tracker.name}: ${shownValue}, target not met`,
  };
}
