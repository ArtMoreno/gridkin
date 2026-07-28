import type { GithubDay, GithubSyncDay } from "../types/github";
import { getDatabase } from "./database";

interface GithubRow {
  date: string;
  contribution_count: number;
  contribution_level: GithubDay["contributionLevel"];
  github_color: string | null;
  synced_at: string;
}

export async function getGithubDays(
  startDate: string,
  endDate: string,
): Promise<GithubDay[]> {
  const db = await getDatabase();

  const rows = await db.select<GithubRow[]>(
    `SELECT date, contribution_count, contribution_level, github_color, synced_at
     FROM github_days
     WHERE date BETWEEN $1 AND $2
     ORDER BY date ASC`,
    [startDate, endDate],
  );

  return rows.map((row) => ({
    date: row.date,
    contributionCount: row.contribution_count,
    contributionLevel: row.contribution_level,
    githubColor: row.github_color,
    syncedAt: row.synced_at,
  }));
}

export async function upsertGithubDays(
  days: GithubSyncDay[],
  syncedAt: string,
): Promise<void> {
  if (days.length === 0) return;

  const db = await getDatabase();
  const chunkSize = 75;

  for (let start = 0; start < days.length; start += chunkSize) {
    const chunk = days.slice(start, start + chunkSize);
    const placeholders: string[] = [];
    const values: unknown[] = [];

    chunk.forEach((day, index) => {
      const offset = index * 5;
      placeholders.push(
        `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5})`,
      );
      values.push(
        day.date,
        day.contributionCount,
        day.contributionLevel,
        day.color,
        syncedAt,
      );
    });

    await db.execute(
      `INSERT INTO github_days (
         date, contribution_count, contribution_level, github_color, synced_at
       )
       VALUES ${placeholders.join(", ")}
       ON CONFLICT(date) DO UPDATE SET
         contribution_count = excluded.contribution_count,
         contribution_level = excluded.contribution_level,
         github_color = excluded.github_color,
         synced_at = excluded.synced_at`,
      values,
    );
  }
}

export async function clearGithubDays(): Promise<void> {
  const db = await getDatabase();
  await db.execute("DELETE FROM github_days");
}
