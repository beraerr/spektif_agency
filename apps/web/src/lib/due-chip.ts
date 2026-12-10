import type { ChipTone } from '@/components/ui/chip'
import type { DueState } from '@/lib/due-state'

/** The chip tone of each due state; a date further away is a plain neutral chip. */
export const DUE_TONE: Record<DueState, ChipTone> = {
  overdue: 'danger',
  today: 'warning',
  soon: 'info',
  done: 'success',
  later: 'neutral',
}
