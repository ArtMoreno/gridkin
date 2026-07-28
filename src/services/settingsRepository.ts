import { getDatabase } from "./database";
import { DEFAULT_SETTINGS, type GridKinSettings } from "../types/settings";

interface SettingRow {
  key: string;
  value: string;
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const db = await getDatabase();
  const rows = await db.select<SettingRow[]>(
    "SELECT key, value FROM settings WHERE key = $1 LIMIT 1",
    [key],
  );

  if (!rows[0]) return fallback;

  try {
    return JSON.parse(rows[0].value) as T;
  } catch {
    return fallback;
  }
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();

  await db.execute(
    `INSERT INTO settings (key, value, updated_at)
     VALUES ($1, $2, $3)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), now],
  );
}

const KEYS = {
  githubLogin: "github_login",
  alwaysOnTop: "always_on_top",
  compactMode: "compact_mode",
  launchAtStartup: "launch_at_startup",
  lastGithubSyncAt: "last_github_sync_at",
  compactTrackerIds: "compact_tracker_ids",
  visibleTrackerLimit: "visible_tracker_limit",
} as const;

export async function loadAllSettings(): Promise<GridKinSettings> {
  const [
    githubLogin,
    alwaysOnTop,
    compactMode,
    launchAtStartup,
    lastGithubSyncAt,
    compactTrackerIds,
    visibleTrackerLimit,
  ] = await Promise.all([
    getSetting(KEYS.githubLogin, DEFAULT_SETTINGS.githubLogin),
    getSetting(KEYS.alwaysOnTop, DEFAULT_SETTINGS.alwaysOnTop),
    getSetting(KEYS.compactMode, DEFAULT_SETTINGS.compactMode),
    getSetting(KEYS.launchAtStartup, DEFAULT_SETTINGS.launchAtStartup),
    getSetting(KEYS.lastGithubSyncAt, DEFAULT_SETTINGS.lastGithubSyncAt),
    getSetting(KEYS.compactTrackerIds, DEFAULT_SETTINGS.compactTrackerIds),
    getSetting(KEYS.visibleTrackerLimit, DEFAULT_SETTINGS.visibleTrackerLimit),
  ]);

  return {
    githubLogin,
    alwaysOnTop,
    compactMode,
    launchAtStartup,
    lastGithubSyncAt,
    compactTrackerIds,
    visibleTrackerLimit,
  };
}

export const SETTING_KEYS = KEYS;
