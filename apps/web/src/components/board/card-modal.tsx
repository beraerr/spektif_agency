'use client'

import React, { useState, useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { useLocale, useTranslations } from 'next-intl'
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
import { apiClient } from '@/lib/api'
import { cardService } from '@/lib/api/services/card.service'
import { canEditCard, canManageAdministrative } from '@/lib/permissions'
import {
  CARD_STATUSES,
  CURRENCIES,
  DEFAULT_CURRENCY,
  SCOPES,
  type CardStatus,
  type ChecklistItem,
  type Comment,
  type Currency,
  type Scope
} from '@/types/board'
import { toast } from 'sonner'
import { invalidateDeadlines } from '@/hooks/use-deadlines'

interface CardModalProps {
  card: CardData | null
  isOpen: boolean
  onClose: () => void
  onUpdate?: (card: CardData) => void
  /** Archives the card; must throw when it fails. */
  onArchive?: (card: CardData) => Promise<void>
  /** Deletes the card; must throw when it fails. */
  onDelete?: (card: CardData) => Promise<void>
  boardId?: string
}

interface AvailableMember {
  id: string
  name: string
  surname: string
  email: string
  position: string
  avatar: string
}

// The Select component cannot hold an empty value, so "no status" gets a sentinel.
const NO_STATUS = 'none'

const DUE_SOON_DAYS = 2

export function CardModal({ card, isOpen, onClose, onUpdate, onArchive, onDelete, boardId }: CardModalProps) {
  const { data: session } = useSession()
  const locale = useLocale()
  const t = useTranslations('cardModal')
  const tScopes = useTranslations('scopes')
  const tStatus = useTranslations('cardStatus')
  const [title, setTitle] = useState(card?.title || '')
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [description, setDescription] = useState(card?.description || '')
  const [isEditingDescription, setIsEditingDescription] = useState(false)
  const [newComment, setNewComment] = useState('')
  // The checklist is stored on the card; every change is saved through onUpdate.
  const checklist = card?.checklist ?? []
  const [comments, setComments] = useState<Comment[]>([])
  const [isLoadingComments, setIsLoadingComments] = useState(false)

  const [showDatePicker, setShowDatePicker] = useState(false)
  const [showAttachmentModal, setShowAttachmentModal] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isArchiving, setIsArchiving] = useState(false)
  const [cardDueDate, setCardDueDate] = useState<Date | undefined>(
    card?.dueDate ? new Date(card.dueDate) : undefined
  )
  const [amount, setAmount] = useState(card?.amount !== undefined ? String(card.amount) : '')
  const [currency, setCurrency] = useState<Currency>(card?.currency ?? DEFAULT_CURRENCY)
  const [availableMembers, setAvailableMembers] = useState<AvailableMember[]>([])
  const [isLoadingMembers, setIsLoadingMembers] = useState(false)
  const organizationId = session?.user?.organizationId

  const readOnly = card ? !canEditCard(session?.user, card) : true
  const mayManageAdministrative = canManageAdministrative(session?.user)

  // Reset the local form state whenever another card is opened.
  useEffect(() => {
    setTitle(card?.title || '')
    setDescription(card?.description || '')
    setCardDueDate(card?.dueDate ? new Date(card.dueDate) : undefined)
    setAmount(card?.amount !== undefined ? String(card.amount) : '')
    setCurrency(card?.currency ?? DEFAULT_CURRENCY)
    setIsEditingTitle(false)
    setIsEditingDescription(false)
    setNewComment('')
  }, [card?.id])

  // Fetch comments when card opens
  useEffect(() => {
    const fetchComments = async () => {
      if (!card?.id || !boardId || !isOpen) return
      
      try {
        setIsLoadingComments(true)
        const fetchedComments = await cardService.getComments(card.id, boardId)
        setComments(fetchedComments || [])
      } catch (error) {
        console.error('Error fetching comments:', error)
        toast.error(t('commentsLoadFailed'))
        setComments([])
      } finally {
        setIsLoadingComments(false)
      }
    }

    if (isOpen && card?.id && boardId) {
      fetchComments()
    }
  }, [card?.id, boardId, isOpen])

  // Fetch available members when card changes
  useEffect(() => {
    const fetchAvailableMembers = async () => {
      if (!card?.id || !organizationId) return
      
      try {
        setIsLoadingMembers(true)
        // Get employees AND clients from the organization
        const [employees, clients] = await Promise.all([
          apiClient.getEmployees(organizationId) as Promise<any[]>,
          apiClient.getClients(organizationId) as Promise<any[]>
        ])
        
        const employeeMembers: AvailableMember[] = (employees || []).map(member => ({
          id: member.id,
          name: member.name,
          surname: member.surname || '',
          email: member.email,
          position: member.position || t('employee'),
          avatar: member.avatar || ''
        }))
        
        const clientMembers: AvailableMember[] = (clients || []).map(client => ({
          id: client.id,
          name: client.name,
          surname: '',
          email: client.email,
          position: t('client'),
          avatar: ''
        }))
        
        setAvailableMembers([...employeeMembers, ...clientMembers])
      } catch (error) {
        console.error('Error fetching available members:', error)
        toast.error(t('membersLoadFailed'))
        setAvailableMembers([])
      } finally {
        setIsLoadingMembers(false)
      }
    }

    if (card?.id && organizationId) {
      fetchAvailableMembers()
    }
  }, [card?.id, organizationId])

  const formatTimeAgo = (date: Date): string => {
    const seconds = Math.floor((Date.now() - date.getTime()) / 1000)
    const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })

    if (seconds < 60) return formatter.format(0, 'second')
    if (seconds < 3600) return formatter.format(-Math.floor(seconds / 60), 'minute')
    if (seconds < 86400) return formatter.format(-Math.floor(seconds / 3600), 'hour')
    if (seconds < 604800) return formatter.format(-Math.floor(seconds / 86400), 'day')

    return date.toLocaleDateString(locale)
  }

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
      invalidateDeadlines()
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
      invalidateDeadlines()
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
      const userId = session.user.id
      const userName = session.user.name || t('unknownUser')
      
      // Create comment in backend
      const createdComment = await cardService.createComment(
        card.id,
        boardId,
        newComment.trim(),
        userId,
        userName
      )

      // Add comment to local state
      setComments([...comments, createdComment])
      setNewComment('')
      toast.success(t('commentAdded'))
    } catch (error) {
      console.error('Error adding comment:', error)
      toast.error(t('commentAddFailed'))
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

  const handleToggleScope = (scope: Scope, checked: boolean) => {
    const nextScopes = checked
      ? Array.from(new Set([...scopes, scope]))
      : scopes.filter(existing => existing !== scope)
    onUpdate?.({ ...card, scopes: nextScopes })
  }

  const handleStatusChange = (value: string) => {
    const status = value === NO_STATUS ? undefined : (value as CardStatus)
    onUpdate?.({ ...card, status })
  }

  const handleSaveAccounting = () => {
    const trimmed = amount.trim()
    if (trimmed === '') {
      onUpdate?.({ ...card, amount: undefined, currency: undefined })
      return
    }
    const parsed = Number(trimmed)
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast.error(t('amountInvalid'))
      return
    }
    onUpdate?.({ ...card, amount: parsed, currency })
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
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-0">
        <DialogHeader className="flex-row items-start justify-between space-y-0 p-6 pb-0">
          <div className="flex-1 min-w-0">
            <DialogTitle className="sr-only">{t('title')}</DialogTitle>
            <DialogDescription className="sr-only">{title}</DialogDescription>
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
                    onClick={() => {
                      setIsEditingTitle(false)
                      onUpdate?.({ ...card, title: title.trim() })
                    }}
                  >
                    {t('save')}
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    onClick={() => {
                      setTitle(card.title)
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
                onClick={() => !readOnly && setIsEditingTitle(true)}
              >
                <h2 className="text-xl font-semibold text-foreground">
                  {title || t('titlePlaceholder')}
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
                          {cardDueDate.toLocaleDateString(locale, { month: 'short', day: 'numeric' })}, {cardDueDate.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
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
                      onClick={() => setIsEditingDescription(!isEditingDescription)}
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
                      <Button size="sm" onClick={() => {
                        setIsEditingDescription(false)
                        onUpdate?.({ ...card, description })
                      }}>
                        {t('save')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => {
                        setDescription(card.description || '')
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
                    onClick={() => !readOnly && setIsEditingDescription(true)}
                  >
                    {description ? (
                      <LinkifiedText text={description} className="text-sm text-foreground" />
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
                              {t('addedOn', { date: new Date(attachment.uploadedAt).toLocaleDateString(locale) })}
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
                    <Textarea
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      placeholder={t('commentPlaceholder')}
                      className="min-h-[80px]"
                      disabled={readOnly}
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
                  ) : comments.length === 0 ? (
                    <div className="text-center py-4 text-sm text-muted-foreground">
                      {t('noComments')}
                    </div>
                  ) : (
                    comments.map((comment) => (
                      <div key={comment.id} className="flex space-x-3">
                        <Avatar className="w-8 h-8">
                          <AvatarFallback className="bg-blue-500 text-white text-xs">
                            {comment.author?.name?.charAt(0) || 'U'}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1">
                          <div className="border border-transparent rounded p-3 hover:border-border/50 transition-all duration-200">
                            <div className="flex items-center justify-between mb-2">
                              <span className="font-medium text-sm text-foreground">
                                {comment.author?.name || t('unknownUser')}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {formatTimeAgo(new Date(comment.createdAt))}
                              </span>
                            </div>
                            <p className="text-sm text-foreground">{comment.text}</p>
                          </div>
                        </div>
                      </div>
                    ))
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

              {/* Accounting details */}
              {hasAccountingScope && (
                <div>
                  <h3 className="font-semibold text-foreground mb-3">{t('accounting')}</h3>
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <Label htmlFor="card-amount" className="text-xs">{t('amount')}</Label>
                      <Input
                        id="card-amount"
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={amount}
                        disabled={readOnly}
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">{t('currency')}</Label>
                      <Select
                        value={currency}
                        disabled={readOnly}
                        onValueChange={(value) => setCurrency(value as Currency)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CURRENCIES.map((code) => (
                            <SelectItem key={code} value={code}>{code}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button size="sm" className="w-full" disabled={readOnly} onClick={handleSaveAccounting}>
                      {t('save')}
                    </Button>
                  </div>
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
          onSave={(date) => {
            setCardDueDate(date)
            onUpdate?.({ ...card, dueDate: date.toISOString() })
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
