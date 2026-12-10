/**
 * Usernames are an optional second way to sign in. Each one is unique across the project: the document
 * `usernames/{username}` points at the owner and is written in the same batch/transaction as the user document,
 * so uniqueness is enforced by Firestore itself (creating an existing document fails).
 */
export const USERNAMES_COLLECTION = 'usernames';

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 32;
export const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

/** Usernames are case-insensitive: they are stored and looked up in lower case. */
export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidUsername(value: string): boolean {
  return USERNAME_PATTERN.test(value);
}
