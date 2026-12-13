import { cache, cacheKeys, cacheTTL } from './cache'
import type {
  UpcomingDeadline,
  ClientCard,
  ClientCardDetail,
  ClientInvoice,
  ClientWorkLogEntry,
  PayInvoiceRequest,
  AccountingEntriesResponse,
  AccountingEntry,
  AccountingEntryInput,
  PayrollResponse,
  UpdateCardDto,
  UpdateListDto,
  CreateCalendarItemDto,
  UpdateCalendarItemDto,
} from '@/types/api'
import type { Card, Comment, EmployeeLevel, Salary } from '@/types'
import { config } from './config'
import { getApiToken, getCurrentUserId, signOutEverywhere } from './auth-client'

/**
 * An answer of the backend that was not a success (status 0 = the request never arrived).
 * `code` is the stable error code of the backend (see lib/errors.ts); `message` is English and meant for logs.
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string | null
  readonly params: Record<string, string | number> | null

  constructor(message: string, status: number, code: string | null = null, params: Record<string, string | number> | null = null) {
    super(message)
    this.status = status
    this.code = code
    this.params = params
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string; params?: Record<string, string | number> }
}

/** Answer of createEmployee / createClient: the temporary password is shown to the administrator once. */
interface CreatedUser {
  id: string
  tempPassword: string
}

/** What every staff member gets from getEmployees (administrators and accountants get more). */
export interface StaffSummary {
  id: string
  name: string
  surname?: string
  role: string
  position?: string
  phone?: string
  avatar?: string | null
  email?: string
  username?: string
  level?: string
  /** Present only for administrators and accountants. */
  salary?: Salary
}

/** What every staff member gets from getClients. */
export interface ClientSummary {
  id: string
  name: string
  company?: string
  email?: string
  username?: string
  brandColor?: string | null
  role?: string
  phone?: string
  address?: string
  notes?: string
  status?: string
  /** Present for administrators who manage clients. */
  projects?: number
}

/** Board document fields used by background helpers. */
export interface BoardSummary {
  id: string
  title?: string
  backgroundUrl?: string | null
  members?: string[]
}

class ApiClient {
  private async getAuthHeaders() {
    // The Firebase SDK keeps the ID token fresh; the backend verifies it on every call.
    const token = await getApiToken()
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const headers = await this.getAuthHeaders()
    const url = `${config.functionsBaseUrl}${endpoint}`

    let response: Response
    try {
      response = await fetch(url, {
        ...options,
        headers: { ...headers, ...options.headers },
      })
    } catch (error) {
      console.error(`[API] Network error on ${options.method || 'GET'} ${endpoint}:`, error)
      throw new ApiError(
        error instanceof Error ? error.message : 'Network error',
        0,
        'NETWORK_ERROR'
      )
    }

    if (!response.ok) {
      const errorText = await response.text()
      let body: ErrorBody = {}
      try {
        body = JSON.parse(errorText) as ErrorBody
      } catch (parseError) {
        console.error(`[API] ${options.method || 'GET'} ${endpoint}: the error response is not JSON:`, parseError, errorText)
      }
      console.error(`[API] ${options.method || 'GET'} ${endpoint} failed with ${response.status}:`, body.error ?? errorText)
      if (response.status === 401) {
        // The backend does not accept our Firebase session any more.
        signOutEverywhere().catch(signOutError => console.error('[auth] Sign-out failed:', signOutError))
      }
      throw new ApiError(
        body.error?.message ?? `API error: ${response.status} ${response.statusText}`,
        response.status,
        body.error?.code ?? null,
        body.error?.params ?? null
      )
    }

    return response.json() as Promise<T>
  }

  // Organizations
  async getOrganizations() {
    return this.request('/getOrganizations')
  }

  async createEmployee(data: {
    email: string
    username?: string
    name: string
    surname: string
    position: string
    phone: string
    role: string
    level?: EmployeeLevel
    salary?: Salary
  }) {
    return this.request<CreatedUser>('/createEmployee', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async getEmployees() {
    // The backend adds salaries to the response only for ADMIN and ACCOUNTANT.
    return this.request<StaffSummary[]>('/getEmployees')
  }

  // Clients
  async getClients() {
    return this.request<ClientSummary[]>('/getClients')
  }

  // Chat
  async createDirectChannel(userId: string) {
    return this.request<{ id: string }>('/createDirectChannel', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    })
  }

  async updateClientChannelMembers(clientId: string, staffIds: string[]) {
    return this.request<{ id: string; memberIds: string[] }>('/updateClientChannelMembers', {
      method: 'POST',
      body: JSON.stringify({ clientId, staffIds }),
    })
  }

  async createClient(data: {
    name: string
    email: string
    username?: string
    phone?: string
    company?: string
    address?: string
    notes?: string
  }) {
    return this.request<CreatedUser>('/createClient', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateClient(clientId: string, data: Partial<{
    name: string
    email: string
    username: string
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
        id: clientId,
        ...data
      }),
    })
  }

