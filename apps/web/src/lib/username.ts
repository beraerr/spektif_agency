/**
 * Usernames: an optional second way to sign in. The rules mirror the backend (`functions/src/usernames.ts`):
 * lower case, 3-32 characters of a-z, 0-9, ".", "_" and "-".
 */
export const USERNAME_MIN_LENGTH = 3
export const USERNAME_MAX_LENGTH = 32
export const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/

/** Usernames are case-insensitive: they are looked up in lower case. */
export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase()
}

export function isValidUsername(value: string): boolean {
  return USERNAME_PATTERN.test(value)
}

/** The sign-in form takes one field. Anything with an "@" is an e-mail address; usernames cannot contain one. */
export function isEmailIdentifier(identifier: string): boolean {
  return identifier.includes('@')
}
