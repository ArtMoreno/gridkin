import Database from "@tauri-apps/plugin-sql";

let databasePromise: Promise<Database> | null = null;

export function getDatabase(): Promise<Database> {
  if (!databasePromise) {
    databasePromise = Database.load("sqlite:gridkin.db");
  }

  return databasePromise;
}

/**
 * Ordered, idempotent migrations. Every statement is safe to re-run (IF NOT
 * EXISTS), so an interrupted upgrade never corrupts an existing GridKin
 * database. Each migration's version is only recorded after all of its
 * statements succeed.
 */
interface Migration {
  version: number;
  name: string;
  statements: string[];
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "001_initial",
    statements: [
      `CREATE TABLE IF NOT EXISTS activity_entries (
        date TEXT PRIMARY KEY,
        activity_type TEXT,
        intensity INTEGER NOT NULL CHECK (intensity BETWEEN 0 AND 4),
        duration_minutes INTEGER,
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS github_days (
        date TEXT PRIMARY KEY,
        contribution_count INTEGER NOT NULL CHECK (contribution_count >= 0),
        contribution_level TEXT NOT NULL,
        github_color TEXT,
        synced_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_activity_entries_date ON activity_entries(date)`,
      `CREATE INDEX IF NOT EXISTS idx_github_days_date ON github_days(date)`,
    ],
  },
  {
    version: 2,
    name: "002_custom_trackers",
    statements: [
      `CREATE TABLE IF NOT EXISTS trackers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        input_type TEXT NOT NULL CHECK (
          input_type IN ('boolean', 'number', 'duration', 'rating')
        ),
        goal_rule TEXT NOT NULL CHECK (
          goal_rule IN ('none', 'equals', 'at_least', 'at_most', 'between')
        ),
        unit TEXT,
        prompt TEXT,
        target_value REAL,
        target_min REAL,
        target_max REAL,
        boolean_target INTEGER CHECK (boolean_target IS NULL OR boolean_target IN (0, 1)),
        rating_min INTEGER,
        rating_max INTEGER,
        color_key TEXT NOT NULL,
        tolerance_percent REAL NOT NULL DEFAULT 10,
        show_streak INTEGER NOT NULL DEFAULT 1 CHECK (show_streak IN (0, 1)),
        show_in_widget INTEGER NOT NULL DEFAULT 1 CHECK (show_in_widget IN (0, 1)),
        is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS tracker_entries (
        tracker_id TEXT NOT NULL,
        date TEXT NOT NULL,
        numeric_value REAL,
        boolean_value INTEGER CHECK (boolean_value IS NULL OR boolean_value IN (0, 1)),
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (tracker_id, date),
        FOREIGN KEY (tracker_id) REFERENCES trackers(id) ON DELETE CASCADE
      )`,
    ],
  },
  {
    version: 3,
    name: "003_tracker_indexes",
    statements: [
      `CREATE INDEX IF NOT EXISTS idx_trackers_sort_order ON trackers(sort_order)`,
      `CREATE INDEX IF NOT EXISTS idx_tracker_entries_date ON tracker_entries(date)`,
      `CREATE INDEX IF NOT EXISTS idx_tracker_entries_tracker_date ON tracker_entries(tracker_id, date)`,
    ],
  },
  {
    version: 4,
    name: "004_provider_integrations",
    statements: [
      `CREATE TABLE IF NOT EXISTS provider_connections (
        provider TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        status TEXT NOT NULL,
        account_label TEXT,
        last_sync_at TEXT,
        metadata_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS provider_records (
        provider TEXT NOT NULL,
        external_id TEXT NOT NULL,
        date TEXT NOT NULL,
        metric_type TEXT NOT NULL,
        numeric_value REAL NOT NULL,
        unit TEXT NOT NULL,
        activity_type TEXT,
        source_label TEXT,
        metadata_json TEXT,
        imported_at TEXT NOT NULL,
        PRIMARY KEY (provider, external_id)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_provider_records_date
       ON provider_records(date)`,
      `CREATE INDEX IF NOT EXISTS idx_provider_records_provider_date
       ON provider_records(provider, date)`,
    ],
  },
];

let initialized: Promise<void> | null = null;

export function initializeDatabase(): Promise<void> {
  if (!initialized) {
    initialized = runMigrations();
  }
  return initialized;
}

async function runMigrations(): Promise<void> {
  const db = await getDatabase();

  await db.execute("PRAGMA foreign_keys = ON");
  await db.execute("PRAGMA journal_mode = WAL");
  await db.execute(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    )`,
  );

  const applied = await db.select<{ version: number }[]>(
    "SELECT version FROM schema_migrations",
  );
  const appliedVersions = new Set(applied.map((row) => row.version));

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    for (const statement of migration.statements) {
      await db.execute(statement);
    }

    await db.execute(
      "INSERT INTO schema_migrations (version, applied_at) VALUES ($1, $2)",
      [migration.version, new Date().toISOString()],
    );
  }
}
