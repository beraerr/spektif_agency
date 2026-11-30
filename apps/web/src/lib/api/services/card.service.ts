/**
 * Card API Service - Handles card operations
 */
import { BaseApiService } from './base-api'
import type { Card, CreateCardDto, UpdateCardDto, Comment } from '@/types'

export class CardService extends BaseApiService {
  async getCards(filters?: {
    listId?: string
    boardId?: string
    userId?: string
  }): Promise<Card[]> {
    const params = new URLSearchParams()
    if (filters?.listId) params.append('listId', filters.listId)
    if (filters?.boardId) params.append('boardId', filters.boardId)
    if (filters?.userId) params.append('userId', filters.userId)

    return this.request<Card[]>(`/getCards?${params.toString()}`)
  }

  async createCard(data: CreateCardDto): Promise<Card> {
    return this.request<Card>('/createCard', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateCard(cardId: string, boardId: string, data: UpdateCardDto): Promise<Card> {
    return this.request<Card>('/updateCard', {
      method: 'POST',
      body: JSON.stringify({
        id: cardId,
        boardId,
        actorId: await this.getActorId(),
        ...data
      }),
    })
  }

  async deleteCard(cardId: string, boardId: string): Promise<void> {
    await this.request('/deleteCard', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId, actorId: await this.getActorId() }),
    })
  }

  async archiveCard(cardId: string, boardId: string): Promise<void> {
    await this.request('/archiveCard', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId, actorId: await this.getActorId() }),
    })
  }

  async restoreCard(cardId: string, boardId: string): Promise<void> {
    await this.request('/restoreCard', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId, actorId: await this.getActorId() }),
    })
  }

  async getArchivedCards(boardId: string): Promise<Card[]> {
    const params = new URLSearchParams({ boardId, actorId: await this.getActorId() })
    return this.request<Card[]>(`/getArchivedCards?${params.toString()}`)
  }

  async moveCard(cardId: string, data: {
    listId: string
    position: number
    boardId: string
  }): Promise<Card> {
    return this.request<Card>('/moveCard', {
      method: 'POST',
      body: JSON.stringify({
        cardId: cardId,
        actorId: await this.getActorId(),
        ...data
      }),
    })
  }

  async addCardMember(cardId: string, boardId: string, userId: string): Promise<void> {
    return this.request('/addCardMember', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId, userId, actorId: await this.getActorId() }),
    })
  }

  async removeCardMember(cardId: string, boardId: string, userId: string): Promise<void> {
    return this.request('/removeCardMember', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId, userId, actorId: await this.getActorId() }),
    })
  }

  async uploadFile(boardId: string, cardId: string, file: File): Promise<{
    id: string
    fileName: string
    url: string
    size: number
    mimeType: string
  }> {
    const reader = new FileReader()
    const base64Promise = new Promise<string>((resolve, reject) => {
      reader.onload = () => {
        const result = reader.result as string
        const base64Content = result.split(',')[1]
        resolve(base64Content)
      }
      reader.onerror = reject
    })
    
    reader.readAsDataURL(file)
    const base64Content = await base64Promise

    return this.request('/uploadFile', {
      method: 'POST',
      body: JSON.stringify({
        boardId,
        cardId,
        fileName: file.name,
        fileType: file.type,
        fileData: base64Content,
        actorId: await this.getActorId()
      }),
    })
  }

  async getCardAttachments(cardId: string, boardId: string) {
    return this.request(`/getCardAttachments?cardId=${cardId}&boardId=${boardId}`)
  }

  async removeCardAttachment(cardId: string, boardId: string, attachmentId: string): Promise<void> {
    return this.request('/removeCardAttachment', {
      method: 'POST',
      body: JSON.stringify({
        cardId,
        boardId,
        attachmentId,
        actorId: await this.getActorId()
      }),
    })
  }

  async createComment(cardId: string, boardId: string, text: string, authorId: string, authorName: string) {
    return this.request<Comment>('/createComment', {
      method: 'POST',
      body: JSON.stringify({
        cardId,
        boardId,
        text,
        authorId,
        authorName,
        actorId: await this.getActorId()
      }),
    })
  }

  async getComments(cardId: string, boardId: string) {
    const actorId = await this.getActorId()
    return this.request<Comment[]>(
      `/getComments?cardId=${cardId}&boardId=${boardId}&actorId=${encodeURIComponent(actorId)}`
    )
  }

  async deleteComment(commentId: string, cardId: string, boardId: string): Promise<void> {
    return this.request('/deleteComment', {
      method: 'POST',
      body: JSON.stringify({
        commentId,
        cardId,
        boardId,
        actorId: await this.getActorId()
      }),
    })
  }
}

export const cardService = new CardService()
