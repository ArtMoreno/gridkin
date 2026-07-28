import type {
  TrackerDefinition,
  TrackerEntry,
  TrackerEntryDraft,
} from "../types/tracker";
import { getDatabase } from "./database";

interface TrackerRow {
  id: string;
  name: string;
  description: string | null;
  input_type: TrackerDefinition["inputType"];
  goal_rule: TrackerDefinition["goalRule"];
  unit: string | null;
  prompt: string | null;
  target_value: number | null;
  target_min: number | null;
  target_max: number | null;
  boolean_target: number | null;
  rating_min: number | null;
  rating_max: number | null;
  color_key: TrackerDefinition["colorKey"];
  tolerance_percent: number;
  show_streak: number;
  show_in_widget: number;
  is_archived: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface EntryRow {
  tracker_id: string;
  date: string;
  numeric_value: number | null;
  boolean_value: number | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

function mapTracker(row: TrackerRow): TrackerDefinition {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    inputType: row.input_type,
    goalRule: row.goal_rule,
    unit: row.unit,
    prompt: row.prompt,
    targetValue: row.target_value,
    targetMin: row.target_min,
    targetMax: row.target_max,
    booleanTarget:
      row.boolean_target === null ? null : row.boolean_target === 1,
    ratingMin: row.rating_min,
    ratingMax: row.rating_max,
    colorKey: row.color_key,
    tolerancePercent: row.tolerance_percent,
    showStreak: row.show_streak === 1,
    showInWidget: row.show_in_widget === 1,
    isArchived: row.is_archived === 1,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapEntry(row: EntryRow): TrackerEntry {
  return {
    trackerId: row.tracker_id,
    date: row.date,
    numericValue: row.numeric_value,
    booleanValue:
      row.boolean_value === null ? null : row.boolean_value === 1,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getTrackers(
  includeArchived = false,
): Promise<TrackerDefinition[]> {
  const db = await getDatabase();
  const rows = await db.select<TrackerRow[]>(
    `SELECT * FROM trackers
     ${includeArchived ? "" : "WHERE is_archived = 0"}
     ORDER BY sort_order ASC, created_at ASC`,
  );
  return rows.map(mapTracker);
}

/** One range query loads entries for every active tracker. */
export async function getTrackerEntries(
  startDate: string,
  endDate: string,
  includeArchived = false,
): Promise<TrackerEntry[]> {
  const db = await getDatabase();
  const rows = await db.select<EntryRow[]>(
    `SELECT e.*
     FROM tracker_entries e
     JOIN trackers t ON t.id = e.tracker_id
     WHERE e.date BETWEEN $1 AND $2
       ${includeArchived ? "" : "AND t.is_archived = 0"}
     ORDER BY e.date ASC`,
    [startDate, endDate],
  );
  return rows.map(mapEntry);
}

export async function trackerHasEntries(id: string): Promise<boolean> {
  const db = await getDatabase();
  const rows = await db.select<{ count: number }[]>(
    "SELECT COUNT(*) AS count FROM tracker_entries WHERE tracker_id = $1",
    [id],
  );
  return (rows[0]?.count ?? 0) > 0;
}

export async function saveTracker(
  tracker: TrackerDefinition,
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO trackers (
      id, name, description, input_type, goal_rule, unit, prompt,
      target_value, target_min, target_max, boolean_target, rating_min,
      rating_max, color_key, tolerance_percent, show_streak,
      show_in_widget, is_archived, sort_order, created_at, updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$20
    )
    ON CONFLICT(id) DO UPDATE SET
      name=excluded.name, description=excluded.description,
      input_type=excluded.input_type, goal_rule=excluded.goal_rule,
      unit=excluded.unit, prompt=excluded.prompt,
      target_value=excluded.target_value, target_min=excluded.target_min,
      target_max=excluded.target_max, boolean_target=excluded.boolean_target,
      rating_min=excluded.rating_min, rating_max=excluded.rating_max,
      color_key=excluded.color_key, tolerance_percent=excluded.tolerance_percent,
      show_streak=excluded.show_streak, show_in_widget=excluded.show_in_widget,
      is_archived=excluded.is_archived, sort_order=excluded.sort_order,
      updated_at=excluded.updated_at`,
    [
      tracker.id,
      tracker.name.trim(),
      tracker.description?.trim() || null,
      tracker.inputType,
      tracker.goalRule,
      tracker.unit?.trim() || null,
      tracker.prompt?.trim() || null,
      tracker.targetValue,
      tracker.targetMin,
      tracker.targetMax,
      tracker.booleanTarget === null ? null : Number(tracker.booleanTarget),
      tracker.ratingMin,
      tracker.ratingMax,
      tracker.colorKey,
      tracker.tolerancePercent,
      Number(tracker.showStreak),
      Number(tracker.showInWidget),
      Number(tracker.isArchived),
      tracker.sortOrder,
      tracker.createdAt || now,
    ],
  );
}

export async function saveTrackerEntry(
  draft: TrackerEntryDraft,
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO tracker_entries (
      tracker_id, date, numeric_value, boolean_value, note, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$6)
    ON CONFLICT(tracker_id, date) DO UPDATE SET
      numeric_value=excluded.numeric_value,
      boolean_value=excluded.boolean_value,
      note=excluded.note,
      updated_at=excluded.updated_at`,
    [
      draft.trackerId,
      draft.date,
      draft.numericValue,
      draft.booleanValue === null ? null : Number(draft.booleanValue),
      draft.note.trim() || null,
      now,
    ],
  );
}

export async function deleteTrackerEntry(
  trackerId: string,
  date: string,
): Promise<void> {
  const db = await getDatabase();
  await db.execute(
    "DELETE FROM tracker_entries WHERE tracker_id = $1 AND date = $2",
    [trackerId, date],
  );
}

export async function archiveTracker(
  id: string,
  archived: boolean,
): Promise<void> {
  const db = await getDatabase();
  await db.execute(
    "UPDATE trackers SET is_archived = $1, updated_at = $2 WHERE id = $3",
    [Number(archived), new Date().toISOString(), id],
  );
}

export async function deleteTracker(id: string): Promise<void> {
  const db = await getDatabase();
  await db.execute("DELETE FROM trackers WHERE id = $1", [id]);
}

export async function reorderTrackers(ids: string[]): Promise<void> {
  const db = await getDatabase();
  for (let index = 0; index < ids.length; index += 1) {
    await db.execute(
      "UPDATE trackers SET sort_order = $1, updated_at = $2 WHERE id = $3",
      [index, new Date().toISOString(), ids[index]],
    );
  }
}