  async deleteClient(clientId: string) {
    return this.request('/deleteClient', {
      method: 'POST',
      body: JSON.stringify({
        id: clientId
      }),
    })
  }

  async updateEmployee(employeeId: string, data: Partial<{
    name: string
    surname: string
    email: string
    username: string
    position: string
    role: string
    level: EmployeeLevel
    password?: string
    salary: Salary | null
  }>) {
    return this.request('/updateEmployee', {
      method: 'POST',
      body: JSON.stringify({
        id: employeeId,
        ...data
      }),
    })
  }

  async deleteEmployee(employeeId: string) {
    return this.request('/deleteEmployee', {
      method: 'POST',
      body: JSON.stringify({
        id: employeeId
      }),
    })
  }

  // Boards (the lists of boards are read live from Firestore, see hooks/use-live-boards)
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
    const cached = forceRefresh ? null : cache.get<BoardSummary>(cacheKey)
    if (cached) return cached

    const data = await this.request<BoardSummary>(`/getBoard?boardId=${encodeURIComponent(boardId)}`)
    cache.set(cacheKey, data, cacheTTL.medium)
    return data
  }

  async createBoard(data: {
    title: string
    description?: string
    color?: string
  }) {
    return this.request<{ id: string }>('/createBoard', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateBoard(boardId: string, data: Partial<{
    title: string
    description: string
    color: string
    members: string[]
    pinned: boolean
    deleted: boolean
  }>) {
    return this.request('/updateBoard', {
      method: 'POST',
      body: JSON.stringify({
        id: boardId,
        ...data
      }),
    })
  }

  async deleteBoard(boardId: string) {
    return this.request('/updateBoard', {
      method: 'POST',
      body: JSON.stringify({
        id: boardId,
        deleted: true
      }),
    })
  }

  async pinBoard(boardId: string, pinned: boolean) {
    return this.request('/updateBoard', {
      method: 'POST',
      body: JSON.stringify({
        id: boardId,
        pinned: pinned
      }),
    })
  }

  // Lists
  async createList(data: {
    boardId: string
    title: string
    /** Where the list goes; the backend defaults to 0 (the front). */
    position?: number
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
  async getCards(filters: { boardId: string }) {
    const params = new URLSearchParams({ boardId: filters.boardId })

    return this.request(`/getCards?${params.toString()}`)
  }

  async createCard(data: {
    boardId: string
    listId: string
    title: string
    description?: string
    dueDate?: string
    /** Where the card goes in its list; the backend defaults to 0 (the top). */
    position?: number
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
      }),
    })
  }

  async archiveCard(cardId: string, boardId: string) {
    return this.request('/archiveCard', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId }),
    })
  }

  async restoreCard(cardId: string, boardId: string) {
    return this.request('/restoreCard', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId }),
    })
  }

  async getArchivedCards(boardId: string): Promise<Card[]> {
    const params = new URLSearchParams({ boardId })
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
        ...data
      }),
    })
  }

  /** `null` removes the background. */
  async updateBoardBackground(boardId: string, backgroundUrl: string | null) {
    return this.request('/updateBoardBackground', {
      method: 'POST',
      body: JSON.stringify({ boardId, backgroundUrl }),
    })
  }

  async prepareBoardBackgroundUpload(
    boardId: string,
    body: { size: number; contentType: string }
  ): Promise<{ objectPath: string; maxBytes: number }> {
    return this.request('/prepareBoardBackgroundUpload', {
      method: 'POST',
      body: JSON.stringify({ boardId, ...body }),
    })
  }

  // Card Members
  async addCardMember(cardId: string, boardId: string, userId: string) {
    return this.request('/addCardMember', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId, userId }),
    })
  }

  async removeCardMember(cardId: string, boardId: string, userId: string) {
    return this.request('/removeCardMember', {
      method: 'POST',
      body: JSON.stringify({ cardId, boardId, userId }),
    })
  }

  // Deadlines and client cards
  async getUpcomingDeadlines(days?: number): Promise<UpcomingDeadline[]> {
    const params = new URLSearchParams()
    if (days !== undefined) params.append('days', String(days))
    return this.request<UpcomingDeadline[]>(`/getUpcomingDeadlines?${params.toString()}`)
  }

  async getClientCards(): Promise<ClientCard[]> {
    return this.request<ClientCard[]>('/getClientCards')
  }

  async getClientCard(boardId: string, cardId: string): Promise<ClientCardDetail> {
    const params = new URLSearchParams({ boardId, cardId })
    return this.request<ClientCardDetail>(`/getClientCard?${params.toString()}`)
  }

  async getClientWorkLog(): Promise<ClientWorkLogEntry[]> {
    return this.request<ClientWorkLogEntry[]>('/getClientWorkLog')
  }

  async getClientInvoices(): Promise<ClientInvoice[]> {
    return this.request<ClientInvoice[]>('/getClientInvoices')
  }

  /** Demo payment: only the invoice id, the last four digits and the brand are sent. */
  async payClientInvoiceDemo(payment: PayInvoiceRequest): Promise<ClientInvoice> {
    return this.request<ClientInvoice>('/payClientInvoiceDemo', {
      method: 'POST',
      body: JSON.stringify(payment),
    })
  }

  // Accounting (ADMIN and ACCOUNTANT only; everyone else gets 403)
  async getAccountingEntries(organizationId: string): Promise<AccountingEntriesResponse> {
    const params = new URLSearchParams({ organizationId })
    return this.request<AccountingEntriesResponse>(`/getAccountingEntries?${params.toString()}`)
  }

  async getCardAccounting(cardId: string, boardId: string): Promise<AccountingEntriesResponse> {
    const params = new URLSearchParams({ cardId, boardId })
    return this.request<AccountingEntriesResponse>(`/getCardAccounting?${params.toString()}`)
  }

  async createAccountingEntry(organizationId: string, data: Required<Omit<AccountingEntryInput, 'note'>> & { note?: string }): Promise<AccountingEntry> {
    return this.request<AccountingEntry>('/createAccountingEntry', {
      method: 'POST',
      body: JSON.stringify({ organizationId, ...data }),
    })
  }

  async updateAccountingEntry(organizationId: string, id: string, data: AccountingEntryInput): Promise<AccountingEntry> {
    return this.request<AccountingEntry>('/updateAccountingEntry', {
      method: 'POST',
      body: JSON.stringify({ organizationId, id, ...data }),
    })
  }

  async deleteAccountingEntry(organizationId: string, id: string) {
    return this.request('/deleteAccountingEntry', {
      method: 'POST',
      body: JSON.stringify({ organizationId, id }),
    })
  }

  async getPayroll(organizationId: string): Promise<PayrollResponse> {
    const params = new URLSearchParams({ organizationId })
    return this.request<PayrollResponse>(`/getPayroll?${params.toString()}`)
  }

  // Comments
  async getComments(cardId: string, boardId: string): Promise<Comment[]> {
    const params = new URLSearchParams({ cardId, boardId })
    return this.request<Comment[]>(`/getComments?${params.toString()}`)
  }

  async createComment(
    cardId: string,
    boardId: string,
    text: string,
    mentionIds: string[] = [],
    visibleToClient?: boolean
  ): Promise<Comment> {
    return this.request<Comment>('/createComment', {
      method: 'POST',
      body: JSON.stringify({
        cardId,
        boardId,
        text,
        mentionIds,
        ...(visibleToClient === undefined ? {} : { visibleToClient }),
      }),
    })
  }

  async deleteComment(commentId: string, cardId: string, boardId: string) {
    return this.request('/deleteComment', {
      method: 'POST',
      body: JSON.stringify({ commentId, cardId, boardId }),
    })
  }

  // Calendar items. The live listeners deliver the result to every open window.
  async createCalendarItem(data: CreateCalendarItemDto) {
    return this.request('/createCalendarItem', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateCalendarItem(boardId: string, itemId: string, data: UpdateCalendarItemDto) {
    return this.request('/updateCalendarItem', {
      method: 'POST',
      body: JSON.stringify({ boardId, itemId, ...data }),
    })
  }

  async deleteCalendarItem(boardId: string, itemId: string) {
    return this.request('/deleteCalendarItem', {
      method: 'POST',
      body: JSON.stringify({ boardId, itemId }),
    })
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
      }),
    })
  }

  // NOTE: Chat endpoints not implemented yet
  // TODO: Implement when needed:
  // - Chat system (getConversations, createConversation, getMessages, sendMessage)
}

export const apiClient = new ApiClient()
