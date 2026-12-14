'use client'

import React, { useState, useEffect, useMemo, type ReactNode } from 'react'
import { useSession } from 'next-auth/react'
import { onSnapshot } from 'firebase/firestore'
import { useLocale, useTranslations } from 'next-intl'
import { useFormat } from '@/hooks/use-format'
import { useNow } from '@/hooks/use-now'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { PersonAvatar } from '@/components/brand/person-avatar'
import { BoardMemberAvatars } from '@/components/board/board-member-avatars'
import type { PeopleById } from '@/hooks/use-staff-names'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { LinkifiedText } from '@/components/ui/linkified-text'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  AlertTriangle,
  AlignLeft,
  MessageSquare,
  Paperclip,
  X,
  User,
  Clock,
  CheckCircle2,
  CheckSquare,
  Archive,
  LayoutList,
  MoreHorizontal,
  Trash2,
  Loader2,
  Download,
  Lock,
  Link as LinkIcon,
  type LucideIcon
} from 'lucide-react'
import { CardData } from './draggable-card'
import { DatePickerModal } from './date-picker-modal'
import { AttachmentModal } from './attachment-modal'
import { ChecklistManager } from './checklist-manager'
import { MentionComposer } from './mention-composer'
import { apiClient } from '@/lib/api'
import { waitForFirebaseUser } from '@/lib/firebase'
import { trackFirestoreListener } from '@/lib/chat'
import { commentsQuery, parseComment, parseDocuments } from '@/lib/board-realtime'
import { usePeople } from '@/hooks/use-people'
import { canAccessAccounting, canDeleteComment, canEditCard, canManageAdministrative } from '@/lib/permissions'
import { splitMentions, type MentionPerson } from '@/lib/mentions'
import { CardAccountingBox } from '@/components/accounting/card-accounting-box'
import {
  CARD_STATUSES,
  SCOPES,
  type CardStatus,
  type ChecklistItem,
  type Comment,
  type Scope
} from '@/types/board'
import { toast } from 'sonner'
import { DUE_TONE } from '@/lib/due-chip'
import { dueStateOf } from '@/lib/due-state'
import { SCOPE_PAIRS } from '@/lib/scope-style'
import { cn } from '@/lib/utils'

interface CardModalProps {
  card: CardData | null
  isOpen: boolean
  onClose: () => void
  /** Saves the changed card; resolves once the change has been stored (or has failed and been reported). */
  onUpdate?: (card: CardData) => void | Promise<void>
  /** Archives the card; must throw when it fails. */
  onArchive?: (card: CardData) => Promise<void>
  /** Deletes the card; must throw when it fails. */
  onDelete?: (card: CardData) => Promise<void>
  boardId?: string
  /** Members of the board: with the administrators, the people a comment may mention. */
  boardMemberIds?: string[]
  /** The list the card is in. */
  list?: { title: string; isDone: boolean }
}

interface AvailableMember {
  id: string
  role: string
  name: string
  surname: string
  email: string
  position: string
  avatar: string
}

// The Select component cannot hold an empty value, so "no status" gets a sentinel.
const NO_STATUS = 'none'


