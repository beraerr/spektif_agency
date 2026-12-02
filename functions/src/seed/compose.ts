import { DemoBoard, DemoCalendarDay, DemoCard, DemoClient, DemoDate, DemoStaff, DEMO_TIME_ZONE, VIDEO_LINK_BASE, WeekdayName } from './demo-data';
import { addDays, CalendarDay, formatWeekRange, zonedTimeToDate } from './dates';

const DAYS_PER_WEEK = 7;
const WEEKDAY_INDEX: Record<WeekdayName, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Start (Monday 00:00) of the given week, as an instant in the demo time zone. */
export function weekStart(thisMonday: CalendarDay, week: number): Date {
  return zonedTimeToDate(addDays(thisMonday, week * DAYS_PER_WEEK), 0, 0, DEMO_TIME_ZONE);
}

/** The instant a DemoDate refers to, e.g. "W0 Thu 19:00" = Thursday of the current week at 19:00. */
export function resolveDemoDate(ref: DemoDate, thisMonday: CalendarDay): Date {
  const time = TIME_PATTERN.exec(ref.time);
  if (!time) {
    throw new Error(`Invalid demo time "${ref.time}", expected HH:mm`);
  }
  const day = addDays(thisMonday, ref.week * DAYS_PER_WEEK + WEEKDAY_INDEX[ref.day]);
  return zonedTimeToDate(day, Number(time[1]), Number(time[2]), DEMO_TIME_ZONE);
}

/** The calendar day (`YYYY-MM-DD`) a DemoCalendarDay refers to, e.g. "W1 Tue" = Tuesday of next week. */
export function resolveDemoCalendarDay(ref: DemoCalendarDay, thisMonday: CalendarDay): string {
  const day = addDays(thisMonday, ref.week * DAYS_PER_WEEK + WEEKDAY_INDEX[ref.day]);
  const pad = (value: number, length: number) => String(value).padStart(length, '0');
  return `${pad(day.year, 4)}-${pad(day.month, 2)}-${pad(day.day, 2)}`;
}

const WEEK_RANGE_PLACEHOLDER = '{weekRange}';

/** Card title with `{weekRange}` replaced by the generated "MMM d - MMM d" range of the card's week. */
export function resolveTitle(card: DemoCard, thisMonday: CalendarDay): string {
  if (!card.title.includes(WEEK_RANGE_PLACEHOLDER)) return card.title;
  if (card.week === undefined) {
    throw new Error(`Demo card ${card.id} uses ${WEEK_RANGE_PLACEHOLDER} but has no week`);
  }
  return card.title.replace(WEEK_RANGE_PLACEHOLDER, formatWeekRange(thisMonday, card.week));
}

/**
 * The stored description: the written text, then the demo video link and, last, the live link.
 */
export function composeDescription(card: DemoCard): string {
  const parts = [card.description];
  if (card.video) {
    parts.push(`Video: ${VIDEO_LINK_BASE}${card.video} (demo link)`);
  }
  if (card.liveUrl) {
    parts.push(`Live site: ${card.liveUrl}`);
  }
  return parts.join('\n\n');
}

/**
 * Checks the demo data for internal consistency before anything is deleted or
 * written: unique IDs, known clients, and card members that belong on the board.
 */
export function validateDemoData(boards: DemoBoard[], staff: DemoStaff[], clients: DemoClient[]): void {
  const staffIds = new Set(staff.map(user => user.id));
  const clientIds = new Set(clients.map(client => client.id));
  const cardIds = new Set<string>();
  const boardIds = new Set<string>();

  for (const board of boards) {
    if (boardIds.has(board.id)) throw new Error(`Duplicate demo board id ${board.id}`);
    boardIds.add(board.id);
    const boardMembers = new Set<string>(board.memberIds);
    for (const memberId of board.memberIds) {
      if (!staffIds.has(memberId)) throw new Error(`Board ${board.id} has unknown member ${memberId}`);
    }

    const itemIds = new Set<string>();
    for (const item of board.calendarItems) {
      if (itemIds.has(item.id)) throw new Error(`Duplicate calendar item id ${item.id} on board ${board.id}`);
      itemIds.add(item.id);
      if (!boardMembers.has(item.by)) {
        throw new Error(`Calendar item ${item.id} is created by ${item.by}, who is not on board ${board.id}`);
      }
      if (item.completed === true && item.type !== 'task') {
        throw new Error(`Calendar item ${item.id} is completed but is not a task`);
      }
    }

    const listIds = new Set<string>();
    for (const list of board.lists) {
      if (listIds.has(list.id)) throw new Error(`Duplicate list id ${list.id} on board ${board.id}`);
      listIds.add(list.id);
      if (list.clientId && !clientIds.has(list.clientId)) {
        throw new Error(`List ${list.id} references unknown client ${list.clientId}`);
      }

      for (const card of list.cards) {
        if (cardIds.has(card.id)) throw new Error(`Duplicate demo card id ${card.id}`);
        cardIds.add(card.id);
        for (const memberId of card.memberIds) {
          const isBoardStaff = boardMembers.has(memberId);
          if (!isBoardStaff && !clientIds.has(memberId)) {
            throw new Error(`Card ${card.id} has member ${memberId} who is neither on board ${board.id} nor a client`);
          }
        }
        for (const comment of card.comments ?? []) {
          if (!card.memberIds.includes(comment.by)) {
            throw new Error(`Comment on card ${card.id} is written by ${comment.by}, who is not a member`);
          }
        }
        if (card.images && card.images.length > 0 && !(card.brandClientId ?? list.clientId)) {
          throw new Error(`Card ${card.id} has images but no client brand to draw them with`);
        }
      }
    }
  }
}
