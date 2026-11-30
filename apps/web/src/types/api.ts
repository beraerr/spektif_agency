/**
 * API request/response types and DTOs
 */
import type { Attachment, CardStatus, ChecklistItem, Currency, Scope } from './board'
import type { EmployeeLevel } from './user'

// Generic API Response wrapper
export interface ApiResponse<T> {
  data?: T
  error?: string
  message?: string
}

// Pagination
export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

// File Upload Response
export interface FileUploadResponse {
  id: string
  fileName: string
  url: string
  size: number
  mimeType: string
}

// Create/Update DTOs
export interface CreateBoardDto {
  organizationId: string
  title: string
  description?: string
  color?: string
  userId?: string
}

export interface UpdateBoardDto {
  title?: string
  description?: string
  color?: string
  members?: string[]
  pinned?: boolean
  deleted?: boolean
}

export interface CreateListDto {
  boardId: string
  title: string
}

export interface UpdateListDto {
  boardId?: string
  title?: string
  position?: number
  isDone?: boolean
  clientId?: string | null
}

export interface CreateCardDto {
  boardId: string
  listId: string
  title: string
  description?: string
  dueDate?: string
}

export interface UpdateCardDto {
  title?: string
  description?: string
  dueDate?: string
  listId?: string
  position?: number
  attachments?: Attachment[]
  checklist?: ChecklistItem[]
  scopes?: Scope[]
  status?: CardStatus | null
  amount?: number | null
  currency?: Currency | null
}

export interface CreateEmployeeDto {
  organizationId: string
  email: string
  name: string
  surname: string
  position: string
  phone?: string
  role: string
  level?: EmployeeLevel
  password?: string
}

export interface CreateClientDto {
  organizationId: string
  name: string
  email: string
  phone?: string
  company?: string
  address?: string
  notes?: string
  password?: string
}

// Deadlines and client cards (see functions: getUpcomingDeadlines, getClientCards)
export interface UpcomingDeadline {
  cardId: string
  title: string
  boardId: string
  boardTitle: string
  listTitle: string
  dueDate: string
  memberIds: string[]
  overdue: boolean
}

export interface ClientCard {
  cardId: string
  title: string
  description: string
  status: CardStatus | null
  boardTitle: string
  listTitle: string
  listIsDone: boolean
  dueDate: string | null
  attachmentCount: number
}

export interface ClientWorkLogAttachment {
  id: string
  name: string
  url: string
  mimeType: string
  size: number
}

// One card of a list assigned to the client (see functions: getClientWorkLog)
export interface ClientWorkLogEntry {
  cardId: string
  title: string
  description: string
  status: CardStatus | null
  boardTitle: string
  listTitle: string
  listIsDone: boolean
  dueDate: string | null
  createdAt: string | null
  attachments: ClientWorkLogAttachment[]
}

export type AccountingEntryStatus = 'active' | 'removed'

// Card history entry (see functions: getAccountingEntries)
export interface AccountingEntry {
  id: string
  cardId: string
  boardId: string
  title: string
  amount: number | null
  currency: Currency | null
  status: AccountingEntryStatus
  createdAt: string | null
  createdBy: string
}
