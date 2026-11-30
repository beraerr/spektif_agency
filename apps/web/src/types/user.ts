/**
 * User and organization-related types
 */

import type { Currency } from './board'

export type UserRole = 'ADMIN' | 'EMPLOYEE' | 'CLIENT' | 'ACCOUNTANT'
export type MemberRole = 'ADMIN' | 'EDITOR' | 'VIEWER' | 'CLIENT_VIEW'

// Employee level, mirrored from the Firebase Functions (`EMPLOYEE_LEVELS`)
export const EMPLOYEE_LEVELS = ['director', 'manager', 'staff'] as const
export type EmployeeLevel = typeof EMPLOYEE_LEVELS[number]
export const DEFAULT_EMPLOYEE_LEVEL: EmployeeLevel = 'staff'

export function isEmployeeLevel(value: unknown): value is EmployeeLevel {
  return typeof value === 'string' && (EMPLOYEE_LEVELS as readonly string[]).includes(value)
}

// Monthly gross salary. Only present in responses for ADMIN and ACCOUNTANT.
export interface Salary {
  amount: number
  currency: Currency
}

// User Entity
export interface User {
  id: string
  email: string
  name: string
  surname?: string
  role: UserRole
  position?: string
  company?: string
  level?: EmployeeLevel
  organizationId?: string
  image?: string
  createdAt?: string
  updatedAt?: string
}

// Employee (extends User concept)
export interface Employee {
  id: string
  email: string
  name: string
  surname: string
  position: string
  phone?: string
  role: UserRole
  level: EmployeeLevel
  salary?: Salary
  organizationId: string
  createdAt?: string
  updatedAt?: string
}

// Client Entity
export interface Client {
  id: string
  name: string
  email: string
  phone?: string
  company?: string
  address?: string
  notes?: string
  status: 'active' | 'inactive'
  organizationId: string
  createdAt?: string
  updatedAt?: string
}

// Organization Entity
export interface Organization {
  id: string
  name: string
  slug?: string
  description?: string
  avatar?: string
  createdAt?: string
  updatedAt?: string
}
