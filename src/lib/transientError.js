// Statuses that mean "the provider is temporarily unable to answer".
export const RETRYABLE_SERVER_STATUSES = new Set([502, 503, 504])

/**
 * Whether a failed provider call is worth running again later without any
 * change: a timeout, a short rate limit, a temporary server fault or a dropped
 * connection. Bad keys, exhausted quota, bad requests and a plain 500 are not.
 * Batch and scheduled runs use this to tell "try again" from "needs attention".
 */
export function isTransientError(error) {
  if (!error || error.name === 'AbortError') return false
  if (error.type === 'timeout' || error.type === 'network' || error.type === 'rate_limited') {
    return true
  }
  return RETRYABLE_SERVER_STATUSES.has(error.status)
}
