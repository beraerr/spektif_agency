/**
 * Limits that the Cloud Functions and the web app must agree on.
 * Plain TypeScript only — no Firebase imports.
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

/**
 * Most bytes of uploaded files (`files` records) an organization may hold while the backend runs with
 * DEMO_MODE=true. Uploads beyond it are rejected; the nightly demo reset clears the files again.
 */
export const DEMO_STORAGE_TOTAL_LIMIT_BYTES = 50 * 1024 * 1024;

/** Most bytes of one board-background image (jpg/png/webp). Enforced in Storage rules and the web upload form. */
export const MAX_BOARD_BACKGROUND_BYTES = 10 * 1024 * 1024;

/** Content types a board-background upload may have. */
export const BOARD_BACKGROUND_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
