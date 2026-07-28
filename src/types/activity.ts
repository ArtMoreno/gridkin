export type ActivityType = "walk" | "run_jog" | "workout" | "active_day";

export type ActivityIntensity = 0 | 1 | 2 | 3 | 4;

export interface ActivityEntry {
  date: string;
  activityType: ActivityType | null;
  intensity: ActivityIntensity;
  durationMinutes: number | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityDraft {
  date: string;
  activityType: ActivityType | null;
  intensity: ActivityIntensity;
  durationMinutes: number | null;
  note: string;
}

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  walk: "Walk",
  run_jog: "Run / jog",
  workout: "Workout",
  active_day: "Active day",
};

export const INTENSITY_LABELS: Record<ActivityIntensity, string> = {
  0: "None",
  1: "Light",
  2: "Moderate",
  3: "Hard",
  4: "Very hard",
};
