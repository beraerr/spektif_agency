import { describe, expect, it } from 'vitest'
import { MESSAGES, TURKISH_ONLY_LETTERS } from './test-utils'

function values(node: unknown, path = ''): Array<[string, string]> {
  if (typeof node === 'string') return [[path, node]]
  if (typeof node !== 'object' || node === null) return []
  return Object.entries(node).flatMap(([key, child]) => values(child, path ? `${path}.${key}` : key))
}

// A language is always named in its own language (its name is Turkish in every locale), so this key is meant to be Turkish.
const AUTONYMS = new Set(['settings.languages.tr'])

describe('message files', () => {
  it.each(['en', 'pl'] as const)('%s contains no Turkish-only letters', locale => {
    const offenders = values(MESSAGES[locale]).filter(([key, value]) => !AUTONYMS.has(key) && TURKISH_ONLY_LETTERS.test(value))
    expect(offenders).toEqual([])
  })
})
