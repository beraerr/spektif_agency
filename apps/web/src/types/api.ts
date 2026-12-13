/**
 * API request/response types and DTOs
 */
import type { Attachment, CardStatus, ChecklistItem, Currency, Scope } from './board'
import type { EmployeeLevel, Salary } from './user'
import type { CalendarItemType } from './calendar'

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
  // Only accepted from ADMIN and ACCOUNTANT
  salary?: Salary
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
  boardId: string
  title: string
  description: string
  status: CardStatus | null
  boardTitle: string
  listTitle: string
  listIsDone: boolean
  dueDate: string | null
  attachmentCount: number
}

/** Full client-safe card from `getClientCard` (projects sheet). */
export interface ClientCardDetail {
  cardId: string
  boardId: string
  title: string
  description: string
  status: CardStatus | null
  boardTitle: string
  listTitle: string
  listIsDone: boolean
  dueDate: string | null
  checklistDone: number
  checklistTotal: number
  attachments: ClientWorkLogAttachment[]
  members: { id: string; name: string }[]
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

export const ACCOUNTING_TYPES = ['income', 'expense'] as const
export type AccountingType = typeof ACCOUNTING_TYPES[number]

export const ACCOUNTING_STATUSES = ['pending', 'paid'] as const
export type AccountingStatus = typeof ACCOUNTING_STATUSES[number]

export const PAYMENT_METHODS = ['card_demo'] as const
export type PaymentMethod = typeof PAYMENT_METHODS[number]

export const CARD_BRANDS = ['visa', 'mastercard', 'amex'] as const
export type CardBrand = typeof CARD_BRANDS[number]

/** An invoice as the client sees it (see functions: getClientInvoices). An invoice without an amount cannot be paid yet. */
export interface ClientInvoice {
  id: string
  title: string
  date: string | null
  amount: number | null
  currency: Currency
  status: AccountingStatus
  paidAt: string | null
  paymentMethod: PaymentMethod | null
  last4: string | null
  brand: CardBrand | null
}

/** Everything a demo payment sends: never the card number, expiry or CVC. */
export interface PayInvoiceRequest {
  invoiceId: string
  last4: string
  brand: CardBrand
}

// Accounting entry (see functions: getAccountingEntries). A card entry without an amount is "Amount missing".
export interface AccountingEntry {
  id: string
  type: AccountingType
  title: string
  amount: number | null
  currency: Currency
  date: string | null
  status: AccountingStatus
  source: 'card' | 'manual'
  cardId: string | null
  boardId: string | null
  boardTitle: string | null
  note: string | null
  createdAt: string | null
  createdBy: string
  updatedAt: string | null
  removed: boolean
  /** Set when the client paid the invoice through the portal's demo card form. */
  paidAt: string | null
  paymentMethod: PaymentMethod | null
  last4: string | null
  brand: CardBrand | null
}

export interface AccountingEntriesResponse {
  baseCurrency: Currency
  entries: AccountingEntry[]
}

// Editable fields of an entry (title only for manual entries; amount null clears a card entry's amount)
export interface AccountingEntryInput {
  title?: string
  type?: AccountingType
  amount?: number | null
  currency?: Currency
  date?: string
  status?: AccountingStatus
  note?: string | null
}

export interface PayrollEmployee {
  id: string
  name: string
  surname: string
  position: string
  salary: Salary
}

export interface PayrollResponse {
  baseCurrency: Currency
  employees: PayrollEmployee[]
}

// Entry of the organization's activity log (written by the backend; the web app reads it live from Firestore)
export const ACTIVITY_TYPES = [
  'project_created', 'employee_added', 'client_added', 'card_moved', 'payment_received', 'payment_overdue'
] as const
export type ActivityType = typeof ACTIVITY_TYPES[number]

export interface Activity {
  id: string
  type: ActivityType
  userName: string | null
  projectName: string | null
  timestamp: string | null
  metadata: Record<string, unknown> | null
}

// Calendar items (see functions: createCalendarItem, updateCalendarItem, deleteCalendarItem)
export interface CreateCalendarItemDto {
  boardId: string
  title: string
  description?: string
  /** `YYYY-MM-DD` */
  date: string
  type: CalendarItemType
  completed?: boolean
}

export interface UpdateCalendarItemDto {
  title?: string
  description?: string
  date?: string
  type?: CalendarItemType
  completed?: boolean
}
