/**
 * Calendar item vocabulary shared by the Cloud Functions and the web app.
 * No imports on purpose (see `@shared` in apps/web/tsconfig.json).
 */

export const CALENDAR_ITEM_TYPES = ['task', 'note', 'event'] as const;
export type CalendarItemType = typeof CALENDAR_ITEM_TYPES[number];

const CALENDAR_DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar day written as `YYYY-MM-DD` (so `2026-02-30` and `2026-1-5` are rejected). */
export function isCalendarDay(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = CALENDAR_DAY_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
