import { randomUUID } from 'crypto'
import { isValidUsername, normalizeUsername } from '@/lib/username'

export interface LoginAccount {
  uid: string
  email: string
  deleted: boolean
  isDemo: boolean
}

/** What the username login needs from the outside world; the route wires in Firebase. */
export interface UsernameLoginDeps {
  /** The account that owns the username, or null. */
  findAccountByUsername(username: string): Promise<LoginAccount | null>
  /** Checks the password with Firebase Auth. Resolves false for wrong credentials, throws on any other failure. */
  verifyPassword(email: string, password: string): Promise<boolean>
  createCustomToken(uid: string): Promise<string>
}

export type UsernameLoginResult = { ok: true; customToken: string } | { ok: false }

/**
 * Signs in with a username and a password. It answers with one single failure for every reason a sign-in can
 * fail (malformed or unknown username, deleted or demo account, wrong password), so the answer never tells
 * whether a username exists. For an unknown username the password is still checked against a throw-away address,
 * so the two cases also take about the same time.
 *
 * Demo accounts are refused here and have random passwords anyway: they can only be entered through `/demo`.
 */
export async function loginWithUsername(
  deps: UsernameLoginDeps,
  usernameInput: string,
  password: string
): Promise<UsernameLoginResult> {
  const username = normalizeUsername(usernameInput)
  const account = isValidUsername(username) ? await deps.findAccountByUsername(username) : null

  if (!account || account.deleted || account.isDemo) {
    await deps.verifyPassword(`${randomUUID()}@unknown.invalid`, password)
    return { ok: false }
  }
  if (!(await deps.verifyPassword(account.email, password))) {
    return { ok: false }
  }
  return { ok: true, customToken: await deps.createCustomToken(account.uid) }
}
