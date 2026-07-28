export interface GridKinSettings {
  githubLogin: string;
  alwaysOnTop: boolean;
  compactMode: boolean;
  launchAtStartup: boolean;
  lastGithubSyncAt: string | null;
  /** Custom tracker ids selected as compact-mode favorites (max 2). */
  compactTrackerIds: string[];
  /** Max custom trackers visible in expanded mode (4 default, up to 6). */
  visibleTrackerLimit: number;
}

export const DEFAULT_SETTINGS: GridKinSettings = {
  githubLogin: "",
  alwaysOnTop: true,
  compactMode: false,
  launchAtStartup: false,
  lastGithubSyncAt: null,
  compactTrackerIds: [],
  visibleTrackerLimit: 4,
};
