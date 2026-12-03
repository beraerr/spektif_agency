/**
 * Limits that the Cloud Functions and the web app must agree on. This file has no
 * imports on purpose: the web app imports it directly (see `@shared` in apps/web/tsconfig.json),
 * so the live dashboards apply exactly the limits of the HTTP endpoints they replace.
 */

/** Most boards a staff user gets on the dashboard (`getBoards` and the live boards list). */
export const MAX_BOARDS = 50;

/** Window of the upcoming-deadlines list when the caller does not ask for one, in days. */
export const DEFAULT_DEADLINE_DAYS = 14;

/** Longest window a caller may ask for, in days. */
export const MAX_DEADLINE_DAYS = 90;

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Longest title of a calendar item, in characters (after trimming). */
export const MAX_CALENDAR_ITEM_TITLE_LENGTH = 120;

/** Longest description of a calendar item, in characters. */
export const MAX_CALENDAR_ITEM_DESCRIPTION_LENGTH = 2000;

/** Longest comment excerpt stored on a notification, in characters. */
export const NOTIFICATION_COMMENT_PREVIEW_LENGTH = 140;

/** Most notifications the bell lists (newest first). */
export const NOTIFICATION_LIST_LIMIT = 30;

/** Notifications older than this many days are deleted by the daily reminder run. */
export const NOTIFICATION_RETENTION_DAYS = 60;

/** Most people one comment may mention. */
export const MAX_COMMENT_MENTIONS = 20;
