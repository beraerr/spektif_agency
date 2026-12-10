'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { MAX_MESSAGE_LENGTH } from '@/lib/chat'

interface MessageComposerProps {
  onSend: (text: string) => void
  onTyping: () => void
}

/** Enter sends, Shift+Enter inserts a line break. */
export function MessageComposer({ onSend, onTyping }: MessageComposerProps) {
  const t = useTranslations('chat')
  const [text, setText] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const tooLong = text.trim().length > MAX_MESSAGE_LENGTH
  const canSend = text.trim() !== '' && !tooLong

  const submit = () => {
    if (!canSend) return
    onSend(text)
    setText('')
    inputRef.current?.focus()
  }

  return (
    <div className="border-t border-hairline p-3">
      <div className="flex items-end gap-2">
        <Textarea
          ref={inputRef}
          value={text}
          rows={1}
          placeholder={t('typeMessage')}
          aria-label={t('typeMessage')}
          className="max-h-40 min-h-[40px] resize-none rounded-2xl"
          onChange={event => {
            setText(event.target.value)
            if (event.target.value !== '') onTyping()
          }}
          onKeyDown={event => {
            // isComposing: Enter confirms an IME candidate, it must not send.
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              submit()
            }
          }}
        />
        <Button type="button" size="icon" className="size-10 shrink-0 rounded-full" onClick={submit} disabled={!canSend} aria-label={t('sendMessage')}>
          <Send />
        </Button>
      </div>
      <p className={`mt-1 text-xs ${tooLong ? 'text-brand-error' : 'text-foreground-3'}`}>
        {tooLong ? t('messageTooLong', { max: MAX_MESSAGE_LENGTH }) : t('sendHint')}
      </p>
    </div>
  )
}
