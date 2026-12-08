// Retry and escalation rules for scheduled automation runs. Pure helpers: the engine in
// automationsService.js applies them, so the rules can be tested without a clock or a provider.

/** A scheduled window is tried at most this many times (the first try plus retries). */
export const MAX_RUN_ATTEMPTS = 3

/** Waits before the 2nd and the 3rd try. The engine ticks once a minute, so these are rounded up. */
export const RETRY_DELAYS_MS = [2 * 60 * 1000, 10 * 60 * 1000]

/** After this many windows in a row that failed even after their retries, the automation pauses. */
export const PAUSE_AFTER_FAILED_WINDOWS = 3

// Failures that trying again cannot fix: a missing or rejected key, no quota, a request the
// provider refuses. Everything else (network trouble, 5xx, rate limits) is treated as transient.
const PERMANENT_MESSAGE =
  /api key is missing|invalid[ _]api[ _]key|rejected the api key|incorrect api key|access forbidden|quota used up|unsupported provider|provide an api key|status 4(?!08|29)\d\d/i

export function isRetryableRunError(error) {
  if (error && typeof error === 'object') {
    if (error.type === 'invalid_api_key' || error.type === 'quota_exhausted') return false
    if (error.type === 'rate_limited') return true
    if (Number.isFinite(error.status) && error.status >= 400 && error.status < 500) {
      return error.status === 408 || error.status === 429
    }
  }
  const message = typeof error === 'string' ? error : error?.message || ''
  return !PERMANENT_MESSAGE.test(message)
}

/** How long to wait after attempt `attempt` (1-based) failed, or null when no retries are left. */
export function retryDelayMs(attempt) {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt >= MAX_RUN_ATTEMPTS) return null
  return RETRY_DELAYS_MS[attempt - 1] ?? RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1]
}

/**
 * What to do after a scheduled attempt failed.
 *   attempt          the attempt that just failed (1-based)
 *   retryable        whether the error is worth retrying
 *   failedWindows    windows already counted as failed in a row, before this one
 *   completedAt      when the attempt finished
 *   nextWindowAt     when the following scheduled window starts (a retry must start before it)
 *
 * Returns { decision, retryAt?, failedWindows }:
 *   'retry'    try again at retryAt
 *   'gave_up'  this window is failed; failedWindows is incremented
 *   'paused'   as gave_up, and the failures in a row reached the limit
 */
export function decideAfterFailure({
  attempt,
  retryable,
  failedWindows = 0,
  completedAt,
  nextWindowAt,
}) {
  const delay = retryable ? retryDelayMs(attempt) : null
  if (delay !== null) {
    const retryAt = completedAt + delay
    if (!Number.isFinite(nextWindowAt) || retryAt < nextWindowAt) {
      return { decision: 'retry', retryAt, failedWindows }
    }
  }
  const failed = failedWindows + 1
  return {
    decision: failed >= PAUSE_AFTER_FAILED_WINDOWS ? 'paused' : 'gave_up',
    failedWindows: failed,
  }
}

/** Text for the history: which attempt it was, and what was decided after it. */
export function describeAttempt(run, formatTime = (t) => new Date(t).toLocaleString()) {
  if (!run || !Number.isInteger(run.attempt) || !run.maxAttempts) return null
  const label = `attempt ${run.attempt} of ${run.maxAttempts}`
  let outcome = ''
  if (run.decision === 'retry') {
    outcome = run.retryAt
      ? `It failed, so it will be tried again at ${formatTime(run.retryAt)}.`
      : 'It failed, so it will be tried again.'
  } else if (run.decision === 'gave_up') {
    outcome =
      run.attempt >= run.maxAttempts
        ? 'It failed on every attempt, so this run is given up on. The next scheduled run is unchanged.'
        : 'It failed with an error that trying again cannot fix, so this run is given up on. The next scheduled run is unchanged.'
  } else if (run.decision === 'paused') {
    outcome = `It failed and the automation was paused after ${PAUSE_AFTER_FAILED_WINDOWS} failed runs in a row. Fix the problem, then resume it.`
  } else if (run.decision === 'recovered') {
    outcome = 'It succeeded after an earlier attempt failed.'
  }
  return { label, outcome }
}
