/**
 * Notification vocabulary shared by the Cloud Functions and the web app.
 * Plain TypeScript only — no Firebase imports.
 */

export const NOTIFICATION_TYPES = [
  'card_member_added',
  'comment_mention',
  'card_comment',
  'client_comment',
  'deadline_tomorrow',
] as const;
export type NotificationType = typeof NOTIFICATION_TYPES[number];

export function isNotificationType(value: unknown): value is NotificationType {
  return typeof value === 'string' && (NOTIFICATION_TYPES as readonly string[]).includes(value);
}
