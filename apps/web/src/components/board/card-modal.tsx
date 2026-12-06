'use client'

import React, { useState, useEffect, useMemo } from 'react'
import { useSession } from 'next-auth/react'
import { onSnapshot } from 'firebase/firestore'
import { useTranslations } from 'next-intl'
import { useFormat } from '@/hooks/use-format'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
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
  Calendar,
  MessageSquare,
  Paperclip,
  X,
  User,
  Clock,
  CheckSquare,
  Archive,
  MoreHorizontal,
  Trash2,
  Loader2,
  Download,
  Lock,
  Link as LinkIcon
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

const DUE_SOON_DAYS = 2

export function CardModal({ card, isOpen, onClose, onUpdate, onArchive, onDelete, boardId, boardMemberIds }: CardModalProps) {
  const { data: session } = useSession()
  const format = useFormat()
  const t = useTranslations('cardModal')
  const tScopes = useTranslations('scopes')
  const tStatus = useTranslations('cardStatus')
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

  if (!card) return null

  const memberIds = card.memberIds || []
  const membersById = new Map(availableMembers.map(member => [member.id, member]))
  const scopes = card.scopes || []
  const hasAccountingScope = scopes.includes('accounting')

  const dueState = (() => {
    if (!cardDueDate) return null
    const diffDays = (cardDueDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000)
    if (diffDays < 0) return 'overdue' as const
    if (diffDays <= DUE_SOON_DAYS) return 'dueSoon' as const
    return null
  })()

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
      await apiClient.createComment(card.id, boardId, newComment.trim(), newCommentMentionIds)
      setNewComment('')
      setNewCommentMentionIds([])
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

  return (
    <>
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className="max-w-4xl max-h-[90vh] overflow-y-auto p-0"
        // Escape closes the open @-suggestions first, not the card.
        onEscapeKeyDown={event => { if (mentionMenuOpen) event.preventDefault() }}
      >
        <DialogHeader className="flex-row items-start justify-between space-y-0 p-6 pb-0">
          <div className="flex-1 min-w-0">
            <DialogTitle className="sr-only">{t('title')}</DialogTitle>
            <DialogDescription className="sr-only">{shownTitle}</DialogDescription>
            {isEditingTitle ? (
              <div className="space-y-2">
                <Textarea
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="text-xl font-semibold min-h-[60px] resize-none"
                  placeholder={t('titlePlaceholder')}
                  autoFocus
                />
                <div className="flex space-x-2">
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
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    onClick={() => {
                      setIsEditingTitle(false)
                    }}
                  >
                    {t('cancel')}
                  </Button>
                </div>
              </div>
            ) : (
              <div
                className={readOnly ? '' : 'cursor-pointer group'}
                onClick={() => {
                  if (readOnly) return
                  setTitle(card.title)
                  setIsEditingTitle(true)
                }}
              >
                <h2 className="text-xl font-semibold text-foreground">
                  {shownTitle || t('titlePlaceholder')}
                </h2>
                {!readOnly && (
                  <p className="text-sm text-muted-foreground mt-1 group-hover:text-foreground transition-colors">
                    {t('clickToEditTitle')}
                  </p>
                )}
              </div>
            )}
          </div>
          <Button variant="ghost" size="sm" className="ml-4" onClick={onClose} aria-label={t('close')}>
            <X className="w-4 h-4" />
          </Button>
        </DialogHeader>

        <div className="p-6">
          {readOnly && (
            <div
              role="status"
              className="mb-6 flex items-center space-x-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
            >
              <Lock className="w-4 h-4 flex-shrink-0" />
              <span>{t('lockedNotice')}</span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-6">
            {/* Main Content */}
            <div className="col-span-2 space-y-6">
              {/* Status and Due Date */}
              {(card.status || cardDueDate) && (
                <div className="flex items-center space-x-4">
                  {card.status && (
                    <div className="flex items-center space-x-2">
                      <span className="text-sm font-medium text-foreground">{t('status')}</span>
                      <Badge variant="secondary">{tStatus(card.status)}</Badge>
                    </div>
                  )}

                  {cardDueDate && (
                    <div className="flex items-center space-x-2">
                      <span className="text-sm font-medium text-foreground">{t('dueDate')}</span>
                      <div className="flex items-center space-x-1 px-2 py-1 bg-yellow-100 text-yellow-800 rounded text-sm">
                        <Calendar className="w-3 h-3" />
                        <span>
                          {format.dateTime(cardDueDate)}
                        </span>
                        {dueState && (
                          <span className="bg-yellow-200 text-yellow-800 px-1 rounded text-xs">{t(dueState)}</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Description */}
              <div className="space-y-3">
                <div className="flex items-center space-x-3">
                  <MessageSquare className="w-5 h-5 text-muted-foreground" />
                  <h3 className="font-semibold text-foreground">{t('description')}</h3>
                  {!readOnly && (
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
                  )}
                </div>
                {isEditingDescription ? (
                  <div className="space-y-3">
                    <Textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={t('descriptionPlaceholder')}
                      className="min-h-[100px]"
                    />
                    <div className="flex space-x-2">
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
                      <Button variant="ghost" size="sm" onClick={() => {
                        setIsEditingDescription(false)
                      }}>
                        {t('cancel')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    className={`border border-transparent rounded p-3 transition-all duration-200 min-h-[60px] flex items-center ${
                      readOnly ? '' : 'cursor-pointer hover:border-border/50'
                    }`}
                    onClick={() => {
                      if (readOnly) return
                      setDescription(card.description || '')
                      setIsEditingDescription(true)
                    }}
                  >
                    {shownDescription ? (
                      <LinkifiedText text={shownDescription} className="text-sm text-foreground" />
                    ) : (
                      <span className="text-muted-foreground">{t('descriptionPlaceholder')}</span>
                    )}
                  </div>
                )}
              </div>

              {/* Checklist */}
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

              {/* Attachments */}
              {card.attachments && card.attachments.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center space-x-3">
                    <Paperclip className="w-5 h-5 text-muted-foreground" />
                    <h3 className="font-semibold text-foreground">{t('attachments')} ({card.attachments.length})</h3>
                    {!readOnly && (
                      <Button 
                        variant="ghost" 
                        size="sm"
                        onClick={() => setShowAttachmentModal(true)}
                      >
                        {t('add')}
                      </Button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {card.attachments.map((attachment, index) => {
                      const isImage = attachment.mimeType?.startsWith('image/')
                      const isLink = attachment.mimeType === 'link'

                      return (
                        <div key={attachment.id || index} className="flex items-center space-x-3 p-3 border border-transparent rounded hover:border-border/50 transition-all duration-200">
                          {isImage ? (
                            <a
                              href={attachment.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block w-16 h-16 flex-shrink-0 overflow-hidden rounded border border-border"
                              aria-label={t('openFullSize', { name: attachment.name })}
                            >
                              <img
                                src={attachment.url}
                                alt={attachment.name}
                                className="w-full h-full object-cover"
                                loading="lazy"
                              />
                            </a>
                          ) : (
                            <div className="w-10 h-10 bg-purple-100 dark:bg-purple-900/30 rounded flex items-center justify-center flex-shrink-0">
                              {isLink ? (
                                <LinkIcon className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                              ) : (
                                <Paperclip className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                              )}
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            {isLink ? (
                              <a
                                href={attachment.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium text-foreground underline truncate block"
                              >
                                {attachment.name}
                              </a>
                            ) : (
                              <p className="font-medium text-foreground truncate">{attachment.name}</p>
                            )}
                            <p className="text-sm text-muted-foreground">
                              {t('addedOn', { date: format.date(attachment.uploadedAt) })}
                            </p>
                          </div>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" aria-label={t('attachmentActions')}>
                                <MoreHorizontal className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent>
                              {!isLink && (
                                <DropdownMenuItem
                                  onClick={() => handleDownload(attachment)}
                                  className="cursor-pointer"
                                >
                                  <Download className="w-4 h-4 mr-2" />
                                  {t('download')}
                                </DropdownMenuItem>
                              )}
                              {!readOnly && (
                                <DropdownMenuItem 
                                  onClick={() => handleRemoveAttachment(attachment.id)}
                                  className="cursor-pointer text-destructive focus:text-destructive"
                                >
                                  <Trash2 className="w-4 h-4 mr-2" />
                                  {t('remove')}
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Comments */}
              <div className="space-y-4">
                <div className="flex items-center space-x-3">
                  <MessageSquare className="w-5 h-5 text-muted-foreground" />
                  <h3 className="font-semibold text-foreground">{t('comments')}</h3>
                </div>

                {/* Add Comment */}
                <div className="flex space-x-3">
                  <Avatar className="w-8 h-8">
                    <AvatarFallback className="bg-blue-500 text-white text-xs">
                      {session?.user?.name?.charAt(0) || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 space-y-2">
                    <MentionComposer
                      value={newComment}
                      onChange={(text, mentionIds) => { setNewComment(text); setNewCommentMentionIds(mentionIds) }}
                      people={mentionPeople}
                      placeholder={t('commentPlaceholder')}
                      className="min-h-[80px]"
                      disabled={readOnly}
                      onMenuOpenChange={setMentionMenuOpen}
                    />
                    <Button size="sm" onClick={handleAddComment} disabled={readOnly || !newComment.trim()}>
                      {t('save')}
                    </Button>
                  </div>
                </div>

                {/* Comments List */}
                <div className="space-y-4">
                  {isLoadingComments ? (
                    <div className="flex items-center justify-center py-4">
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      <span className="text-sm text-muted-foreground">{t('loadingComments')}</span>
                    </div>
                  ) : commentsFailed ? (
                    <div role="alert" className="text-center py-4 text-sm text-destructive">
                      {t('commentsLoadFailed')}
                    </div>
                  ) : comments.length === 0 ? (
                    <div className="text-center py-4 text-sm text-muted-foreground">
                      {t('noComments')}
                    </div>
                  ) : (
                    comments.map((comment) => {
                      const mayDelete = canDeleteComment(session?.user, comment)
                      const confirming = confirmingCommentId === comment.id
                      const deleting = deletingCommentId === comment.id
                      return (
                      <div key={comment.id} className="flex space-x-3">
                        <Avatar className="w-8 h-8">
                          <AvatarFallback className="bg-blue-500 text-white text-xs">
                            {comment.author?.name?.charAt(0) || 'U'}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1">
                          <div className="border border-transparent rounded p-3 hover:border-border/50 transition-all duration-200">
                            <div className="flex items-center justify-between mb-2 gap-2">
                              <span className="font-medium text-sm text-foreground">
                                {comment.author?.name || t('unknownUser')}
                              </span>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-xs text-muted-foreground">
                                  {format.relative(comment.createdAt)}
                                </span>
                                {mayDelete && !confirming && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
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
                                ? <span key={index} className="rounded bg-primary/15 px-0.5 font-medium text-primary">{segment.text}</span>
                                : <span key={index}>{segment.text}</span>)}
                            </p>
                            {mayDelete && confirming && (
                              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-muted/60 px-3 py-2 text-sm">
                                <span className="text-muted-foreground">{t('deleteCommentConfirm')}</span>
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="sm"
                                  className="h-7"
                                  disabled={deleting}
                                  onClick={() => void handleDeleteComment(comment.id)}
                                >
                                  {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t('deleteComment')}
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
                      </div>
                      )
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Sidebar */}
            <div className="space-y-4">
              {/* Current Members */}
              {memberIds.length > 0 && (
                <div>
                  <h3 className="font-semibold text-foreground mb-3">{t('members')}</h3>
                  <div className="space-y-2">
                    {memberIds.map((memberId) => {
                      const member = membersById.get(memberId)
                      const displayName = member ? `${member.name} ${member.surname}`.trim() : '—'
                      return (
                        <div key={memberId} className="flex items-center justify-between border border-transparent rounded-lg p-2 hover:border-border/50 transition-all duration-200">
                          <div className="flex items-center space-x-2">
                            <Avatar className="w-6 h-6">
                              <AvatarFallback className="bg-blue-500 text-white text-xs">
                                {displayName.charAt(0).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <span className="text-sm font-medium text-foreground">{displayName}</span>
                          </div>
                          {!readOnly && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 w-6 p-0 hover:bg-muted-foreground/20"
                              aria-label={t('removeMember')}
                              onClick={() => handleRemoveMember(memberId)}
                            >
                              <X className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Scope */}
              <div>
                <h3 className="font-semibold text-foreground mb-3">{t('scope')}</h3>
                <div className="space-y-2">
                  {SCOPES.map((scope) => {
                    // Only administrators and directors may add the administrative scope.
                    const disabled = readOnly || (scope === 'administrative' && !scopes.includes(scope) && !mayManageAdministrative)
                    return (
                      <div key={scope} className="flex items-center space-x-2">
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
              </div>

              {/* Accounting: only administrators and accountants get this box (and the amounts behind it) */}
              {hasAccountingScope && canAccessAccounting(session?.user) && boardId && (
                <div>
                  <h3 className="font-semibold text-foreground mb-3">{t('accounting')}</h3>
                  <CardAccountingBox
                    cardId={card.id}
                    boardId={boardId}
                    reloadKey={accountingReloadKey}
                    readOnly={readOnly}
                  />
                </div>
              )}

              {/* Status */}
              <div>
                <h3 className="font-semibold text-foreground mb-3">{t('status')}</h3>
                <Select
                  value={card.status ?? NO_STATUS}
                  disabled={readOnly}
                  onValueChange={handleStatusChange}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_STATUS}>{tStatus('none')}</SelectItem>
                    {CARD_STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>{tStatus(status)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <h3 className="font-semibold text-foreground mb-3">{t('addToCard')}</h3>
                <div className="space-y-2">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" className="w-full justify-start" size="sm" disabled={readOnly}>
                        <User className="w-4 h-4 mr-2" />
                        {t('members')}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-56">
                      <div className="p-2">
                        <Input placeholder={t('searchMembers')} className="mb-2" />
                        <p className="text-xs font-medium text-foreground mb-2">{t('availableMembers')}</p>
                        {isLoadingMembers ? (
                          <div className="flex items-center justify-center py-4">
                            <Loader2 className="w-4 h-4 animate-spin mr-2" />
                            <span className="text-sm text-muted-foreground">{t('loading')}</span>
                          </div>
                        ) : availableMembers.length === 0 ? (
                          <div className="text-center py-4">
                            <p className="text-sm text-muted-foreground">{t('noAvailableMembers')}</p>
                          </div>
                        ) : (
                          availableMembers.map((member) => {
                            const isAlreadyMember = memberIds.includes(member.id)

                            return (
                              <DropdownMenuItem 
                                key={member.id} 
                                className="flex items-center space-x-2"
                                disabled={isAlreadyMember}
                                onClick={() => handleAddMember(member.id)}
                              >
                                <Avatar className="w-6 h-6">
                                  <AvatarFallback className="bg-blue-500 text-white text-xs">
                                    {member.name?.charAt(0) || 'U'}
                                  </AvatarFallback>
                                </Avatar>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium truncate">
                                    {member.name} {member.surname}
                                  </p>
                                  <p className="text-xs text-muted-foreground truncate">
                                    {member.position || member.email}
                                  </p>
                                </div>
                              </DropdownMenuItem>
                            )
                          })
                        )}
                      </div>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Button 
                    variant="ghost" 
                    className="w-full justify-start" 
                    size="sm"
                    disabled={readOnly}
                    onClick={handleAddChecklistItem}
                  >
                    <CheckSquare className="w-4 h-4 mr-2" />
                    {t('checklist')}
                  </Button>

                  <Button 
                    variant="ghost" 
                    className="w-full justify-start" 
                    size="sm"
                    disabled={readOnly}
                    onClick={() => setShowDatePicker(true)}
                  >
                    <Clock className="w-4 h-4 mr-2" />
                    {t('dates')}
                  </Button>

                  <Button 
                    variant="ghost" 
                    className="w-full justify-start" 
                    size="sm"
                    disabled={readOnly}
                    onClick={() => setShowAttachmentModal(true)}
                  >
                    <Paperclip className="w-4 h-4 mr-2" />
                    {t('attachment')}
                  </Button>
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-foreground mb-3">{t('actions')}</h3>
                <div className="space-y-2">
                  <Button
                    variant="ghost"
                    className="w-full justify-start"
                    size="sm"
                    disabled={readOnly || isArchiving || !onArchive}
                    onClick={handleArchive}
                  >
                    {isArchiving ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Archive className="w-4 h-4 mr-2" />
                    )}
                    {t('archive')}
                  </Button>

                  <Button
                    variant="ghost"
                    className="w-full justify-start text-red-600 hover:text-red-700"
                    size="sm"
                    disabled={readOnly || !onDelete}
                    onClick={() => setShowDeleteDialog(true)}
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    {t('delete')}
                  </Button>
                </div>
              </div>
            </div>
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
