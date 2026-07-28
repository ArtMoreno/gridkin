export type ProviderKey =
  | "apple_health"
  | "strava"
  | "csv"
  | "json"
  | "fitbit"
  | "oura"
  | "whoop";

export type ProviderStatus = "connected" | "imported" | "needs_setup" | "error";

export interface ProviderConnection {
  provider: ProviderKey;
  displayName: string;
  status: ProviderStatus;
  accountLabel: string | null;
  lastSyncAt: string | null;
  metadataJson: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderRecord {
  provider: ProviderKey;
  externalId: string;
  date: string;
  metricType:
    | "steps"
    | "active_energy"
    | "distance"
    | "exercise_minutes"
    | "sleep_minutes"
    | "workout_minutes"
    | "workout_count";
  numericValue: number;
  unit: string;
  activityType: string | null;
  sourceLabel: string | null;
  metadataJson: string | null;
}

export interface ImportPayload {
  source: ProviderKey;
  records: ProviderRecord[];
  importedCount: number;
  dateFrom: string | null;
  dateTo: string | null;
  warnings: string[];
}

export interface ProviderDaySummary {
  date: string;
  providers: ProviderKey[];
  steps: number;
  activeEnergy: number;
  distance: number;
  exerciseMinutes: number;
  sleepMinutes: number;
  workoutMinutes: number;
  workoutCount: number;
  activities: string[];
}
