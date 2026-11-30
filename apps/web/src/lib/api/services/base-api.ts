/**
 * Base API service - Common functionality for all API services
 */
import { getSession } from 'next-auth/react'
import { config } from '../../config'

export class BaseApiService {
  protected async getAuthHeaders() {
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
  protected async getActorId(): Promise<string> {
    const session = await getSession()
    const actorId = session?.user?.id
    if (!actorId) {
      throw new Error('You must be signed in to do this')
    }
    return actorId
  }

  protected async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const headers = await this.getAuthHeaders()
    const apiUrl = config.functionsBaseUrl
    
    try {
      console.log(`[API] ${options.method || 'GET'} ${apiUrl}${endpoint}`)
      
      const response = await fetch(`${apiUrl}${endpoint}`, {
        ...options,
        headers: {
          ...headers,
          ...options.headers,
        },
      })

      if (!response.ok) {
        const errorText = await response.text()
        let errorData
        try {
          errorData = JSON.parse(errorText)
        } catch {
          errorData = { error: errorText }
        }
        const error = new Error(errorData.error || `API Error: ${response.status} ${response.statusText}`)
        ;(error as any).response = { data: errorData, status: response.status }
        throw error
      }

      return await response.json()
    } catch (error: any) {
      if (error.response) {
        throw error
      }
      console.error('[API] Network error:', error)
      const networkError = new Error(error.message || 'Network error occurred. Check if Firebase emulators are running.')
      ;(networkError as any).isNetworkError = true
      throw networkError
    }
  }
}
