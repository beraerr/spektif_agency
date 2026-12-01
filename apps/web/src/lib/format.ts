/**
 * The only place that formats dates, times, numbers and money for the user. Everything takes the active locale
 * ("tr" | "en" | "pl"), so no view ever hard-codes a locale. In components use the `useFormat()` hook, which
 * binds these helpers to the current locale.
 */

export type DateInput = Date | string | number

/** Weeks start on Monday in every supported locale. */
export const WEEK_STARTS_ON = 1

const MS_PER_MINUTE = 60_000
const MS_PER_HOUR = 3_600_000
const MS_PER_DAY = 86_400_000

function toDate(value: DateInput): Date {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Cannot format an invalid date: ${String(value)}`)
  }
  return date
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

export function createFormat(locale: string) {
  const dateFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const dateTimeFormat = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  const timeFormat = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' })
  const monthYearFormat = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' })
  const dayMonthFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
  const dayMonthLongFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' })
  const weekdayLongFormat = new Intl.DateTimeFormat(locale, { weekday: 'long' })
  const longDayFormat = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' })
  const fullDateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'full' })
  const weekdayShortFormat = new Intl.DateTimeFormat(locale, { weekday: 'short' })
  const relativeFormat = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const numberFormat = new Intl.NumberFormat(locale)

  const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)

  return {
    locale,
    /** "1 Dec 2026" */
    date: (value: DateInput) => dateFormat.format(toDate(value)),
    /** "1 Dec 2026, 14:05" */
    dateTime: (value: DateInput) => dateTimeFormat.format(toDate(value)),
    /** "14:05" or "2:05 PM", as the locale writes it. */
    time: (value: DateInput) => timeFormat.format(toDate(value)),
    /** "December 2026" */
    monthYear: (value: DateInput) => monthYearFormat.format(toDate(value)),
    /** "1 Dec" */
    dayMonth: (value: DateInput) => dayMonthFormat.format(toDate(value)),
    /** "1 December" */
    dayMonthLong: (value: DateInput) => dayMonthLongFormat.format(toDate(value)),
    /** The seven weekday names in calendar order (Monday first, see WEEK_STARTS_ON). 1 Jan 2024 is a Monday. */
    weekdayNames: () =>
      Array.from({ length: 7 }, (_, index) => weekdayLongFormat.format(new Date(2024, 0, 1 + index))),
    /** The seven short weekday names ("Mon", ..., "Sun"), same order as weekdayNames(). */
    shortWeekdayNames: () =>
      Array.from({ length: 7 }, (_, index) => weekdayShortFormat.format(new Date(2024, 0, 1 + index))),
    /** "Tuesday, 1 December" */
    longDay: (value: DateInput) => longDayFormat.format(toDate(value)),
    /** "Tuesday, 1 December 2026" */
    fullDate: (value: DateInput) => fullDateFormat.format(toDate(value)),
    number: (value: number) => numberFormat.format(value),
    /** Money in the given ISO 4217 currency, e.g. "€1,499.00" / "1.499,00 €" / "1499,00 €". */
    currency: (amount: number, currency: string, currencyDisplay: 'symbol' | 'code' = 'symbol') =>
      new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay }).format(amount),
    /** "2 hours ago" / "in 3 days", written in the locale's own words; the unit is picked from the distance to `now`. */
    relative: (value: DateInput, now: Date = new Date()) => {
      const diff = toDate(value).getTime() - now.getTime()
      const abs = Math.abs(diff)
      if (abs < MS_PER_MINUTE) return relativeFormat.format(0, 'second')
      if (abs < MS_PER_HOUR) return relativeFormat.format(Math.trunc(diff / MS_PER_MINUTE), 'minute')
      if (abs < MS_PER_DAY) return relativeFormat.format(Math.trunc(diff / MS_PER_HOUR), 'hour')
      if (abs < 7 * MS_PER_DAY) return relativeFormat.format(Math.trunc(diff / MS_PER_DAY), 'day')
      return dateFormat.format(toDate(value))
    },
    /** "Today", "Yesterday" or a long date for older days. */
    dayLabel: (value: DateInput, now: Date = new Date()) => {
      const date = toDate(value)
      const yesterday = new Date(now)
      yesterday.setDate(now.getDate() - 1)
      if (isSameDay(date, now)) return capitalize(relativeFormat.format(0, 'day'))
      if (isSameDay(date, yesterday)) return capitalize(relativeFormat.format(-1, 'day'))
      return longDayFormat.format(date)
    },
    /** Short stamp for lists: the time today, the weekday within a week, otherwise the day and month. */
    listStamp: (value: DateInput, now: Date = new Date()) => {
      const date = toDate(value)
      if (isSameDay(date, now)) return timeFormat.format(date)
      if ((now.getTime() - date.getTime()) / MS_PER_DAY < 6) return weekdayShortFormat.format(date)
      return dayMonthFormat.format(date)
    },
  }
}

export type Format = ReturnType<typeof createFormat>
