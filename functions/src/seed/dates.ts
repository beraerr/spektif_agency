/**
 * Calendar helpers for the demo seed. Everything is relative to "this week" in
 * the demo agency's time zone, so the data always looks current.
 */

export interface CalendarDay {
  year: number;
  month: number; // 1-12
  day: number;
}

const MONTH_ABBREVIATIONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_PER_WEEK = 7;

interface ZonedParts extends CalendarDay {
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric'
  });
  const values: Record<string, number> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour % 24, // some runtimes report midnight as 24
    minute: values.minute,
    second: values.second
  };
}

/** The calendar day it is at `instant` on the wall clock of `timeZone`. Throws a RangeError for an unknown time zone. */
export function calendarDayIn(instant: Date, timeZone: string): CalendarDay {
  const { year, month, day } = zonedParts(instant, timeZone);
  return { year, month, day };
}

/** "2026-03-09" */
export function formatCalendarDay(day: CalendarDay): string {
  return [String(day.year).padStart(4, '0'), String(day.month).padStart(2, '0'), String(day.day).padStart(2, '0')].join('-');
}

/** Offset (ms) of the time zone from UTC at the given instant. */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const p = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant at which the wall clock in `timeZone` shows the given local time. */
export function zonedTimeToDate(day: CalendarDay, hour: number, minute: number, timeZone: string): Date {
  const wallClockAsUtc = Date.UTC(day.year, day.month - 1, day.day, hour, minute);
  // The offset depends on the result itself near DST changes, so settle in two passes.
  const firstGuess = wallClockAsUtc - zoneOffsetMs(new Date(wallClockAsUtc), timeZone);
  return new Date(wallClockAsUtc - zoneOffsetMs(new Date(firstGuess), timeZone));
}

/** Adds (or subtracts) whole calendar days; month and year overflow is handled by Date. */
export function addDays(day: CalendarDay, days: number): CalendarDay {
  const shifted = new Date(Date.UTC(day.year, day.month - 1, day.day + days));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

/** Monday of the week that contains `now`, as seen from `timeZone`. */
export function mondayOfWeek(now: Date, timeZone: string): CalendarDay {
  const today = zonedParts(now, timeZone);
  const weekday = new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay(); // 0 = Sunday
  const daysSinceMonday = (weekday + 6) % DAYS_PER_WEEK;
  return addDays(today, -daysSinceMonday);
}

/** "Dec 1" */
export function formatMonthDay(day: CalendarDay): string {
  return `${MONTH_ABBREVIATIONS[day.month - 1]} ${day.day}`;
}

/** Monday to Sunday of the week `weekOffset` weeks from the week starting at `thisMonday`: "Dec 1 - Dec 7". */
export function formatWeekRange(thisMonday: CalendarDay, weekOffset: number): string {
  const monday = addDays(thisMonday, weekOffset * DAYS_PER_WEEK);
  return `${formatMonthDay(monday)} - ${formatMonthDay(addDays(monday, DAYS_PER_WEEK - 1))}`;
}
