import type Anthropic from '@anthropic-ai/sdk'

/** The SDK's typed error classes (static members of the default export). */
export type SdkErrors = Pick<
  typeof Anthropic,
  | 'APIError'
  | 'APIUserAbortError'
  | 'APIConnectionError'
  | 'AuthenticationError'
  | 'PermissionDeniedError'
  | 'RateLimitError'
  | 'BadRequestError'
  | 'OverloadedError'
>

export type ErrorKind =
  | 'abort'
  | 'authentication'
  | 'permission'
  | 'rate_limit'
  | 'bad_request'
  | 'overloaded'
  | 'connection'
  | 'api'
  | 'stream'

export interface ClassifiedError {
  kind: ErrorKind
  /** Machine-ish type, e.g. `rate_limit_error`. */
  type: string
  status?: number
  message: string
  /** A short hint for the visitor. */
  hint?: string
}

function apiErrorType(err: unknown): string | undefined {
  const body = (err as { error?: { error?: { type?: unknown } } }).error
  const t = body?.error?.type
  return typeof t === 'string' ? t : undefined
}

/**
 * Classify a thrown error using the SDK's typed classes (never by string
 * matching). Without `sdk` (demo mode) everything non-abort is a stream error.
 */
export function classifyError(
  err: unknown,
  sdk?: SdkErrors,
  signal?: AbortSignal,
): ClassifiedError {
  const message = err instanceof Error ? err.message : String(err)
  if (sdk) {
    // Most specific first: all of these extend APIError.
    if (err instanceof sdk.APIUserAbortError || signal?.aborted) {
      return { kind: 'abort', type: 'aborted', message: 'Run stopped by user' }
    }
    if (err instanceof sdk.AuthenticationError) {
      return {
        kind: 'authentication',
        type: apiErrorType(err) ?? 'authentication_error',
        status: 401,
        message,
        hint: 'Check the API key: it was rejected by api.anthropic.com.',
      }
    }
    if (err instanceof sdk.PermissionDeniedError) {
      return {
        kind: 'permission',
        type: apiErrorType(err) ?? 'permission_error',
        status: 403,
        message,
        hint: 'This key does not have access to the selected model.',
      }
    }
    if (err instanceof sdk.RateLimitError) {
      return {
        kind: 'rate_limit',
        type: apiErrorType(err) ?? 'rate_limit_error',
        status: 429,
        message,
        hint: 'Rate limited. Wait a moment and try again.',
      }
    }
    if (err instanceof sdk.BadRequestError) {
      return {
        kind: 'bad_request',
        type: apiErrorType(err) ?? 'invalid_request_error',
        status: 400,
        message,
      }
    }
    if (err instanceof sdk.OverloadedError) {
      return {
        kind: 'overloaded',
        type: apiErrorType(err) ?? 'overloaded_error',
        status: 529,
        message,
        hint: 'The API is temporarily overloaded. Try again shortly.',
      }
    }
    if (err instanceof sdk.APIConnectionError) {
      return {
        kind: 'connection',
        type: 'connection_error',
        message,
        hint: 'Could not reach api.anthropic.com (offline, blocked by an extension, or a network error).',
      }
    }
    if (err instanceof sdk.APIError) {
      return { kind: 'api', type: apiErrorType(err) ?? 'api_error', status: err.status, message }
    }
  } else if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
    return { kind: 'abort', type: 'aborted', message: 'Run stopped by user' }
  }
  return { kind: 'stream', type: 'stream_error', message }
}

export function formatErrorStep(e: ClassifiedError): string {
  const head = `**${e.type}**${e.status ? ` · HTTP ${e.status}` : ''}`
  return [head, e.message, e.hint ? `_${e.hint}_` : ''].filter(Boolean).join('\n\n')
}
