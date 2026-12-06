'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import {
  collection, limit, onSnapshot, orderBy, query, Timestamp,
  type FirestoreError, type QueryDocumentSnapshot
} from 'firebase/firestore'
import { db, waitForFirebaseUser } from '@/lib/firebase'
import { trackFirestoreListener } from '@/lib/chat'
import { MalformedDocumentError, parseDocuments } from '@/lib/board-realtime'
import { ACTIVITY_TYPES, type Activity } from '@/types/api'

export type ActivitiesFailure = 'no-access' | 'error'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The backend writes the feed (see `recordActivity`); a document of another shape is reported and skipped by `parseDocuments`. */
function parseActivity(snapshot: QueryDocumentSnapshot): Activity {
  const data = snapshot.data()
  const type: unknown = data.type
  const known = ACTIVITY_TYPES.find(candidate => candidate === type)
  if (!known) throw new MalformedDocumentError(`unknown activity type "${String(type)}"`)
  const metadata: unknown = data.metadata
  return {
    id: snapshot.id,
    type: known,
    userName: typeof data.userName === 'string' ? data.userName : null,
    projectName: typeof data.projectName === 'string' ? data.projectName : null,
    timestamp: data.timestamp instanceof Timestamp ? data.timestamp.toDate().toISOString() : null,
    metadata: isRecord(metadata) ? metadata : null
  }
}

/** The latest `maxItems` activities of the signed-in user's organization, newest first, live. */
export function useActivities(maxItems: number = 10) {
  const { data: session } = useSession()
  const userId = session?.user?.id
  const organizationId = session?.user?.organizationId

  const [activities, setActivities] = useState<Activity[]>([])
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState<ActivitiesFailure | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!userId || !organizationId) return
    let cancelled = false
    let unsubscribe: (() => void) | null = null

    setLoading(true)
    setFailure(null)

    waitForFirebaseUser()
      .then(user => {
        if (cancelled) return
        if (!user) throw new Error('There is no signed-in Firebase user')
        unsubscribe = trackFirestoreListener('activities', onSnapshot(
          query(collection(db, 'organizations', organizationId, 'activities'), orderBy('timestamp', 'desc'), limit(maxItems)),
          snapshot => {
            if (cancelled) return
            try {
              setActivities(parseDocuments(snapshot.docs, parseActivity))
              setFailure(null)
              setLoading(false)
            } catch (error) {
              console.error('[activities] Could not read the activity feed:', error)
              setFailure('error')
              setLoading(false)
            }
          },
          (error: FirestoreError) => {
            if (cancelled) return
            console.error(`[activities] The activity listener failed (${error.code}):`, error)
            setFailure(error.code === 'permission-denied' ? 'no-access' : 'error')
            setLoading(false)
          }
        ))
      })
      .catch(error => {
        if (cancelled) return
        console.error('[activities] Could not start listening to the activity feed:', error)
        setFailure('error')
        setLoading(false)
      })

    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [userId, organizationId, maxItems, attempt])

  const retry = useCallback(() => setAttempt(current => current + 1), [])

  return { activities, loading, error: failure, retry }
}