export function CardModal({ card, isOpen, onClose, onUpdate, onArchive, onDelete, boardId, boardMemberIds, list }: CardModalProps) {
  const { data: session } = useSession()
  const format = useFormat()
  const t = useTranslations('cardModal')
  const tScopes = useTranslations('scopes')
  const tStatus = useTranslations('cardStatus')
  const tDue = useTranslations('board.card.due')
  const locale = useLocale()
  const now = useNow()
  const [memberSearch, setMemberSearch] = useState('')
  // The card comes from the live board. `title` and `description` are only the text being typed;
  // the `pending…` values show a saved change until the card (and the snapshot) has caught up.
  const [title, setTitle] = useState(card?.title || '')
  const [pendingTitle, setPendingTitle] = useState<string | null>(null)
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [description, setDescription] = useState(card?.description || '')
  const [pendingDescription, setPendingDescription] = useState<string | null>(null)
  const [isEditingDescription, setIsEditingDescription] = useState(false)
  const [newComment, setNewComment] = useState('')
  const [newCommentMentionIds, setNewCommentMentionIds] = useState<string[]>([])
  const [visibleToClient, setVisibleToClient] = useState(false)
  const [mentionMenuOpen, setMentionMenuOpen] = useState(false)
  // The checklist is stored on the card; every change is saved through onUpdate.
  const checklist = card?.checklist ?? []
  const [comments, setComments] = useState<Comment[]>([])
  const [isLoadingComments, setIsLoadingComments] = useState(false)
  const [commentsFailed, setCommentsFailed] = useState(false)

  const [showDatePicker, setShowDatePicker] = useState(false)
  const [showAttachmentModal, setShowAttachmentModal] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isArchiving, setIsArchiving] = useState(false)
  const [pendingDueDate, setPendingDueDate] = useState<Date | null>(null)
  const liveDueDate = useMemo(() => (card?.dueDate ? new Date(card.dueDate) : undefined), [card?.dueDate])
  const cardDueDate = pendingDueDate ?? liveDueDate
  const shownTitle = pendingTitle ?? card?.title ?? ''
  const shownDescription = pendingDescription ?? card?.description ?? ''
  // Bumped after the scopes were saved, so the accounting box loads the entry the backend just created.
  const [accountingReloadKey, setAccountingReloadKey] = useState(0)
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null)
  const [confirmingCommentId, setConfirmingCommentId] = useState<string | null>(null)
  const organizationId = session?.user?.organizationId
  const { employees, clients, loading: isLoadingMembers } = usePeople({ enabled: isOpen && Boolean(organizationId) })

  const availableMembers = useMemo<AvailableMember[]>(() => [
    ...employees.map(member => ({
      id: member.id,
      role: String(member.role ?? '').toLowerCase(),
      name: member.name,
      surname: member.surname || '',
      email: member.email || '',
      position: member.position || t('employee'),
      avatar: member.avatar || ''
    })),
    ...clients.map(client => ({
      id: client.id,
      role: 'client',
      name: client.name,
      surname: '',
      email: client.email || '',
      position: t('client'),
      avatar: ''
    }))
  ], [employees, clients, t])

  const readOnly = card ? !canEditCard(session?.user, card) : true
  const mayManageAdministrative = canManageAdministrative(session?.user)

  // Reset the local form state whenever another card is opened (not on every live field update).
  const openedCardIdRef = React.useRef<string | null>(null)
  useEffect(() => {
    if (!card?.id) {
      openedCardIdRef.current = null
      return
    }
    if (openedCardIdRef.current === card.id) return
    openedCardIdRef.current = card.id
    setTitle(card.title || '')
    setDescription(card.description || '')
    setPendingTitle(null)
    setPendingDescription(null)
    setPendingDueDate(null)
    setIsEditingTitle(false)
    setIsEditingDescription(false)
    setNewComment('')
    setNewCommentMentionIds([])
    setConfirmingCommentId(null)
    setDeletingCommentId(null)
  }, [card])

  // Live comments of the open card (created through the API, delivered by Firestore)
  const cardId = card?.id
  useEffect(() => {
    setComments([])
    setCommentsFailed(false)
    if (!isOpen || !cardId || !boardId) return
    let cancelled = false
    let unsubscribe: (() => void) | undefined
    setIsLoadingComments(true)

    const failed = (what: string, error: unknown) => {
      console.error(`Comments of card ${cardId} (board ${boardId}): ${what}:`, error)
      setCommentsFailed(true)
      setIsLoadingComments(false)
    }

    waitForFirebaseUser()
      .then(user => {
        if (cancelled) return
        if (!user) throw new Error('There is no signed-in Firebase user')
        unsubscribe = trackFirestoreListener('comments', onSnapshot(
          commentsQuery(boardId, cardId),
          snapshot => {
            if (cancelled) return
            try {
              setComments(parseDocuments(snapshot.docs, commentDoc => parseComment(commentDoc, cardId)))
              setCommentsFailed(false)
              setIsLoadingComments(false)
            } catch (error) {
              failed('could not read the snapshot', error)
            }
          },
          error => {
            if (!cancelled) failed('the listener failed', error)
          }
        ))
      })
      .catch(error => {
        if (!cancelled) failed('could not start listening', error)
      })

    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [cardId, boardId, isOpen])

  // Staff who can read this board (administrators and the board's members), other than the writer.
  const mentionPeople = useMemo<MentionPerson[]>(() => availableMembers
    .filter(member => member.role !== 'client' && member.id !== session?.user?.id
      && (member.role === 'admin' || (boardMemberIds ?? []).includes(member.id)))
    .map(member => ({ id: member.id, name: `${member.name} ${member.surname}`.trim() })),
  [availableMembers, boardMemberIds, session?.user?.id])

  const peopleById = useMemo<PeopleById>(
    () =>
      new Map(
        availableMembers.map(member => [
          member.id,
          { name: `${member.name} ${member.surname}`.trim() },
        ])
      ),
    [availableMembers]
  )

  if (!card) return null

  const memberIds = card.memberIds || []
  const membersById = new Map(availableMembers.map(member => [member.id, member]))
  const clientIds = new Set(clients.map((client) => client.id))
  const hasClientMember = memberIds.some((id) => clientIds.has(id))
  const scopes = card.scopes || []
  const hasAccountingScope = scopes.includes('accounting')

  const handleAddMember = async (userId: string) => {
    if (!boardId) return
    try {
      await apiClient.addCardMember(card.id, boardId, userId)
      onUpdate?.({ ...card, memberIds: [...memberIds, userId] })
      toast.success(t('memberAdded'))
    } catch (error) {
      console.error('Failed to add member:', error)
      toast.error(t('memberAddFailed'))
    }
  }

  const handleRemoveMember = async (userId: string) => {
    if (!boardId) return
    try {
      await apiClient.removeCardMember(card.id, boardId, userId)
      onUpdate?.({ ...card, memberIds: memberIds.filter(id => id !== userId) })
      toast.success(t('memberRemoved'))
    } catch (error) {
      console.error('Failed to remove member:', error)
      toast.error(t('memberRemoveFailed'))
    }
  }

  const handleAddComment = async () => {
    if (!newComment.trim() || !card?.id || !boardId || !session?.user) {
      return
    }

    try {
      // The backend takes the author from the signed-in user; the comment list updates through its listener
      await apiClient.createComment(
        card.id,
        boardId,
        newComment.trim(),
        newCommentMentionIds,
        hasClientMember ? visibleToClient : undefined
      )
      setNewComment('')
      setNewCommentMentionIds([])
      setVisibleToClient(false)
      toast.success(t('commentAdded'))
    } catch (error) {
      console.error('Error adding comment:', error)
      toast.error(t('commentAddFailed'))
    }
  }

  const handleDeleteComment = async (commentId: string) => {
    if (!boardId || !card) return
    setDeletingCommentId(commentId)
    try {
      await apiClient.deleteComment(commentId, card.id, boardId)
      setConfirmingCommentId(null)
      toast.success(t('commentDeleted'))
    } catch (error) {
      console.error('Error deleting comment:', error)
      toast.error(t('commentDeleteFailed'))
    } finally {
      setDeletingCommentId(null)
    }
  }

  const handleAddChecklistItem = () => {
    if (!card) return
    const newItem: ChecklistItem = {
      id: crypto.randomUUID(),
      text: t('newChecklistItem'),
      done: false
    }
    onUpdate?.({ ...card, checklist: [...checklist, newItem] })
  }

  const handleToggleScope = async (scope: Scope, checked: boolean) => {
    const nextScopes = checked
      ? Array.from(new Set([...scopes, scope]))
      : scopes.filter(existing => existing !== scope)
    await onUpdate?.({ ...card, scopes: nextScopes })
    if (scope === 'accounting') setAccountingReloadKey(key => key + 1)
  }

  const handleStatusChange = (value: string) => {
    const status = value === NO_STATUS ? undefined : (value as CardStatus)
    onUpdate?.({ ...card, status })
  }

  const handleArchive = async () => {
    if (!onArchive) return
    setIsArchiving(true)
    try {
      await onArchive(card)
      toast.success(t('archived'))
      onClose()
    } catch (error) {
      console.error('Failed to archive card:', error)
      toast.error(t('archiveFailed'))
    } finally {
      setIsArchiving(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!onDelete) return
    setIsDeleting(true)
    try {
      await onDelete(card)
      toast.success(t('deleted'))
      setShowDeleteDialog(false)
      onClose()
    } catch (error) {
      console.error('Failed to delete card:', error)
      toast.error(t('deleteFailed'))
    } finally {
      setIsDeleting(false)
    }
  }

  const handleDownload = async (attachment: NonNullable<CardData['attachments']>[number]) => {
    if (!attachment.url) {
      toast.error(t('attachmentUrlMissing'))
      return
    }

    try {
      const response = await fetch(attachment.url)
      if (!response.ok) {
        // The file cannot be fetched from the browser (e.g. CORS): let the browser open it instead.
        window.open(attachment.url, '_blank', 'noopener,noreferrer')
        return
      }

      const blob = await response.blob()
      const downloadUrl = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = attachment.name || 'attachment'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(downloadUrl)

      toast.success(t('downloadStarted'))
    } catch (error) {
      console.error('Failed to download attachment:', error)
      window.open(attachment.url, '_blank', 'noopener,noreferrer')
      toast.info(t('openingInNewTab'))
    }
  }

  const handleRemoveAttachment = async (attachmentId: string) => {
    if (!boardId) {
      toast.error(t('boardMissing'))
      return
    }

    try {
      await apiClient.removeCardAttachment(card.id, boardId, attachmentId)
      onUpdate?.({
        ...card,
        attachments: card.attachments?.filter(att => att.id !== attachmentId) || []
      })
      toast.success(t('attachmentRemoved'))
    } catch (error) {
      console.error('Failed to remove attachment:', error)
      toast.error(t('attachmentRemoveFailed'))
    }
  }

  const doneCard = card.status === 'done' || list?.isDone === true
  const dueState = cardDueDate ? dueStateOf(cardDueDate, now, doneCard) : null
  const DueIcon = dueState === 'overdue' ? AlertTriangle : dueState === 'done' ? CheckCircle2 : Clock
  const visibleMembers = availableMembers.filter(member => {
    const needle = memberSearch.trim().toLocaleLowerCase(locale)
    return needle === '' || `${member.name} ${member.surname}`.toLocaleLowerCase(locale).includes(needle)
  })
  const displayNameOf = (id: string): string => {
    const member = membersById.get(id)
    return member ? `${member.name} ${member.surname}`.trim() : '—'
  }

  return (
    <>
    <Dialog open={isOpen} onOpenChange={onClose}>
      {/* Phones: a full-height sheet. From sm up: a centered glass dialog. Escape and the focus trap come from Radix. */}
      <DialogContent
        className="left-0 top-0 flex h-[100dvh] max-h-[100dvh] w-full max-w-full translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none p-0 max-sm:data-[state=closed]:slide-out-to-left-0 max-sm:data-[state=closed]:slide-out-to-top-0 max-sm:data-[state=open]:slide-in-from-left-0 max-sm:data-[state=open]:slide-in-from-top-0 sm:left-[50%] sm:top-[50%] sm:h-auto sm:max-h-[90vh] sm:max-w-4xl sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-card"
        // Escape closes the open @-suggestions first, not the card.
        onEscapeKeyDown={event => { if (mentionMenuOpen) event.preventDefault() }}
      >
        {/* Sticky header: title, actions, close */}
        <header className="flex shrink-0 items-start gap-3 border-b border-hairline px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0 flex-1">
            <DialogTitle className="sr-only">{t('title')}</DialogTitle>
            <DialogDescription className="sr-only">{shownTitle}</DialogDescription>
            {isEditingTitle ? (
              <div className="space-y-2">
                <Textarea
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="type-title min-h-[60px] resize-none"
                  placeholder={t('titlePlaceholder')}
                  autoFocus
                />
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={!title.trim()}
                    onClick={async () => {
                      const newTitle = title.trim()
                      setIsEditingTitle(false)
                      setPendingTitle(newTitle)
                      try {
                        await onUpdate?.({ ...card, title: newTitle })
                      } finally {
                        setPendingTitle(null)
                      }
                    }}
                  >
                    {t('save')}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setIsEditingTitle(false)}>
                    {t('cancel')}
                  </Button>
                </div>
              </div>
            ) : (
              <div
                className={readOnly ? '' : 'group cursor-pointer'}
                onClick={() => {
                  if (readOnly) return
                  setTitle(card.title)
                  setIsEditingTitle(true)
                }}
              >
                <h2 className="type-h2 break-words text-foreground">{shownTitle || t('titlePlaceholder')}</h2>
                {!readOnly && (
                  <p className="type-small mt-0.5 text-foreground-3 transition-colors group-hover:text-foreground">
                    {t('clickToEditTitle')}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              aria-label={t('archive')}
              disabled={readOnly || isArchiving || !onArchive}
              onClick={handleArchive}
            >
              {isArchiving ? <Loader2 className="animate-spin" /> : <Archive />}
              <span className="hidden sm:inline">{t('archive')}</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label={t('delete')}
              className="hover:text-brand-error"
              disabled={readOnly || !onDelete}
              onClick={() => setShowDeleteDialog(true)}
            >
              <Trash2 />
              <span className="hidden sm:inline">{t('delete')}</span>
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('close')}>
              <X />
            </Button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {readOnly && (
            <div
              role="status"
              className="mb-5 flex items-center gap-2 rounded-inner border border-hairline bg-glass-fill px-3 py-2 text-sm text-foreground-2"
            >
              <Lock className="size-4 shrink-0 text-accent-text" aria-hidden />
              <span>{t('lockedNotice')}</span>
            </div>
          )}

          {/* Meta row: list, due date, status, scopes, members */}
          <div className="mb-6 flex flex-wrap items-center gap-2">
            {list && (
              <Chip title={t('list')}>
                <LayoutList className="size-3" aria-hidden />
                {list.title}
              </Chip>
            )}
            {cardDueDate && dueState && (
              <Chip
                tone={DUE_TONE[dueState]}
                title={t('dueDate')}
                aria-label={`${t('dueDate')}: ${format.dateTime(cardDueDate)}, ${tDue(dueState)}`}
                data-due-state={dueState}
              >
                <DueIcon className="size-3" aria-hidden />
                {format.dateTime(cardDueDate)}
                {dueState !== 'later' && <span className="opacity-80">· {tDue(dueState)}</span>}
              </Chip>
            )}
            {card.status && <Chip tone={card.status === 'done' ? 'success' : card.status === 'in_progress' ? 'info' : 'neutral'}>{tStatus(card.status)}</Chip>}
            {scopes.map(scope => (
              <Chip key={scope} pair={SCOPE_PAIRS[scope]}>{tScopes(scope)}</Chip>
            ))}
            {memberIds.length > 0 && (
              <BoardMemberAvatars
                className="ml-auto"
                memberIds={memberIds}
                people={peopleById}
                loaded={!isLoadingMembers}
                max={5}
                size="sm"
              />
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {/* Main content */}
            <div className="space-y-7 md:col-span-2">
              <Section
                icon={AlignLeft}
                title={t('description')}
                actions={!readOnly ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (!isEditingDescription) setDescription(card.description || '')
                      setIsEditingDescription(!isEditingDescription)
                    }}
                  >
                    {t('edit')}
                  </Button>
                ) : null}
              >
                {isEditingDescription ? (
                  <div className="space-y-3">
                    <Textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={t('descriptionPlaceholder')}
                      className="min-h-[100px]"
                    />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={async () => {
                        const newDescription = description
                        setIsEditingDescription(false)
                        setPendingDescription(newDescription)
                        try {
                          await onUpdate?.({ ...card, description: newDescription })
                        } finally {
                          setPendingDescription(null)
                        }
                      }}>
                        {t('save')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setIsEditingDescription(false)}>
                        {t('cancel')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    className={cn(
                      'flex min-h-[60px] items-center rounded-inner border border-transparent p-3 transition-colors',
                      !readOnly && 'cursor-pointer hover:border-hairline hover:bg-glass-fill'
                    )}
                    onClick={() => {
                      if (readOnly) return
                      setDescription(card.description || '')
                      setIsEditingDescription(true)
                    }}
                  >
                    {shownDescription ? (
                      <LinkifiedText text={shownDescription} className="text-sm text-foreground" />
                    ) : (
                      <span className="text-sm text-foreground-3">{t('descriptionPlaceholder')}</span>
                    )}
                  </div>
                )}
              </Section>

              {checklist.length > 0 && (
                <ChecklistManager
                  items={checklist}
                  onItemsChange={items => {
                    if (!readOnly) onUpdate?.({ ...card, checklist: items })
                  }}
                  onDelete={() => {
                    if (!readOnly) onUpdate?.({ ...card, checklist: [] })
                  }}
                />
              )}

              {card.attachments && card.attachments.length > 0 && (
                <Section
                  icon={Paperclip}
                  title={`${t('attachments')} (${card.attachments.length})`}
                  actions={!readOnly ? (
                    <Button variant="ghost" size="sm" onClick={() => setShowAttachmentModal(true)}>
                      {t('add')}
                    </Button>
                  ) : null}
                >
                  <ul className="space-y-2">
                    {card.attachments.map((attachment, index) => {
                      const isImage = attachment.mimeType?.startsWith('image/')
                      const isLink = attachment.mimeType === 'link'

                      return (
                        <li
                          key={attachment.id || index}
                          className="flex items-center gap-3 rounded-inner border border-hairline bg-glass-fill p-3"
                        >
                          {isImage ? (
                            <a
                              href={attachment.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block size-14 shrink-0 overflow-hidden rounded-md border border-hairline"
                              aria-label={t('openFullSize', { name: attachment.name })}
                            >
                              <img
                                src={attachment.url}
                                alt={attachment.name}
                                className="size-full object-cover"
                                loading="lazy"
                              />
                            </a>
                          ) : (
                            <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-glass-hover text-foreground-2">
                              {isLink ? <LinkIcon className="size-5" aria-hidden /> : <Paperclip className="size-5" aria-hidden />}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            {isLink ? (
                              <a
                                href={attachment.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="type-small block truncate font-semibold text-foreground underline underline-offset-2"
                              >
                                {attachment.name}
                              </a>
                            ) : (
                              <p className="type-small truncate font-semibold text-foreground">{attachment.name}</p>
                            )}
                            <p className="type-small text-foreground-3">
                              {t('addedOn', { date: format.date(attachment.uploadedAt) })}
                            </p>
                          </div>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" aria-label={t('attachmentActions')}>
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent>
                              {!isLink && (
                                <DropdownMenuItem onClick={() => handleDownload(attachment)} className="cursor-pointer">
                                  <Download className="mr-2 size-4" />
                                  {t('download')}
                                </DropdownMenuItem>
                              )}
                              {!readOnly && (
                                <DropdownMenuItem
                                  onClick={() => handleRemoveAttachment(attachment.id)}
                                  className="cursor-pointer text-brand-error focus:text-brand-error"
                                >
                                  <Trash2 className="mr-2 size-4" />
                                  {t('remove')}
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </li>
                      )
                    })}
                  </ul>
                </Section>
              )}

              <Section icon={MessageSquare} title={t('comments')}>
                <div className="flex gap-3">
                  <PersonAvatar id={session?.user?.id ?? ''} name={session?.user?.name ?? t('unknownUser')} />
                  <div className="min-w-0 flex-1 space-y-2">
                    <MentionComposer
                      value={newComment}
                      onChange={(text, mentionIds) => { setNewComment(text); setNewCommentMentionIds(mentionIds) }}
                      people={mentionPeople}
                      placeholder={t('commentPlaceholder')}
                      className="min-h-[80px]"
                      disabled={readOnly}
                      onMenuOpenChange={setMentionMenuOpen}
                    />
                    {hasClientMember ? (
                      <label className="flex items-center gap-2 type-small text-foreground-2">
                        <input
                          type="checkbox"
                          checked={visibleToClient}
                          onChange={(event) => setVisibleToClient(event.target.checked)}
                          disabled={readOnly}
                          className="size-4 rounded border-hairline"
                        />
                        {t('visibleToClient')}
                      </label>
                    ) : null}
                    <Button size="sm" onClick={handleAddComment} disabled={readOnly || !newComment.trim()}>
                      {t('save')}
                    </Button>
                  </div>
                </div>

                <div className="space-y-3">
                  {isLoadingComments ? (
                    <div className="flex items-center justify-center py-4">
                      <Loader2 className="mr-2 size-4 animate-spin" />
                      <span className="text-sm text-foreground-3">{t('loadingComments')}</span>
                    </div>
                  ) : commentsFailed ? (
                    <div role="alert" className="py-4 text-center text-sm text-brand-error">
                      {t('commentsLoadFailed')}
                    </div>
                  ) : comments.length === 0 ? (
                    <div className="py-4 text-center text-sm text-foreground-3">{t('noComments')}</div>
                  ) : (
                    comments.map((comment) => {
                      const mayDelete = canDeleteComment(session?.user, comment)
                      const confirming = confirmingCommentId === comment.id
                      const deleting = deletingCommentId === comment.id
                      return (
                        <div key={comment.id} className="flex gap-3">
                          <PersonAvatar
                            id={comment.authorId ?? comment.author?.id ?? comment.id}
                            name={comment.author?.name || t('unknownUser')}
                          />
                          <div className="min-w-0 flex-1 rounded-inner border border-hairline bg-glass-fill p-3">
                            <div className="mb-1.5 flex items-center justify-between gap-2">
                              <span className="type-small font-semibold text-foreground">
                                {comment.author?.name || t('unknownUser')}
                              </span>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="text-xs text-foreground-3">{format.relative(comment.createdAt)}</span>
                                {mayDelete && !confirming && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-xs text-foreground-3 hover:text-brand-error"
                                    onClick={() => setConfirmingCommentId(comment.id)}
                                  >
                                    {t('deleteComment')}
                                  </Button>
                                )}
                              </div>
                            </div>
                            <p className="whitespace-pre-wrap break-words text-sm text-foreground">
                              {splitMentions(comment.text, comment.mentionIds.flatMap(id => {
                                const mentioned = membersById.get(id)
                                return mentioned ? [`${mentioned.name} ${mentioned.surname}`.trim()] : []
                              })).map((segment, index) => segment.mention
                                ? <span key={index} className="rounded bg-primary/15 px-0.5 font-semibold text-accent-text">{segment.text}</span>
                                : <span key={index}>{segment.text}</span>)}
                            </p>
                            {mayDelete && confirming && (
                              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-glass-hover px-3 py-2 text-sm">
                                <span className="text-foreground-2">{t('deleteCommentConfirm')}</span>
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="sm"
                                  className="h-7"
                                  disabled={deleting}
                                  onClick={() => void handleDeleteComment(comment.id)}
                                >
                                  {deleting ? <Loader2 className="animate-spin" /> : t('deleteComment')}
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-7"
                                  disabled={deleting}
                                  onClick={() => setConfirmingCommentId(null)}
                                >
                                  {t('cancel')}
                                </Button>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </Section>
            </div>

            {/* Sidebar */}
            <aside className="space-y-6 rounded-inner border border-hairline bg-glass-fill p-4 md:self-start">
              {memberIds.length > 0 && (
                <SideSection title={t('members')}>
                  <ul className="space-y-1">
                    {memberIds.map((memberId) => (
                      <li key={memberId} className="flex items-center justify-between gap-2 rounded-md p-1.5 hover:bg-glass-hover">
                        <span className="flex min-w-0 items-center gap-2">
                          <PersonAvatar id={memberId} name={displayNameOf(memberId)} size="sm" />
                          <span className="type-small truncate font-semibold text-foreground">{displayNameOf(memberId)}</span>
                        </span>
                        {!readOnly && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 shrink-0"
                            aria-label={`${t('removeMember')}: ${displayNameOf(memberId)}`}
                            onClick={() => handleRemoveMember(memberId)}
                          >
                            <X />
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </SideSection>
              )}

              <SideSection title={t('scope')}>
                <div className="space-y-2">
                  {SCOPES.map((scope) => {
                    // Only administrators and directors may add the administrative scope.
                    const disabled = readOnly || (scope === 'administrative' && !scopes.includes(scope) && !mayManageAdministrative)
                    return (
                      <div key={scope} className="flex items-center gap-2">
                        <Checkbox
                          id={`scope-${scope}`}
                          checked={scopes.includes(scope)}
                          disabled={disabled}
                          onCheckedChange={(checked) => handleToggleScope(scope, checked === true)}
                        />
                        <Label htmlFor={`scope-${scope}`} className="text-sm font-normal">
                          {tScopes(scope)}
                        </Label>
                      </div>
                    )
                  })}
                </div>
              </SideSection>

              {/* Accounting: only administrators and accountants get this box (and the amounts behind it) */}
              {hasAccountingScope && canAccessAccounting(session?.user) && boardId && (
                <SideSection title={t('accounting')}>
                  <CardAccountingBox
                    cardId={card.id}
                    boardId={boardId}
                    reloadKey={accountingReloadKey}
                    readOnly={readOnly}
                  />
                </SideSection>
              )}

              <SideSection title={t('status')}>
                <Select
                  value={card.status ?? NO_STATUS}
                  disabled={readOnly}
                  onValueChange={handleStatusChange}
                >
                  <SelectTrigger aria-label={t('status')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_STATUS}>{tStatus('none')}</SelectItem>
                    {CARD_STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>{tStatus(status)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </SideSection>

              <SideSection title={t('addToCard')}>
                <div className="space-y-2">
                  <DropdownMenu onOpenChange={open => { if (!open) setMemberSearch('') }}>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" className="w-full justify-start" size="sm" disabled={readOnly}>
                        <User />
                        {t('members')}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="max-h-80 w-64 overflow-y-auto">
                      <div className="p-2">
                        <Input
                          placeholder={t('searchMembers')}
                          aria-label={t('searchMembers')}
                          className="mb-2"
                          value={memberSearch}
                          onChange={event => setMemberSearch(event.target.value)}
                          // The menu's type-ahead must not take the keys typed into the search box.
                          onKeyDown={event => event.stopPropagation()}
                        />
                        <p className="mb-2 text-xs font-semibold text-foreground-3">{t('availableMembers')}</p>
                        {isLoadingMembers ? (
                          <div className="flex items-center justify-center py-4">
                            <Loader2 className="mr-2 size-4 animate-spin" />
                            <span className="text-sm text-foreground-3">{t('loading')}</span>
                          </div>
                        ) : visibleMembers.length === 0 ? (
                          <div className="py-4 text-center">
                            <p className="text-sm text-foreground-3">{t('noAvailableMembers')}</p>
                          </div>
                        ) : (
                          visibleMembers.map((member) => (
                            <DropdownMenuItem
                              key={member.id}
                              className="flex items-center gap-2"
                              disabled={memberIds.includes(member.id)}
                              onClick={() => handleAddMember(member.id)}
                            >
                              <PersonAvatar id={member.id} name={`${member.name} ${member.surname}`.trim()} size="sm" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold">
                                  {member.name} {member.surname}
                                </p>
                                <p className="truncate text-xs text-foreground-3">
                                  {member.position || member.email}
                                </p>
                              </div>
                            </DropdownMenuItem>
                          ))
                        )}
                      </div>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Button variant="outline" className="w-full justify-start" size="sm" disabled={readOnly} onClick={handleAddChecklistItem}>
                    <CheckSquare />
                    {t('checklist')}
                  </Button>

                  <Button variant="outline" className="w-full justify-start" size="sm" disabled={readOnly} onClick={() => setShowDatePicker(true)}>
                    <Clock />
                    {t('dates')}
                  </Button>

                  <Button variant="outline" className="w-full justify-start" size="sm" disabled={readOnly} onClick={() => setShowAttachmentModal(true)}>
                    <Paperclip />
                    {t('attachment')}
                  </Button>
                </div>
              </SideSection>
            </aside>
          </div>
        </div>

        {/* Modals */}
        <DatePickerModal
          isOpen={showDatePicker}
          onClose={() => setShowDatePicker(false)}
          onSave={async (date) => {
            setPendingDueDate(date)
            try {
              await onUpdate?.({ ...card, dueDate: date.toISOString() })
            } finally {
              setPendingDueDate(null)
            }
          }}
          currentDate={cardDueDate}
        />

        <AttachmentModal
          isOpen={showAttachmentModal}
          onClose={() => setShowAttachmentModal(false)}
          onUpload={async (file) => {
            try {
              if (!card || !boardId) return
              
              // Upload file to get attachment ID
              const uploadResult = await apiClient.uploadFile(boardId, card.id, file)
              
              // Create new attachment object
              const newAttachment = {
                id: uploadResult.id,
                name: uploadResult.fileName,
                url: uploadResult.url,
                size: uploadResult.size,
                mimeType: uploadResult.mimeType,
                uploadedAt: new Date().toISOString()
              }
              
              // Update card with new attachment
              onUpdate?.({
                ...card,
                attachments: [...(card.attachments || []), newAttachment]
              })
              
              toast.success(t('fileUploaded'))
            } catch (error) {
              console.error('Failed to upload file:', error)
              toast.error(t('fileUploadFailed'))
            }
          }}
          onAddLink={async (url, displayText) => {
            try {
              if (!card) return
              
              // Create new link attachment
              const newAttachment = {
                id: Date.now().toString(),
                name: displayText || url,
                url: url,
                size: 0,
                mimeType: 'link',
                uploadedAt: new Date().toISOString()
              }
              
              onUpdate?.({
                ...card,
                attachments: [...(card.attachments || []), newAttachment]
              })
              
              toast.success(t('linkAdded'))
            } catch (error) {
              console.error('Failed to add link:', error)
              toast.error(t('linkAddFailed'))
            }
          }}
          boardId={boardId}
          cardId={card?.id}
        />
      </DialogContent>
    </Dialog>

    <Dialog open={showDeleteDialog} onOpenChange={(open) => !isDeleting && setShowDeleteDialog(open)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('deleteConfirmTitle')}</DialogTitle>
          <DialogDescription>{t('deleteConfirmBody', { title: card.title })}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={isDeleting} onClick={() => setShowDeleteDialog(false)}>
            {t('cancel')}
          </Button>
          <Button variant="destructive" disabled={isDeleting} onClick={handleConfirmDelete}>
            {isDeleting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {t('delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  )
}

/** A titled block of the main column. */
function Section({ icon: Icon, title, actions, children }: { icon: LucideIcon; title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <Icon className="size-4 text-foreground-3" aria-hidden />
        <h3 className="type-title text-foreground">{title}</h3>
        {actions ? <div className="ml-auto">{actions}</div> : null}
      </div>
      {children}
    </section>
  )
}

/** A titled block of the sidebar. */
function SideSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="type-eyebrow mb-2 text-foreground-3">{title}</h3>
      {children}
    </section>
  )
}
