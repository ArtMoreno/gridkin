export type TrackerInputType = "boolean" | "number" | "duration" | "rating";

export type TrackerGoalRule =
  | "none"
  | "equals"
  | "at_least"
  | "at_most"
  | "between";

export type TrackerColorKey =
  | "blue"
  | "cyan"
  | "purple"
  | "pink"
  | "red"
  | "yellow"
  | "teal"
  | "gray";

export const TRACKER_COLOR_KEYS: TrackerColorKey[] = [
  "blue",
  "cyan",
  "purple",
  "pink",
  "red",
  "yellow",
  "teal",
  "gray",
];

export interface TrackerDefinition {
  id: string;
  name: string;
  description: string | null;
  inputType: TrackerInputType;
  goalRule: TrackerGoalRule;
  unit: string | null;
  prompt: string | null;
  targetValue: number | null;
  targetMin: number | null;
  targetMax: number | null;
  booleanTarget: boolean | null;
  ratingMin: number | null;
  ratingMax: number | null;
  colorKey: TrackerColorKey;
  tolerancePercent: number;
  showStreak: boolean;
  showInWidget: boolean;
  isArchived: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface TrackerEntry {
  trackerId: string;
  date: string;
  numericValue: number | null;
  booleanValue: boolean | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TrackerEntryDraft {
  trackerId: string;
  date: string;
  numericValue: number | null;
  booleanValue: boolean | null;
  note: string;
}

export type TrackerLevel = 0 | 1 | 2 | 3 | 4;

export interface EvaluatedTrackerEntry {
  level: TrackerLevel;
  completed: boolean | null;
  displayValue: string;
  accessibleDescription: string;
}
