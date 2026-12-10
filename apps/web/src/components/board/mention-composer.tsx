'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Textarea } from '@/components/ui/textarea'
import {
  findActiveMention, insertMention, mentionedIds, mentionedPeople, suggestPeople, type MentionPerson
} from '@/lib/mentions'

interface MentionComposerProps {
  value: string
  /** Called with the new text and the ids of the people whose `@Name` is still in it. */
  onChange: (text: string, mentionIds: string[]) => void
  /** Who can be mentioned: staff who can read the board. */
  people: readonly MentionPerson[]
  placeholder?: string
  disabled?: boolean
  className?: string
  /** Tells the parent while the suggestion list is open (so Escape closes the list, not the dialog around it). */
  onMenuOpenChange?: (open: boolean) => void
}

/** A text box in which typing `@` offers the people of the board. Picking one writes `@Name` and remembers the id. */
export function MentionComposer({ value, onChange, people, placeholder, disabled, className, onMenuOpenChange }: MentionComposerProps) {
  const locale = useLocale()
  const t = useTranslations('cardModal')
  const textarea = useRef<HTMLTextAreaElement>(null)
  const pendingCaret = useRef<number | null>(null)
  const [picked, setPicked] = useState<MentionPerson[]>([])
  const [caret, setCaret] = useState(0)
  const [highlighted, setHighlighted] = useState(0)
  // The `@` position of a list the user closed with Escape; it stays closed until the user starts another `@`.
  const [dismissedAt, setDismissedAt] = useState<number | null>(null)

  const active = useMemo(() => findActiveMention(value, caret), [value, caret])
  const suggestions = useMemo(
    () => (active && active.start !== dismissedAt ? suggestPeople(people, active.query, locale, mentionedPeople(value, picked)) : []),
    [active, dismissedAt, people, locale, value, picked]
  )
  const open = suggestions.length > 0

  useEffect(() => { setHighlighted(0) }, [active?.start, active?.query])
  useEffect(() => { if (!active) setDismissedAt(null) }, [active])
  // Text that was cleared or edited away takes its picks with it.
  useEffect(() => {
    const kept = mentionedPeople(value, picked)
    if (kept.length !== picked.length) setPicked(kept)
  }, [value, picked])
  useEffect(() => { onMenuOpenChange?.(open) }, [open, onMenuOpenChange])
  useEffect(() => () => onMenuOpenChange?.(false), [onMenuOpenChange])

  useLayoutEffect(() => {
    if (pendingCaret.current === null || !textarea.current) return
    textarea.current.setSelectionRange(pendingCaret.current, pendingCaret.current)
    setCaret(pendingCaret.current)
    pendingCaret.current = null
  }, [value])

  const change = (text: string, nextCaret: number, nextPicked: MentionPerson[]) => {
    const kept = mentionedPeople(text, nextPicked)
    setPicked(kept)
    setCaret(nextCaret)
    onChange(text, mentionedIds(text, kept))
  }

  const choose = (person: MentionPerson) => {
    if (!active) return
    const inserted = insertMention(value, active, person)
    pendingCaret.current = inserted.caret
    change(inserted.text, inserted.caret, [...picked, person])
    textarea.current?.focus()
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!open) return
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setHighlighted(index => (index + 1) % suggestions.length)
        break
      case 'ArrowUp':
        event.preventDefault()
        setHighlighted(index => (index - 1 + suggestions.length) % suggestions.length)
        break
      case 'Enter':
      case 'Tab':
        event.preventDefault()
        choose(suggestions[highlighted])
        break
      case 'Escape':
        event.preventDefault()
        event.stopPropagation()
        setDismissedAt(active?.start ?? null)
        break
    }
  }

  return (
    <div className="relative">
      <Textarea
        ref={textarea}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        className={className}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls="mention-suggestions"
        onChange={event => change(event.target.value, event.target.selectionStart, picked)}
        onSelect={event => setCaret(event.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
      />
      {open && (
        <ul
          id="mention-suggestions"
          role="listbox"
          aria-label={t('mentionSuggestions')}
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-48 overflow-y-auto rounded-inner border border-hairline bg-popover/90 p-1 text-popover-foreground shadow-raised backdrop-blur-xl"
        >
          {suggestions.map((person, index) => (
            <li
              key={person.id}
              role="option"
              aria-selected={index === highlighted}
              className={`cursor-pointer rounded-md px-2 py-1.5 text-sm ${index === highlighted ? 'bg-glass-hover text-foreground' : 'text-foreground-2'}`}
              // mousedown (not click) so the text box keeps the focus and the caret
              onMouseDown={event => { event.preventDefault(); choose(person) }}
              onMouseEnter={() => setHighlighted(index)}
            >
              {person.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
