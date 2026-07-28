import type { ActivityDraft, ActivityEntry } from "../types/activity";
import { getDatabase } from "./database";

interface ActivityRow {
  date: string;
  activity_type: ActivityEntry["activityType"];
  intensity: ActivityEntry["intensity"];
  duration_minutes: number | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

function mapRow(row: ActivityRow): ActivityEntry {
  return {
    date: row.date,
    activityType: row.activity_type,
    intensity: row.intensity,
    durationMinutes: row.duration_minutes,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getActivityEntries(
  startDate: string,
  endDate: string,
): Promise<ActivityEntry[]> {
  const db = await getDatabase();

  const rows = await db.select<ActivityRow[]>(
    `SELECT date, activity_type, intensity, duration_minutes, note, created_at, updated_at
     FROM activity_entries
     WHERE date BETWEEN $1 AND $2
     ORDER BY date ASC`,
    [startDate, endDate],
  );

  return rows.map(mapRow);
}

export async function getActivityEntry(
  date: string,
): Promise<ActivityEntry | null> {
  const db = await getDatabase();

  const rows = await db.select<ActivityRow[]>(
    `SELECT date, activity_type, intensity, duration_minutes, note, created_at, updated_at
     FROM activity_entries
     WHERE date = $1
     LIMIT 1`,
    [date],
  );

  return rows[0] ? mapRow(rows[0]) : null;
}

export async function saveActivityEntry(draft: ActivityDraft): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();

  await db.execute(
    `INSERT INTO activity_entries (
       date, activity_type, intensity, duration_minutes, note, created_at, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $6)
     ON CONFLICT(date) DO UPDATE SET
       activity_type = excluded.activity_type,
       intensity = excluded.intensity,
       duration_minutes = excluded.duration_minutes,
       note = excluded.note,
       updated_at = excluded.updated_at`,
    [
      draft.date,
      draft.intensity === 0 ? null : draft.activityType,
      draft.intensity,
      draft.durationMinutes,
      draft.note.trim() || null,
      now,
    ],
  );
}

export async function deleteActivityEntry(date: string): Promise<void> {
  const db = await getDatabase();
  await db.execute("DELETE FROM activity_entries WHERE date = $1", [date]);
}
