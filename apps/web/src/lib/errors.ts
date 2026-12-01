import { ApiError } from './api'
import { NotSignedInError } from './auth-client'
import { ERROR_CODES, type ErrorCode } from './error-codes'

function isErrorCode(code: string): code is ErrorCode {
  return (ERROR_CODES as readonly string[]).includes(code)
}

/** The translatable error code of any error thrown by the app (UNKNOWN_ERROR when it has none). */
export function errorCodeOf(error: unknown): { code: ErrorCode; params: Record<string, string | number> } {
  if (error instanceof ApiError && error.code && isErrorCode(error.code)) {
    return { code: error.code, params: error.params ?? {} }
  }
  if (error instanceof NotSignedInError) {
    return { code: 'NOT_SIGNED_IN', params: {} }
  }
  return { code: 'UNKNOWN_ERROR', params: {} }
}
