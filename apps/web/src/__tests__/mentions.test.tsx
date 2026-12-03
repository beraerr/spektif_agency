import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { useState } from 'react'
import { MentionComposer } from '@/components/board/mention-composer'
import {
  findActiveMention, insertMention, mentionedIds, mentionedPeople, splitMentions, suggestPeople, type MentionPerson
} from '@/lib/mentions'
import { renderInLocale } from './test-utils'

const ada: MentionPerson = { id: 'u-ada', name: 'Ada Lovelace' }
const alan: MentionPerson = { id: 'u-alan', name: 'Alan Turing' }
const grace: MentionPerson = { id: 'u-grace', name: 'Grace Hopper' }
const PEOPLE = [ada, alan, grace]

afterEach(cleanup)

describe('findActiveMention', () => {
  it('finds the @ word at the caret', () => {
    expect(findActiveMention('hello @al', 9)).toEqual({ start: 6, query: 'al' })
    expect(findActiveMention('@', 1)).toEqual({ start: 0, query: '' })
    expect(findActiveMention('hi @ada and more', 6)).toEqual({ start: 3, query: 'ad' })
  })

  it('ignores an @ inside a word (an e-mail address) and carets outside an @ word', () => {
    expect(findActiveMention('write to ada@example', 20)).toBeNull()
    expect(findActiveMention('@ada said hi', 12)).toBeNull()
    expect(findActiveMention('no mention', 5)).toBeNull()
  })
})

describe('suggestPeople', () => {
  it('matches the name anywhere, case-insensitively, prefix matches first', () => {
    expect(suggestPeople(PEOPLE, 'a', 'en').map(person => person.id)).toEqual(['u-ada', 'u-alan', 'u-grace'])
    expect(suggestPeople(PEOPLE, 'TUR', 'en').map(person => person.id)).toEqual(['u-alan'])
    expect(suggestPeople(PEOPLE, 'zzz', 'en')).toEqual([])
  })

  it('leaves out people who are already mentioned', () => {
    expect(suggestPeople(PEOPLE, 'a', 'en', [ada]).map(person => person.id)).toEqual(['u-alan', 'u-grace'])
  })
})

describe('insertMention', () => {
  it('replaces the typed @query with @Name and a space, and moves the caret behind it', () => {
    const active = findActiveMention('Hi @ad there', 6)
    expect(active).not.toBeNull()
    expect(insertMention('Hi @ad there', active!, ada)).toEqual({ text: 'Hi @Ada Lovelace there', caret: 17 })
  })
})

describe('mentionedIds', () => {
  const text = 'Hi @Ada Lovelace, please check with @Alan Turing.'

  it('keeps the ids whose @Name is still in the text', () => {
    expect(mentionedIds(text, [ada, alan])).toEqual(['u-ada', 'u-alan'])
  })

  it('drops the id when the @Name is deleted or edited', () => {
    expect(mentionedIds('Hi, please check with @Alan Turing.', [ada, alan])).toEqual(['u-alan'])
    expect(mentionedIds('Hi @Ada Lovelac, bye', [ada])).toEqual([])
    expect(mentionedIds('Hi Ada Lovelace', [ada])).toEqual([])
    expect(mentionedIds('', [ada, alan])).toEqual([])
  })

  it('does not count an @Name that is the start of a longer word or inside an e-mail address', () => {
    expect(mentionedIds('@Ada Lovelaces', [ada])).toEqual([])
    expect(mentionedIds('mail@Ada Lovelace', [ada])).toEqual([])
  })

  it('needs one @Name per person when two people share a name', () => {
    const otherAda: MentionPerson = { id: 'u-ada-2', name: 'Ada Lovelace' }
    expect(mentionedPeople('@Ada Lovelace', [ada, otherAda])).toEqual([ada])
    expect(mentionedPeople('@Ada Lovelace and @Ada Lovelace', [ada, otherAda])).toEqual([ada, otherAda])
  })
})

describe('splitMentions', () => {
  it('marks the @Name of mentioned people and leaves the rest plain', () => {
    expect(splitMentions('Hi @Ada Lovelace, see @Bob', ['Ada Lovelace'])).toEqual([
      { text: 'Hi ', mention: false },
      { text: '@Ada Lovelace', mention: true },
      { text: ', see @Bob', mention: false },
    ])
  })

  it('returns the whole text when nobody is mentioned', () => {
    expect(splitMentions('Just text', [])).toEqual([{ text: 'Just text', mention: false }])
    expect(splitMentions('Just text', ['Ada Lovelace'])).toEqual([{ text: 'Just text', mention: false }])
  })

  it('escapes names that contain pattern characters', () => {
    expect(splitMentions('cc @J. (Jo) Smith', ['J. (Jo) Smith'])).toEqual([
      { text: 'cc ', mention: false },
      { text: '@J. (Jo) Smith', mention: true },
    ])
  })
})

