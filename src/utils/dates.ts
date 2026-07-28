const pad = (value: number): string => String(value).padStart(2, "0");

export function formatLocalDate(date: Date): string {
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join(
    "-",
  );
}

export function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);

  if (!year || !month || !day) {
    throw new Error(`Invalid local date: ${value}`);
  }

  // Noon reduces edge cases around daylight-saving transitions.
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function addLocalDays(value: string, amount: number): string {
  const date = parseLocalDate(value);
  date.setDate(date.getDate() + amount);
  return formatLocalDate(date);
}

export function startOfLocalWeek(value: string): string {
  const date = parseLocalDate(value);
  date.setDate(date.getDate() - date.getDay());
  return formatLocalDate(date);
}

export function endOfLocalWeek(value: string): string {
  return addLocalDays(startOfLocalWeek(value), 6);
}

export function todayLocal(): string {
  return formatLocalDate(new Date());
}

export function getYearRange(today = todayLocal()): {
  startDate: string;
  endDate: string;
} {
  return {
    startDate: addLocalDays(today, -364),
    endDate: today,
  };
}

export function getCompactRange(today = todayLocal()): {
  startDate: string;
  endDate: string;
} {
  const currentWeekStart = startOfLocalWeek(today);

  return {
    startDate: addLocalDays(currentWeekStart, -(15 * 7)),
    endDate: today,
  };
}

export function compareLocalDates(a: string, b: string): number {
  return a.localeCompare(b);
}

export function isFutureDate(value: string): boolean {
  return compareLocalDates(value, todayLocal()) > 0;
}

export function formatReadableDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parseLocalDate(value));
}

/** Long weekday + month name, used inside tooltips. */
export function formatLongDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(parseLocalDate(value));
}
