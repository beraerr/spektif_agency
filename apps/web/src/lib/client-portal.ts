import type { ClientCard } from '@/types/api'
import type { CardStatus } from '@/types/board'

/** A project counts as done when its status says so or it sits in a list marked as done. */
export function isProjectDone(project: Pick<ClientCard, 'status' | 'listIsDone'>): boolean {
  return project.status === 'done' || project.listIsDone
}

/** The stages a project passes through, in order. */
export const PROJECT_STAGES = ['planned', 'in_progress', 'done'] as const satisfies readonly CardStatus[]
export type ProjectStage = (typeof PROJECT_STAGES)[number]

/**
 * Where the project stands, or null when the agency set no status and the list does not say it is done.
 * The portal shows nothing it does not know: no stage, no progress bar.
 */
export function projectStage(project: Pick<ClientCard, 'status' | 'listIsDone'>): ProjectStage | null {
  if (isProjectDone(project)) return 'done'
  return project.status
}

/** The unfinished project that is due next (an overdue one counts as due first), or null. */
export function nextDueProject<T extends Pick<ClientCard, 'status' | 'listIsDone' | 'dueDate'>>(projects: T[]): T | null {
  let next: T | null = null
  for (const project of projects) {
    if (!project.dueDate || isProjectDone(project)) continue
    if (!next || !next.dueDate || new Date(project.dueDate).getTime() < new Date(next.dueDate).getTime()) next = project
  }
  return next
}
