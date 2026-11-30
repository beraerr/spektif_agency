import { getSession } from 'next-auth/react'
import { cache, cacheKeys, cacheTTL } from './cache'
import type {
  UpcomingDeadline,
  ClientCard,
  ClientWorkLogEntry,
  AccountingEntriesResponse,
  AccountingEntry,
  AccountingEntryInput,
  PayrollResponse,
  UpdateCardDto,
  UpdateListDto
} from '@/types/api'
import type { Card, EmployeeLevel, Salary } from '@/types'
import { config } from './config'

class ApiClient {
  private async getAuthHeaders() {
    const session = await getSession()
    return {
      'Content-Type': 'application/json',
      ...((session?.user as any)?.backendToken && {
        Authorization: `Bearer ${(session?.user as any)?.backendToken}`
      })
    }
  }

  /**
   * Identity sent with every card-changing call. The backend resolves it in a
   * single place (`resolveActor`), which will switch to verified tokens in Phase 2.
   */
  private async getActorId(): Promise<string> {
    const session = await getSession()
    const actorId = session?.user?.id
    if (!actorId) {
      throw new Error('You must be signed in to do this')
    }
    return actorId
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const headers = await this.getAuthHeaders()
    const apiUrl = config.functionsBaseUrl
    
    try {
      console.log(`[API] ${options.method || 'GET'} ${apiUrl}${endpoint}`, options.body ? JSON.parse(options.body as string) : '')
      
      const response = await fetch(`${apiUrl}${endpoint}`, {
        ...options,
        headers: {
          ...headers,
          ...options.headers,
        },
      })

      console.log(`[API] Response status: ${response.status} ${response.statusText}`)

      if (!response.ok) {
        const errorText = await response.text()
        let errorData
        try {
          errorData = JSON.parse(errorText)
        } catch {
          errorData = { error: errorText }
        }
        console.error(`[API] Error response:`, errorData)
        const error = new Error(errorData.error || `API Error: ${response.status} ${response.statusText}`)
        ;(error as any).response = { data: errorData, status: response.status }
        throw error
      }

      const data = await response.json()
      console.log(`[API] Success response:`, data)
      return data
    } catch (error: any) {
      // If it's already our custom error, re-throw it
      if (error.response) {
        throw error
      }
      // Network errors
      console.error('[API] Network error:', error)
      const networkError = new Error(error.message || 'Network error occurred. Check if Firebase emulators are running.')
      ;(networkError as any).isNetworkError = true
      throw networkError
    }
  }

