'use client'

import { useEffect, useState } from 'react'
import { onSnapshot } from 'firebase/firestore'
import { Calendar, CheckSquare, Loader2, Paperclip } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { PersonAvatar } from '@/components/brand/person-avatar'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useFormat } from '@/hooks/use-format'
import { useErrorMessage } from '@/hooks/use-error-message'
import { apiClient } from '@/lib/api'
import { waitForFirebaseUser } from '@/lib/firebase'
import { trackFirestoreListener } from '@/lib/chat'
import { clientVisibleCommentsQuery, parseComment, parseDocuments } from '@/lib/board-realtime'
import type { ClientCard, ClientCardDetail } from '@/types/api'
import type { Comment } from '@/types/board'

interface ClientCardSheetProps {
  project: ClientCard | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** Read-only card sheet for the client portal: details, live client-visible comments, composer. */
export function ClientCardSheet({ project, open, onOpenChange }: ClientCardSheetProps) {
  const t = useTranslations('clientPortal.card')
  const tStatus = useTranslations('cardStatus')
  const tCommon = useTranslations('common')
  const format = useFormat()
  const errorMessage = useErrorMessage()
  const [detail, setDetail] = useState<ClientCardDetail | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [comments, setComments] = useState<Comment[]>([])
  const [commentsFailed, setCommentsFailed] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!open || !project) {
      setDetail(null)
      setLoadFailed(false)
      setComments([])
      setDraft('')
      return
    }
    let cancelled = false
    setLoadFailed(false)
    setDetail(null)
    apiClient
      .getClientCard(project.boardId, project.cardId)
      .then((card) => {
        if (!cancelled) setDetail(card)
      })
      .catch((error: unknown) => {
        console.error('[client-card] Could not load card:', error)
        if (!cancelled) setLoadFailed(true)
      })
    return () => { cancelled = true }
  }, [open, project])

  useEffect(() => {
    if (!open || !project) return
    let unsubscribe: (() => void) | null = null
    let cancelled = false
    setCommentsFailed(false)
    waitForFirebaseUser()
      .then((user) => {
        if (cancelled || !user) throw new Error('No Firebase user')
        unsubscribe = trackFirestoreListener(
          'client-comments',
          onSnapshot(
            clientVisibleCommentsQuery(project.boardId, project.cardId),
            (snapshot) => {
              setComments(parseDocuments(snapshot.docs, (doc) => parseComment(doc, project.cardId)))
              setCommentsFailed(false)
            },
            (error) => {
              console.error('[client-card] Comments listener failed:', error)
              setCommentsFailed(true)
            }
          )
        )
      })
      .catch((error: unknown) => {
        console.error('[client-card] Could not start comments listener:', error)
        if (!cancelled) setCommentsFailed(true)
      })
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [open, project])

  const send = async () => {
    if (!project || !draft.trim()) return
    setSending(true)
    try {
      await apiClient.createComment(project.cardId, project.boardId, draft.trim(), [])
      setDraft('')
      toast.success(t('commentSent'))
    } catch (error) {
      console.error('[client-card] Could not send comment:', error)
      toast.error(errorMessage(error))
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-lg flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="border-b border-hairline px-5 py-4">
          <DialogTitle className="type-h2 pr-8 text-foreground">
            {detail?.title ?? project?.title ?? t('title')}
          </DialogTitle>
          {detail ? (
            <p className="type-small text-foreground-3">
              {detail.boardTitle}
              {detail.listTitle ? ` · ${detail.listTitle}` : ''}
            </p>
          ) : null}
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {loadFailed ? (
            <p role="alert" className="type-small text-brand-error">{t('loadFailed')}</p>
          ) : !detail ? (
            <p role="status" className="type-small flex items-center gap-2 text-foreground-3">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {tCommon('loading')}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {detail.status || detail.listIsDone ? (
                  <Chip tone={detail.listIsDone || detail.status === 'done' ? 'success' : 'info'}>
                    {tStatus(detail.listIsDone || detail.status === 'done' ? 'done' : (detail.status ?? 'in_progress'))}
                  </Chip>
                ) : null}
                {detail.dueDate ? (
                  <span className="type-small inline-flex items-center gap-1.5 text-foreground-3">
                    <Calendar className="size-3.5" aria-hidden />
                    {format.date(detail.dueDate)}
                  </span>
                ) : null}
                {detail.checklistTotal > 0 ? (
                  <span className="type-small inline-flex items-center gap-1.5 text-foreground-3">
                    <CheckSquare className="size-3.5" aria-hidden />
                    {t('checklist', { done: detail.checklistDone, total: detail.checklistTotal })}
                  </span>
                ) : null}
              </div>

              {detail.description ? (
                <p className="type-body whitespace-pre-wrap text-foreground-2">{detail.description}</p>
              ) : null}

              {detail.members.length > 0 ? (
                <div>
                  <p className="type-eyebrow mb-2 text-foreground-3">{t('members')}</p>
                  <ul className="flex flex-wrap gap-2">
                    {detail.members.map((member) => (
                      <li key={member.id} className="inline-flex items-center gap-2 rounded-full border border-hairline bg-glass-fill px-2 py-1">
                        <PersonAvatar id={member.id} name={member.name} size="sm" />
                        <span className="type-small text-foreground">{member.name}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {detail.attachments.length > 0 ? (
                <div>
                  <p className="type-eyebrow mb-2 text-foreground-3">{t('attachments')}</p>
                  <ul className="space-y-1">
                    {detail.attachments.map((file) => (
                      <li key={file.id}>
                        <a
                          href={file.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="type-small inline-flex items-center gap-2 text-accent-text underline-offset-4 hover:underline"
                        >
                          <Paperclip className="size-3.5" aria-hidden />
                          {file.name}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div>
                <p className="type-eyebrow mb-3 text-foreground-3">{t('comments')}</p>
                {commentsFailed ? (
                  <p role="alert" className="type-small text-brand-error">{t('commentsLoadFailed')}</p>
                ) : comments.length === 0 ? (
                  <p className="type-small text-foreground-3">{t('noComments')}</p>
                ) : (
                  <ul className="space-y-3">
                    {comments.map((comment) => (
                      <li key={comment.id} className="flex gap-3">
                        <PersonAvatar
                          id={comment.authorId ?? comment.author.id}
                          name={comment.author.name}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="type-small font-semibold text-foreground">{comment.author.name}</p>
                          <p className="type-small text-foreground-3">{format.relative(comment.createdAt)}</p>
                          <p className="type-body mt-1 whitespace-pre-wrap text-foreground-2">{comment.text}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-4 space-y-2">
                  <Textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder={t('commentPlaceholder')}
                    className="min-h-[5rem]"
                    aria-label={t('commentPlaceholder')}
                  />
                  <Button size="sm" disabled={sending || !draft.trim()} onClick={() => void send()}>
                    {sending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                    {t('sendComment')}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
