import {
  Building2, CalendarDays, Kanban, LayoutDashboard, MessageSquare, Receipt, UserCheck, type LucideIcon
} from 'lucide-react'
import type { NavId } from '@/lib/nav'

export const NAV_ICONS: Record<NavId, LucideIcon> = {
  dashboard: LayoutDashboard,
  boards: Kanban,
  calendar: CalendarDays,
  chat: MessageSquare,
  accounting: Receipt,
  employees: UserCheck,
  clients: Building2,
}
