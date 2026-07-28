import type { GithubContributionLevel } from "../types/github";
import type { ActivityIntensity } from "../types/activity";
import type { TrackerColorKey, TrackerLevel } from "../types/tracker";

export function githubLevelClass(level: GithubContributionLevel | null): string {
  switch (level) {
    case "FIRST_QUARTILE":
      return "level-github-1";
    case "SECOND_QUARTILE":
      return "level-github-2";
    case "THIRD_QUARTILE":
      return "level-github-3";
    case "FOURTH_QUARTILE":
      return "level-github-4";
    case "NONE":
    default:
      return "level-github-0";
  }
}

export function activityLevelClass(intensity: ActivityIntensity | null): string {
  return `level-activity-${intensity ?? 0}`;
}

export function trackerLevelClass(
  colorKey: TrackerColorKey,
  level: TrackerLevel,
): string {
  return `tracker-${colorKey}-${level}`;
}
