'use client'

import { Paperclip } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Chip } from '@/components/ui/chip'
import { GlassCard } from '@/components/ui/glass-card'
import { LinkifiedText } from '@/components/ui/linkified-text'
import { StaggerItem, Stagger } from '@/components/ui/reveal'
import { useFormat } from '@/hooks/use-format'
import { isProjectDone } from '@/lib/client-portal'
import { gradientOf, paletteFor } from '@/lib/palette'
import type { ClientWorkLogEntry } from '@/types/api'

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** The work the agency logged for the client, newest first as the API returns it, as a vertical timeline. */
export function WorkLogTimeline({ entries }: { entries: ClientWorkLogEntry[] }) {
  const t = useTranslations('clientPortal')
  const tStatus = useTranslations('cardStatus')
  const format = useFormat()

  return (
    <Stagger>
      <ol className="relative space-y-4 border-l border-hairline pl-6 sm:pl-8">
        {entries.map((entry) => {
          const pair = paletteFor(entry.cardId)
          const done = isProjectDone(entry)
          return (
            <StaggerItem key={entry.cardId} as="li" className="relative">
              <span
                aria-hidden
                className="absolute -left-[1.9rem] top-5 size-3 rounded-full ring-4 ring-background sm:-left-[2.4rem]"
                style={{ background: gradientOf(pair) }}
              />
              <GlassCard className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="type-h3 min-w-0 break-words text-foreground">{entry.title}</h3>
                  {entry.status || done ? (
                    <Chip tone={done ? 'success' : entry.status === 'planned' ? 'neutral' : 'info'}>
                      {tStatus(done ? 'done' : (entry.status ?? 'in_progress'))}
                    </Chip>
                  ) : null}
                </div>
                <p className="type-small mt-1 text-foreground-3">
                  {entry.boardTitle} · {entry.listTitle}
                  {entry.createdAt ? ` · ${format.date(entry.createdAt)}` : ''}
                </p>
                {entry.description ? (
                  <LinkifiedText text={entry.description} className="type-small mt-3 block text-foreground-2" />
                ) : null}
                {entry.attachments.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-3">
                    {entry.attachments.map((attachment) =>
                      attachment.mimeType.startsWith('image/') ? (
                        <a
                          key={attachment.id}
                          href={attachment.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t('openFullSize', { name: attachment.name })}
                          className={`block size-20 overflow-hidden rounded-inner border border-hairline transition-transform hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:transform-none ${focusRing}`}
                        >
                          <img src={attachment.url} alt={attachment.name} className="h-full w-full object-cover" loading="lazy" />
                        </a>
                      ) : (
                        <a
                          key={attachment.id}
                          href={attachment.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          download={attachment.mimeType === 'link' ? undefined : attachment.name}
                          className={`inline-flex min-h-10 items-center gap-2 rounded-inner border border-hairline px-3 py-2 type-small text-foreground-2 transition-colors hover:bg-glass-hover ${focusRing}`}
                        >
                          <Paperclip className="size-4 shrink-0" aria-hidden />
                          <span className="break-all">{attachment.name}</span>
                        </a>
                      )
                    )}
                  </div>
                ) : null}
              </GlassCard>
            </StaggerItem>
          )
        })}
      </ol>
    </Stagger>
  )
}
