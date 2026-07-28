import type {
  ImportPayload,
  ProviderConnection,
  ProviderDaySummary,
  ProviderKey,
  ProviderRecord,
  ProviderStatus,
} from "../types/integration";
import { getDatabase } from "./database";

interface ConnectionRow {
  provider: ProviderKey;
  display_name: string;
  status: ProviderStatus;
  account_label: string | null;
  last_sync_at: string | null;
  metadata_json: string | null;
  created_at: string;
  updated_at: string;
}

interface RecordRow {
  provider: ProviderKey;
  external_id: string;
  date: string;
  metric_type: ProviderRecord["metricType"];
  numeric_value: number;
  unit: string;
  activity_type: string | null;
  source_label: string | null;
  metadata_json: string | null;
}

function mapConnection(row: ConnectionRow): ProviderConnection {
  return {
    provider: row.provider,
    displayName: row.display_name,
    status: row.status,
    accountLabel: row.account_label,
    lastSyncAt: row.last_sync_at,
    metadataJson: row.metadata_json,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getProviderConnections(): Promise<ProviderConnection[]> {
  const db = await getDatabase();
  const rows = await db.select<ConnectionRow[]>(
    "SELECT * FROM provider_connections ORDER BY display_name",
  );
  return rows.map(mapConnection);
}

export async function saveProviderConnection(input: {
  provider: ProviderKey;
  displayName: string;
  status: ProviderStatus;
  accountLabel?: string | null;
  lastSyncAt?: string | null;
  metadataJson?: string | null;
}): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO provider_connections (
      provider, display_name, status, account_label, last_sync_at,
      metadata_json, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$7)
    ON CONFLICT(provider) DO UPDATE SET
      display_name=excluded.display_name, status=excluded.status,
      account_label=excluded.account_label, last_sync_at=excluded.last_sync_at,
      metadata_json=excluded.metadata_json, updated_at=excluded.updated_at`,
    [
      input.provider,
      input.displayName,
      input.status,
      input.accountLabel ?? null,
      input.lastSyncAt ?? null,
      input.metadataJson ?? null,
      now,
    ],
  );
}

export async function importProviderRecords(
  payload: ImportPayload,
): Promise<number> {
  if (payload.records.length === 0) return 0;
  const db = await getDatabase();
  const now = new Date().toISOString();
  let imported = 0;

  for (const record of payload.records) {
    const result = await db.execute(
      `INSERT INTO provider_records (
        provider, external_id, date, metric_type, numeric_value, unit,
        activity_type, source_label, metadata_json, imported_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT(provider, external_id) DO UPDATE SET
        date=excluded.date, metric_type=excluded.metric_type,
        numeric_value=excluded.numeric_value, unit=excluded.unit,
        activity_type=excluded.activity_type,
        source_label=excluded.source_label,
        metadata_json=excluded.metadata_json,
        imported_at=excluded.imported_at`,
      [
        record.provider,
        record.externalId,
        record.date,
        record.metricType,
        record.numericValue,
        record.unit,
        record.activityType,
        record.sourceLabel,
        record.metadataJson,
        now,
      ],
    );
    imported += result.rowsAffected > 0 ? 1 : 0;
  }
  return imported;
}

export async function getProviderRecords(
  startDate: string,
  endDate: string,
): Promise<ProviderRecord[]> {
  const db = await getDatabase();
  const rows = await db.select<RecordRow[]>(
    `SELECT provider, external_id, date, metric_type, numeric_value, unit,
            activity_type, source_label, metadata_json
     FROM provider_records
     WHERE date BETWEEN $1 AND $2
     ORDER BY date ASC`,
    [startDate, endDate],
  );
  return rows.map((row) => ({
    provider: row.provider,
    externalId: row.external_id,
    date: row.date,
    metricType: row.metric_type,
    numericValue: row.numeric_value,
    unit: row.unit,
    activityType: row.activity_type,
    sourceLabel: row.source_label,
    metadataJson: row.metadata_json,
  }));
}

export function summarizeProviderDays(
  records: ProviderRecord[],
): ProviderDaySummary[] {
  const days = new Map<string, ProviderDaySummary>();
  for (const record of records) {
    const day = days.get(record.date) ?? {
      date: record.date,
      providers: [],
      steps: 0,
      activeEnergy: 0,
      distance: 0,
      exerciseMinutes: 0,
      sleepMinutes: 0,
      workoutMinutes: 0,
      workoutCount: 0,
      activities: [],
    };
    if (!day.providers.includes(record.provider)) day.providers.push(record.provider);
    if (record.activityType && !day.activities.includes(record.activityType))
      day.activities.push(record.activityType);
    if (record.metricType === "steps") day.steps += record.numericValue;
    if (record.metricType === "active_energy")
      day.activeEnergy += record.numericValue;
    if (record.metricType === "distance") day.distance += record.numericValue;
    if (record.metricType === "exercise_minutes")
      day.exerciseMinutes += record.numericValue;
    if (record.metricType === "sleep_minutes")
      day.sleepMinutes += record.numericValue;
    if (record.metricType === "workout_minutes")
      day.workoutMinutes += record.numericValue;
    if (record.metricType === "workout_count")
      day.workoutCount += record.numericValue;
    days.set(record.date, day);
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export async function disconnectProvider(provider: ProviderKey): Promise<void> {
  const db = await getDatabase();
  await db.execute("DELETE FROM provider_connections WHERE provider = $1", [
    provider,
  ]);
}

export async function deleteProviderData(provider: ProviderKey): Promise<void> {
  const db = await getDatabase();
  await db.execute("DELETE FROM provider_records WHERE provider = $1", [
    provider,
  ]);
  await disconnectProvider(provider);
}
