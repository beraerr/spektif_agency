'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { EmptyState } from '@/components/brand/empty-state'
import { ClientCardSheet } from '@/components/client/client-card-sheet'
import { ProjectCard } from '@/components/client/project-card'
import { PageHeader } from '@/components/shell/page-header'
import { GlassCard } from '@/components/ui/glass-card'
import { Stagger, StaggerItem } from '@/components/ui/reveal'
import { useClientPortalData } from '@/hooks/use-client-portal-data'
import { loginPath } from '@/lib/routes'
import { useRouter } from '@/lib/navigation'
import type { ClientCard } from '@/types/api'

export default function ClientProjectsPage() {
  const { status } = useSession()
  const router = useRouter()
  const tPortal = useTranslations('clientPortal')
  const tCommon = useTranslations('common')
  const { projects, loading } = useClientPortalData()
  const [open, setOpen] = useState<ClientCard | null>(null)

  useEffect(() => {
    if (status === 'unauthenticated') router.push(loginPath())
  }, [status, router])

  if (status === 'loading' || loading) {
    return <p role="status" className="type-small p-8 text-center text-foreground-3">{tCommon('loading')}</p>
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-3 pb-16 pt-2 sm:px-6">
      <PageHeader title={tPortal('nav.projects')} />
      {projects.length === 0 ? (
        <GlassCard>
          <EmptyState illustration="boards" title={tPortal('projectsEmpty')} description={tPortal('projectsEmptyHint')} />
        </GlassCard>
      ) : (
        <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <StaggerItem key={project.cardId}>
              <button
                type="button"
                className="h-full w-full rounded-card text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setOpen(project)}
              >
                <ProjectCard project={project} />
              </button>
            </StaggerItem>
          ))}
        </Stagger>
      )}
      <ClientCardSheet
        project={open}
        open={open !== null}
        onOpenChange={(next) => { if (!next) setOpen(null) }}
      />
    </div>
  )
}
