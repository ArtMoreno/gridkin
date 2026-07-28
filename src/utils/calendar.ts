import {
  addLocalDays,
  compareLocalDates,
  endOfLocalWeek,
  parseLocalDate,
  startOfLocalWeek,
  todayLocal,
} from "./dates";
import type { CalendarWeek, MonthLabel } from "../types/calendar";

export function buildCalendarWeeks<T>(
  startDate: string,
  endDate: string,
  values: Map<string, T>,
): CalendarWeek<T>[] {
  const firstVisibleDate = startOfLocalWeek(startDate);
  const lastVisibleDate = endOfLocalWeek(endDate);
  const today = todayLocal();

  const weeks: CalendarWeek<T>[] = [];

  for (
    let weekStart = firstVisibleDate;
    compareLocalDates(weekStart, lastVisibleDate) <= 0;
    weekStart = addLocalDays(weekStart, 7)
  ) {
    const cells = Array.from({ length: 7 }, (_, index) => {
      const date = addLocalDays(weekStart, index);

      return {
        date,
        value: values.get(date) ?? null,
        isToday: date === today,
        isFuture: compareLocalDates(date, today) > 0,
        isOutsideRange:
          compareLocalDates(date, startDate) < 0 ||
          compareLocalDates(date, endDate) > 0,
      };
    });

    weeks.push({ startDate: weekStart, cells });
  }

  return weeks;
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * Emit a month label for the week whose first in-range day starts a new month.
 * Never repeats the same month on adjacent weeks. In compact mode we thin out
 * labels so they stay readable.
 */
export function buildMonthLabels<T>(
  weeks: CalendarWeek<T>[],
  startDate: string,
  endDate: string,
  compact = false,
): MonthLabel[] {
  const labels: MonthLabel[] = [];
  let lastMonth = -1;

  weeks.forEach((week, weekIndex) => {
    const inRange = week.cells.find(
      (cell) =>
        compareLocalDates(cell.date, startDate) >= 0 &&
        compareLocalDates(cell.date, endDate) <= 0,
    );

    if (!inRange) {
      return;
    }

    const month = parseLocalDate(inRange.date).getMonth();

    if (month !== lastMonth) {
      lastMonth = month;
      // Avoid crowding the very first column; require a little room.
      if (weekIndex === 0 && !inRange.date.endsWith("01")) {
        return;
      }
      labels.push({ weekIndex, label: MONTH_NAMES[month] });
    }
  });

  if (compact) {
    // Keep roughly every other label so 16 columns stay legible.
    return labels.filter((_, index) => index % 2 === 0);
  }

  return labels;
}
