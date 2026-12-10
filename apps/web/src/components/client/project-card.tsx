'use client'

import { Calendar, Paperclip } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Chip } from '@/components/ui/chip'
import { GlassCard } from '@/components/ui/glass-card'
import { LinkifiedText } from '@/components/ui/linkified-text'
import { useFormat } from '@/hooks/use-format'
import { PROJECT_STAGES, isProjectDone, projectStage } from '@/lib/client-portal'
import { gradientOf, paletteFor } from '@/lib/palette'
import { cn } from '@/lib/utils'
import type { ClientCard } from '@/types/api'

/** A project (a card the client is a member of): palette cover, status, stage steps and the due date. */
export function ProjectCard({ project }: { project: ClientCard }) {
  const t = useTranslations('clientPortal')
  const tStatus = useTranslations('cardStatus')
  const format = useFormat()
  const pair = paletteFor(project.cardId)
  const stage = projectStage(project)
  const reached = stage ? PROJECT_STAGES.indexOf(stage) + 1 : 0
  const done = isProjectDone(project)

  return (
    <GlassCard variant="interactive" className="flex h-full flex-col overflow-hidden">
      <div
        aria-hidden
        className="h-16 shrink-0"
        style={{ backgroundImage: `radial-gradient(120% 140% at 85% 0%, rgba(255,255,255,0.3), transparent 55%), ${gradientOf(pair)}` }}
      />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="type-small truncate text-foreground-3">{project.boardTitle}</p>
            <h3 className="type-h3 mt-0.5 break-words text-foreground">{project.title}</h3>
          </div>
          <Chip tone={done ? 'success' : 'info'} className="shrink-0">
            {project.status || done ? tStatus(done ? 'done' : (project.status ?? 'in_progress')) : project.listTitle}
          </Chip>
        </div>

        {project.description ? (
          <LinkifiedText text={project.description} className="type-small line-clamp-3 block text-foreground-2" />
        ) : null}

        {stage ? (
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={PROJECT_STAGES.length}
            aria-valuenow={reached}
            aria-valuetext={tStatus(stage)}
            aria-label={t('progressLabel', { title: project.title })}
            className="grid grid-cols-3 gap-1.5"
          >
            {PROJECT_STAGES.map((step, index) => (
              <span
                key={step}
                className={cn('h-1.5 rounded-full', index >= reached && 'bg-glass-hover')}
                style={index < reached ? { background: gradientOf(pair, 90) } : undefined}
              />
            ))}
          </div>
        ) : null}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-1 type-small text-foreground-3">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="size-3.5" aria-hidden />
            {project.dueDate ? t('due', { date: format.date(project.dueDate) }) : t('noDue')}
          </span>
          {project.attachmentCount > 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <Paperclip className="size-3.5" aria-hidden />
              {t('attachments', { count: project.attachmentCount })}
            </span>
          ) : null}
        </div>
      </div>
    </GlassCard>
  )
}
