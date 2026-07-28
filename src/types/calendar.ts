export interface CalendarCell<T> {
  date: string;
  value: T | null;
  isToday: boolean;
  isFuture: boolean;
  isOutsideRange: boolean;
}

export interface CalendarWeek<T> {
  startDate: string;
  cells: CalendarCell<T>[];
}

export interface MonthLabel {
  weekIndex: number;
  label: string;
}

export type CalendarMode = "year" | "compact";
