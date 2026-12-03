/**
 * @-mentions in the comment box. The text holds `@Name`; the ids of the mentioned people are kept next to it.
 * Everything here is pure: the box tracks what the user typed, and `mentionedIds` decides which ids are sent.
 */

export interface MentionPerson {
  id: string
  name: string
}

/** The `@query` right before the caret: where it starts and what has been typed after the `@`. */
export interface ActiveMention {
  start: number
  query: string
}

const WHITESPACE = /\s/
const MAX_SUGGESTIONS = 6

/** The `@` word the caret is in (an `@` at the start of the text or after whitespace), or null. */
export function findActiveMention(text: string, caret: number): ActiveMention | null {
  for (let index = caret - 1; index >= 0; index--) {
    const character = text[index]
    if (WHITESPACE.test(character)) return null
    if (character === '@') {
      if (index > 0 && !WHITESPACE.test(text[index - 1])) return null
      return { start: index, query: text.slice(index + 1, caret) }
    }
  }
  return null
}

/** People whose name contains the query (case-insensitive), at most a handful, best matches (prefix) first. */
export function suggestPeople(people: readonly MentionPerson[], query: string, locale: string, mentioned: readonly MentionPerson[] = []): MentionPerson[] {
  const needle = query.toLocaleLowerCase(locale)
  const taken = new Set(mentioned.map(person => person.id))
  return people
    .filter(person => !taken.has(person.id) && person.name.toLocaleLowerCase(locale).includes(needle))
    .sort((a, b) => {
      const aPrefix = a.name.toLocaleLowerCase(locale).startsWith(needle) ? 0 : 1
      const bPrefix = b.name.toLocaleLowerCase(locale).startsWith(needle) ? 0 : 1
      return aPrefix - bPrefix || a.name.localeCompare(b.name, locale)
    })
    .slice(0, MAX_SUGGESTIONS)
}

/** Replaces the typed `@query` with `@Name ` and says where the caret goes. */
export function insertMention(
  text: string,
  active: ActiveMention,
  person: MentionPerson
): { text: string; caret: number } {
  const before = text.slice(0, active.start)
  const after = text.slice(active.start + 1 + active.query.length)
  // One space behind the name, unless the text already continues with whitespace.
  const inserted = `@${person.name}${/^\s/.test(after) ? '' : ' '}`
  const caret = before.length + inserted.length + (/^\s/.test(after) ? 1 : 0)
  return { text: `${before}${inserted}${after}`, caret }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** `@Name` standing as a word of its own: after the start or whitespace, before the end or anything but a letter, digit or `_`. */
function mentionPattern(names: readonly string[]): RegExp {
  const alternatives = [...new Set(names)].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|')
  return new RegExp(`(?<=^|\\s)@(${alternatives})(?![\\p{L}\\p{N}_])`, 'gu')
}

/**
 * The people of `mentions` whose `@Name` is still in the text, in the order they were picked. Two people with the same
 * name need two `@Name` in the text. Deleting (or editing) the text of a mention drops its id.
 */
export function mentionedPeople(text: string, mentions: readonly MentionPerson[]): MentionPerson[] {
  if (mentions.length === 0) return []
  const occurrences = new Map<string, number>()
  for (const match of text.matchAll(mentionPattern(mentions.map(person => person.name)))) {
    occurrences.set(match[1], (occurrences.get(match[1]) ?? 0) + 1)
  }
  const used = new Map<string, number>()
  const kept: MentionPerson[] = []
  for (const person of mentions) {
    const count = used.get(person.name) ?? 0
    if (count < (occurrences.get(person.name) ?? 0)) {
      used.set(person.name, count + 1)
      kept.push(person)
    }
  }
  return kept
}

/** The ids to send with a comment (unique). */
export function mentionedIds(text: string, mentions: readonly MentionPerson[]): string[] {
  return [...new Set(mentionedPeople(text, mentions).map(person => person.id))]
}

export interface TextSegment {
  text: string
  mention: boolean
}

/** Splits a comment into plain text and the `@Name` of the people it mentions (to highlight them). */
export function splitMentions(text: string, names: readonly string[]): TextSegment[] {
  if (names.length === 0) return [{ text, mention: false }]
  const segments: TextSegment[] = []
  let position = 0
  for (const match of text.matchAll(mentionPattern(names))) {
    const start = match.index ?? 0
    if (start > position) segments.push({ text: text.slice(position, start), mention: false })
    segments.push({ text: match[0], mention: true })
    position = start + match[0].length
  }
  if (position < text.length) segments.push({ text: text.slice(position), mention: false })
  return segments.length > 0 ? segments : [{ text, mention: false }]
}
