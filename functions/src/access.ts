/** Role and board-access rules shared by the endpoints and the notification code. */

/** Roles that work in the organization; everything else (clients) only sees what is shared with it. */
export const NON_CLIENT_ROLES = ['admin', 'employee', 'accountant'];

export function normalizeRole(role: unknown): string {
  return String(role || '').toLowerCase().trim();
}

/** A stored user (`users/{uid}`) that is active staff: not deleted and not a client. */
export function isActiveStaff(user: FirebaseFirestore.DocumentData): boolean {
  return user.deleted !== true && NON_CLIENT_ROLES.includes(normalizeRole(user.role));
}

/**
 * Whether a user may read a board: active staff of the board's organization, and either an
 * administrator or listed in the board's `members`. Mirrors `assertBoardMember` and the Firestore rule `mayReadBoard`.
 */
export function canReadBoard(user: FirebaseFirestore.DocumentData, userId: string, board: FirebaseFirestore.DocumentData): boolean {
  if (board.deleted === true || !isActiveStaff(user) || user.organizationId !== board.organizationId) return false;
  const members: unknown[] = Array.isArray(board.members) ? board.members : [];
  return normalizeRole(user.role) === 'admin' || members.includes(userId);
}
