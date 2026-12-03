/** Which cards count as deadlines. The deadline list and the reminders both use these rules. */

/** A list counts as "done" only when it is explicitly flagged isDone. */
export function isDoneList(list: FirebaseFirestore.DocumentData | undefined): boolean {
  return list?.isDone === true;
}

/** Archived cards, cards in a done list and cards marked done are never deadlines. */
export function isOpenDeadlineCard(card: FirebaseFirestore.DocumentData, list: FirebaseFirestore.DocumentData | undefined): boolean {
  return card.archived !== true && !isDoneList(list) && card.status !== 'done';
}