describe('MentionComposer', () => {
  /** A parent like the card modal: holds the text and the ids, "sends" them on click. */
  function Harness({ onSend, onMenuOpenChange }: { onSend: (text: string, ids: string[]) => void; onMenuOpenChange?: (open: boolean) => void }) {
    const [text, setText] = useState('')
    const [ids, setIds] = useState<string[]>([])
    return (
      <>
        <MentionComposer
          value={text}
          onChange={(nextText, nextIds) => { setText(nextText); setIds(nextIds) }}
          people={PEOPLE}
          onMenuOpenChange={onMenuOpenChange}
        />
        <button onClick={() => { onSend(text, ids); setText(''); setIds([]) }}>send</button>
      </>
    )
  }

  function type(box: HTMLElement, value: string) {
    fireEvent.change(box, { target: { value, selectionStart: value.length, selectionEnd: value.length } })
  }

  const box = () => screen.getByRole('combobox') as HTMLTextAreaElement

  it('opens the list on @, filters while typing, and inserts the person with the keyboard', () => {
    const onSend = vi.fn()
    renderInLocale('en', <Harness onSend={onSend} />)
    expect(screen.queryByRole('listbox')).toBeNull()

    type(box(), 'Hello @')
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['Ada Lovelace', 'Alan Turing', 'Grace Hopper'])

    type(box(), 'Hello @al')
    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['Alan Turing'])

    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(box().value).toBe('Hello @Alan Turing ')
    expect(screen.queryByRole('listbox')).toBeNull()

    fireEvent.click(screen.getByText('send'))
    expect(onSend).toHaveBeenCalledWith('Hello @Alan Turing ', ['u-alan'])
  })

  it('moves with the arrow keys, wraps around and picks the highlighted person', () => {
    const onSend = vi.fn()
    renderInLocale('en', <Harness onSend={onSend} />)
    type(box(), '@')
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(box(), { key: 'ArrowDown' })
    fireEvent.keyDown(box(), { key: 'ArrowDown' })
    expect(screen.getAllByRole('option')[2].getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(box(), { key: 'ArrowDown' })
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(box(), { key: 'ArrowUp' })
    fireEvent.keyDown(box(), { key: 'Enter' })
    fireEvent.click(screen.getByText('send'))
    expect(onSend).toHaveBeenCalledWith('@Grace Hopper ', ['u-grace'])
  })

  it('picks with the mouse', () => {
    const onSend = vi.fn()
    renderInLocale('en', <Harness onSend={onSend} />)
    type(box(), 'cc @gra')
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Grace Hopper' }))
    fireEvent.click(screen.getByText('send'))
    expect(onSend).toHaveBeenCalledWith('cc @Grace Hopper ', ['u-grace'])
  })

  it('closes the list with Escape without losing the text, and reports it so the dialog stays open', () => {
    const onMenuOpenChange = vi.fn()
    renderInLocale('en', <Harness onSend={vi.fn()} onMenuOpenChange={onMenuOpenChange} />)
    type(box(), '@a')
    expect(onMenuOpenChange).toHaveBeenLastCalledWith(true)
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onMenuOpenChange).toHaveBeenLastCalledWith(false)
    expect(box().value).toBe('@a')
  })

  it('removes the id when the @Name text is deleted before sending', () => {
    const onSend = vi.fn()
    renderInLocale('en', <Harness onSend={onSend} />)
    type(box(), '@ad')
    fireEvent.keyDown(box(), { key: 'Enter' })
    type(box(), '@Ada Lovelace and @al')
    fireEvent.keyDown(box(), { key: 'Enter' })
    expect(box().value).toBe('@Ada Lovelace and @Alan Turing ')
    // The first name is deleted again.
    type(box(), 'and @Alan Turing ')
    fireEvent.click(screen.getByText('send'))
    expect(onSend).toHaveBeenCalledWith('and @Alan Turing ', ['u-alan'])
  })

  it('does not offer a person who is already mentioned in the text', () => {
    renderInLocale('en', <Harness onSend={vi.fn()} />)
    type(box(), '@ad')
    fireEvent.keyDown(box(), { key: 'Enter' })
    type(box(), '@Ada Lovelace @ad')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('sends no ids when nobody was picked, and clears the picks after sending', () => {
    const onSend = vi.fn()
    renderInLocale('en', <Harness onSend={onSend} />)
    type(box(), 'No mentions here')
    fireEvent.click(screen.getByText('send'))
    expect(onSend).toHaveBeenLastCalledWith('No mentions here', [])
    type(box(), '@ad')
    fireEvent.keyDown(box(), { key: 'Enter' })
    fireEvent.click(screen.getByText('send'))
    expect(onSend).toHaveBeenLastCalledWith('@Ada Lovelace ', ['u-ada'])
    type(box(), 'typed @Ada Lovelace by hand')
    fireEvent.click(screen.getByText('send'))
    expect(onSend).toHaveBeenLastCalledWith('typed @Ada Lovelace by hand', [])
  })
})