  // Authentication
  async login(email: string, password: string) {
    return this.request('/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })
  }

  // Organizations
  async getOrganizations(userId?: string) {
    if (userId) {
      return this.request(`/getOrganizations?userId=${userId}`)
    }
    return this.request('/getOrganizations')
  }

  async createEmployee(organizationId: string, data: {
    email: string
    name: string
    surname: string
    position: string
    phone: string
    role: string
    level?: EmployeeLevel
    password?: string
    salary?: Salary
  }) {
    return this.request('/createEmployee', {
      method: 'POST',
      body: JSON.stringify({
        organizationId,
        actorId: await this.getActorId(),
        ...data
      }),
    })
  }

  async getEmployees(organizationId: string) {
    // The backend adds salaries to the response only for ADMIN and ACCOUNTANT.
    const params = new URLSearchParams({ organizationId, actorId: await this.getActorId() })
    return this.request(`/getEmployees?${params.toString()}`)
  }

  // Clients
  async getClients(organizationId: string) {
    return this.request(`/getClients?organizationId=${organizationId}`)
  }

  async createClient(organizationId: string, data: {
    name: string
    email: string
    phone?: string
    company?: string
    address?: string
    notes?: string
    password?: string
  }) {
    return this.request('/createClient', {
      method: 'POST',
      body: JSON.stringify({
        organizationId,
        ...data
      }),
    })
  }

  async updateClient(organizationId: string, clientId: string, data: Partial<{
    name: string
    email: string
    phone: string
    company: string
    address: string
    notes: string
    status: string
    password?: string
  }>) {
    return this.request('/updateClient', {
      method: 'POST',
      body: JSON.stringify({
        organizationId,
        id: clientId,
        ...data
      }),
    })
  }

  async deleteClient(organizationId: string, clientId: string) {
    return this.request('/deleteClient', {
      method: 'POST',
      body: JSON.stringify({
        organizationId,
        id: clientId
      }),
    })
  }

  async updateEmployee(organizationId: string, employeeId: string, data: Partial<{
    name: string
    surname: string
    email: string
    position: string
    role: string
    level: EmployeeLevel
    password?: string
    salary: Salary | null
  }>) {
    return this.request('/updateEmployee', {
      method: 'POST',
      body: JSON.stringify({
        organizationId,
        actorId: await this.getActorId(),
        id: employeeId,
        ...data
      }),
    })
  }

  async deleteEmployee(organizationId: string, employeeId: string) {
    return this.request('/deleteEmployee', {
      method: 'POST',
      body: JSON.stringify({
        organizationId,
        id: employeeId
      }),
    })
  }

  // Boards
  async getBoards(userId: string, role?: string, clientId?: string) {
    const cacheKey = cacheKeys.boards(userId)
    const cached = cache.get(cacheKey)
    if (cached) {
      console.log('📦 Cache hit for boards')
      return cached
    }

    // Build query params
    const params = new URLSearchParams({ userId })
    if (role) params.append('role', role)
    if (clientId) params.append('clientId', clientId)

    const data = await this.request(`/getBoards?${params.toString()}`)
    cache.set(cacheKey, data, cacheTTL.medium)
    return data
  }

  async getEmployeeBoards(organizationId: string) {
    return this.request(`/getBoards?userId=${organizationId}`)
  }

  async assignUserToBoard(boardId: string, userId: string) {
    return this.request(`/updateBoard`, {
      method: 'POST',
      body: JSON.stringify({ 
        id: boardId,
        members: [userId] // This will need to be updated in Firebase Functions
      }),
    })
  }

  async getBoard(boardId: string, forceRefresh = false) {
    const cacheKey = cacheKeys.board(boardId)
    const cached = forceRefresh ? null : cache.get(cacheKey)
    if (cached) {
      console.log('📦 Cache hit for board')
      return cached
    }

    // The signed-in user decides whether administrative cards are included.
    const session = await getSession()
    const params = new URLSearchParams({ boardId })
    if (session?.user?.id) params.append('actorId', session.user.id)
    const data = await this.request(`/getBoard?${params.toString()}`)
    cache.set(cacheKey, data, cacheTTL.medium)
    return data
  }

  async createBoard(data: {
    organizationId: string
    title: string
    description?: string
    color?: string
    userId?: string
  }) {
    const result = await this.request('/createBoard', {
      method: 'POST',
      body: JSON.stringify(data),
    })
    
    // Invalidate boards cache for the user who created the board
    if (data.userId) {
      cache.delete(cacheKeys.boards(data.userId))
    }
    // Also invalidate all boards cache patterns to be safe
    cache.invalidatePattern('^boards_')
    return result
  }

  async updateBoard(boardId: string, data: Partial<{
    title: string
    description: string
    color: string
    members: string[]
    pinned: boolean
    deleted: boolean
  }>) {
    const result = await this.request('/updateBoard', {
      method: 'POST',
      body: JSON.stringify({
        id: boardId,
        ...data
      }),
    })
    
    // Invalidate boards cache after update
    cache.invalidatePattern('boards_')
    return result
  }

  async deleteBoard(boardId: string) {
    const result = await this.request('/updateBoard', {
      method: 'POST',
      body: JSON.stringify({
        id: boardId,
        deleted: true
      }),
    })
    
    // Invalidate boards cache so deleted board doesn't appear after refresh
    cache.invalidatePattern('boards_')
    
    return result
  }

  async pinBoard(boardId: string, pinned: boolean) {
    const result = await this.request('/updateBoard', {
      method: 'POST',
      body: JSON.stringify({
        id: boardId,
        pinned: pinned
      }),
    })
    
    // Invalidate boards cache
    cache.invalidatePattern('^boards_')
    return result
  }

  // Lists
  async createList(data: {
    boardId: string
    title: string
  }) {
    return this.request('/createList', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateList(listId: string, data: UpdateListDto) {
    return this.request('/updateList', {
      method: 'POST',
      body: JSON.stringify({
        id: listId,
        ...data
      }),
    })
  }

  async deleteList(listId: string, boardId: string) {
    return this.request('/deleteList', {
      method: 'POST',
      body: JSON.stringify({
        listId,
        boardId,
        actorId: await this.getActorId()
      }),
    })
  }

  async reorderLists(boardId: string, listOrders: { id: string; position: number }[]) {
    return this.request('/reorderLists', {
      method: 'POST',
      body: JSON.stringify({ 
        boardId,
        listOrders 
      }),
    })
  }

  // Cards
  async getCards(filters?: {
    listId?: string
    boardId?: string
    userId?: string
  }) {
    const params = new URLSearchParams()
    if (filters?.listId) params.append('listId', filters.listId)
    if (filters?.boardId) params.append('boardId', filters.boardId)
    if (filters?.userId) params.append('userId', filters.userId)
    const session = await getSession()
    if (session?.user?.id) params.append('actorId', session.user.id)

    return this.request(`/getCards?${params.toString()}`)
  }

  async createCard(data: {
    boardId: string
    listId: string
    title: string
    description?: string
    dueDate?: string
  }) {
    return this.request('/createCard', {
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

  async deleteCard(cardId: string, boardId: string) {
    return this.request('/deleteCard', {
      method: 'POST',
      body: JSON.stringify({
        cardId,
        boardId,
        actorId: await this.getActorId()
      }),
    })
  }

  async archiveCard(cardId: string, boardId: string) {
    return this.request('/archiveCard', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId, actorId: await this.getActorId() }),
    })
  }

  async restoreCard(cardId: string, boardId: string) {
    return this.request('/restoreCard', {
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
  }) {
    return this.request('/moveCard', {
      method: 'POST',
      body: JSON.stringify({
        cardId: cardId,
        actorId: await this.getActorId(),
        ...data
      }),
    })
  }

  async updateBoardBackground(boardId: string, backgroundUrl: string) {
    const result = await this.request('/updateBoardBackground', {
      method: 'POST',
      body: JSON.stringify({ boardId, backgroundUrl }),
    })
    
    // Invalidate boards cache to reflect background changes
    cache.invalidatePattern('^boards_')
    return result
  }

  async getCalendarEvents(boardId: string, startDate?: string, endDate?: string) {
    const params = new URLSearchParams({ boardId })
    if (startDate) params.append('startDate', startDate)
    if (endDate) params.append('endDate', endDate)
    const session = await getSession()
    if (session?.user?.id) params.append('actorId', session.user.id)
    
    return this.request(`/getCalendarEvents?${params.toString()}`)
  }

  // Card Members
  async addCardMember(cardId: string, boardId: string, userId: string) {
    return this.request('/addCardMember', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId, userId, actorId: await this.getActorId() }),
    })
  }

  async removeCardMember(cardId: string, boardId: string, userId: string) {
    return this.request('/removeCardMember', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId, userId, actorId: await this.getActorId() }),
    })
  }

  // Deadlines and client cards
  async getUpcomingDeadlines(organizationId: string, userId: string, days?: number): Promise<UpcomingDeadline[]> {
    const params = new URLSearchParams({ organizationId, userId })
    if (days !== undefined) params.append('days', String(days))
    return this.request<UpcomingDeadline[]>(`/getUpcomingDeadlines?${params.toString()}`)
  }

  async getClientCards(organizationId: string, clientId: string): Promise<ClientCard[]> {
    const params = new URLSearchParams({ organizationId, clientId })
    return this.request<ClientCard[]>(`/getClientCards?${params.toString()}`)
  }

  async getClientWorkLog(organizationId: string, clientId: string): Promise<ClientWorkLogEntry[]> {
    const params = new URLSearchParams({ organizationId, clientId })
    return this.request<ClientWorkLogEntry[]>(`/getClientWorkLog?${params.toString()}`)
  }

  // Accounting (ADMIN and ACCOUNTANT only; everyone else gets 403)
  async getAccountingEntries(organizationId: string): Promise<AccountingEntriesResponse> {
    const params = new URLSearchParams({ organizationId, actorId: await this.getActorId() })
    return this.request<AccountingEntriesResponse>(`/getAccountingEntries?${params.toString()}`)
  }

  async getCardAccounting(cardId: string, boardId: string): Promise<AccountingEntriesResponse> {
    const params = new URLSearchParams({ cardId, boardId, actorId: await this.getActorId() })
    return this.request<AccountingEntriesResponse>(`/getCardAccounting?${params.toString()}`)
  }

  async createAccountingEntry(organizationId: string, data: Required<Omit<AccountingEntryInput, 'note'>> & { note?: string }): Promise<AccountingEntry> {
    return this.request<AccountingEntry>('/createAccountingEntry', {
      method: 'POST',
      body: JSON.stringify({ organizationId, actorId: await this.getActorId(), ...data }),
    })
  }

  async updateAccountingEntry(organizationId: string, id: string, data: AccountingEntryInput): Promise<AccountingEntry> {
    return this.request<AccountingEntry>('/updateAccountingEntry', {
      method: 'POST',
      body: JSON.stringify({ organizationId, id, actorId: await this.getActorId(), ...data }),
    })
  }

  async deleteAccountingEntry(organizationId: string, id: string) {
    return this.request('/deleteAccountingEntry', {
      method: 'POST',
      body: JSON.stringify({ organizationId, id, actorId: await this.getActorId() }),
    })
  }

  async getPayroll(organizationId: string): Promise<PayrollResponse> {
    const params = new URLSearchParams({ organizationId, actorId: await this.getActorId() })
    return this.request<PayrollResponse>(`/getPayroll?${params.toString()}`)
  }

  // Card Attachments
  async getCardAttachments(cardId: string, boardId: string) {
    return this.request(`/getCardAttachments?cardId=${cardId}&boardId=${boardId}`)
  }

  async updateCardAttachments(cardId: string, boardId: string, attachmentId: string) {
    return this.request('/updateCardAttachments', {
      method: 'POST',
      body: JSON.stringify({
        cardId,
        boardId,
        attachmentId,
        actorId: await this.getActorId()
      }),
    })
  }

  async removeCardAttachment(cardId: string, boardId: string, attachmentId: string) {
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

  // File Upload
  async uploadFile(boardId: string, cardId: string, file: File): Promise<{
    id: string
    fileName: string
    url: string
    size: number
    mimeType: string
  }> {
    // Convert file to base64
    const reader = new FileReader()
    const base64Promise = new Promise<string>((resolve, reject) => {
      reader.onload = () => {
        const result = reader.result as string
        const base64Content = result.split(',')[1] // Remove data:type;base64, prefix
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

  // NOTE: Chat endpoints not implemented yet
  // TODO: Implement when needed:
  // - Chat system (getConversations, createConversation, getMessages, sendMessage)
}

export const apiClient = new ApiClient()

// Note: A new modular API structure is available at '@/lib/api/index'
// You can gradually migrate to: import { apiClient } from '@/lib/api/index'
// New structure: apiClient.boards.getBoards() instead of apiClient.getBoards()