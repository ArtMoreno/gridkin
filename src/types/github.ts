export type GithubContributionLevel =
  | "NONE"
  | "FIRST_QUARTILE"
  | "SECOND_QUARTILE"
  | "THIRD_QUARTILE"
  | "FOURTH_QUARTILE";

export interface GithubDay {
  date: string;
  contributionCount: number;
  contributionLevel: GithubContributionLevel;
  githubColor: string | null;
  syncedAt: string;
}

export interface GithubSyncDay {
  date: string;
  contributionCount: number;
  contributionLevel: GithubContributionLevel;
  color: string;
  weekday: number;
}

export interface GithubSyncPayload {
  login: string;
  totalContributions: number;
  days: GithubSyncDay[];
}

export type GithubSyncStatus =
  | "idle"
  | "syncing"
  | "success"
  | "offline"
  | "authentication_error"
  | "error";
