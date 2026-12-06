import type { CalendarItemType } from '@spektif/shared/calendar'

export { CALENDAR_ITEM_TYPES } from '@spektif/shared/calendar'
export type { CalendarItemType } from '@spektif/shared/calendar'

/** A calendar item of a board (see functions: `calendarItems` collection). `date` is a `YYYY-MM-DD` calendar day. */
export interface CalendarItem {
  id: string
  boardId: string
  title: string
  description: string
  date: string
  type: CalendarItemType
  completed: boolean
  organizationId: string
  createdBy: string
}
