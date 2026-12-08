import { describe, expect, it } from 'vitest'
import {
  MAX_RUN_ATTEMPTS,
  PAUSE_AFTER_FAILED_WINDOWS,
  RETRY_DELAYS_MS,
  decideAfterFailure,
  describeAttempt,
  isRetryableRunError,
  retryDelayMs,
} from './runRetry'

const MIN = 60 * 1000

describe('isRetryableRunError', () => {
  it.each([
    'Network request failed',
    "Couldn't reach the API. Check your internet connection and try again.",
    'The API server encountered an error. Try again shortly.',
    'Bad gateway — the API is temporarily unavailable.',
    'API returned status 500. Please check your configuration.',
    'API returned status 429. Please check your configuration.',
    'API returned status 408. Please check your configuration.',
    'Rate limit hit. Wait about 30s and try again.',
    '',
  ])('treats "%s" as transient', (message) => {
    expect(isRetryableRunError(new Error(message))).toBe(true)
  })

  it.each([
    'Encrypted API Key is missing. Please edit this automation and re-enter your API key.',
    'Access forbidden. Your API key may not have the required permissions.',
    'Quota used up. This is not a short rate limit, so retrying will not help.',
    'API returned status 400. Please check your configuration.',
    'API returned status 404. Please check your configuration.',
    'Unsupported provider: x',
    'Please provide an API key to run this agent.',
    'The provider rejected the API key. Edit this automation and enter a valid key.',
  ])('treats "%s" as permanent', (message) => {
    expect(isRetryableRunError(new Error(message))).toBe(false)
  })

  it('reads the type and status the provider layer puts on its errors', () => {
    expect(isRetryableRunError({ type: 'invalid_api_key' })).toBe(false)
    expect(isRetryableRunError({ type: 'quota_exhausted', message: 'x' })).toBe(false)
    expect(isRetryableRunError({ type: 'rate_limited', message: 'x' })).toBe(true)
    expect(isRetryableRunError({ status: 401, message: 'x' })).toBe(false)
    expect(isRetryableRunError({ status: 503, message: 'x' })).toBe(true)
  })

  it('accepts plain strings', () => {
    expect(isRetryableRunError('timeout')).toBe(true)
    expect(isRetryableRunError('Access forbidden')).toBe(false)
  })
})

describe('retryDelayMs', () => {
  it('backs off between attempts and stops after the last one', () => {
    expect(MAX_RUN_ATTEMPTS).toBe(3)
    expect(retryDelayMs(1)).toBe(RETRY_DELAYS_MS[0])
    expect(retryDelayMs(2)).toBe(RETRY_DELAYS_MS[1])
    expect(RETRY_DELAYS_MS[1]).toBeGreaterThan(RETRY_DELAYS_MS[0])
    expect(retryDelayMs(3)).toBeNull()
    expect(retryDelayMs(4)).toBeNull()
  })

  it('rejects invalid attempt numbers', () => {
    expect(retryDelayMs(0)).toBeNull()
    expect(retryDelayMs(-1)).toBeNull()
    expect(retryDelayMs(1.5)).toBeNull()
    expect(retryDelayMs(undefined)).toBeNull()
  })
})

describe('decideAfterFailure', () => {
  const base = { retryable: true, completedAt: 1_000_000, nextWindowAt: 1_000_000 + 60 * MIN }

  it('retries a transient failure inside the window', () => {
    expect(decideAfterFailure({ ...base, attempt: 1 })).toEqual({
      decision: 'retry',
      retryAt: 1_000_000 + 2 * MIN,
      failedWindows: 0,
    })
  })

  it('does not retry an error that cannot pass', () => {
    expect(decideAfterFailure({ ...base, attempt: 1, retryable: false })).toEqual({
      decision: 'gave_up',
      failedWindows: 1,
    })
  })

  it('gives up after the last attempt and counts the window', () => {
    expect(decideAfterFailure({ ...base, attempt: 3, failedWindows: 1 })).toEqual({
      decision: 'gave_up',
      failedWindows: 2,
    })
  })

  it('does not retry past the start of the next window', () => {
    const result = decideAfterFailure({ ...base, attempt: 2, nextWindowAt: 1_000_000 + 5 * MIN })
    expect(result.decision).toBe('gave_up')
    // exactly at the next window is too late as well
    expect(
      decideAfterFailure({ ...base, attempt: 1, nextWindowAt: 1_000_000 + 2 * MIN }).decision
    ).toBe('gave_up')
    expect(
      decideAfterFailure({ ...base, attempt: 1, nextWindowAt: 1_000_000 + 2 * MIN + 1 }).decision
    ).toBe('retry')
  })

  it('retries when the next window is unknown', () => {
    expect(decideAfterFailure({ ...base, attempt: 1, nextWindowAt: undefined }).decision).toBe(
      'retry'
    )
  })

  it('pauses when the failed windows in a row reach the limit', () => {
    const almost = decideAfterFailure({
      ...base,
      attempt: 3,
      failedWindows: PAUSE_AFTER_FAILED_WINDOWS - 2,
    })
    expect(almost.decision).toBe('gave_up')
    const reached = decideAfterFailure({
      ...base,
      attempt: 3,
      failedWindows: PAUSE_AFTER_FAILED_WINDOWS - 1,
    })
    expect(reached).toEqual({ decision: 'paused', failedWindows: PAUSE_AFTER_FAILED_WINDOWS })
  })

  it('pauses on a permanent error too when it is the third window in a row', () => {
    expect(
      decideAfterFailure({
        ...base,
        attempt: 1,
        retryable: false,
        failedWindows: PAUSE_AFTER_FAILED_WINDOWS - 1,
      }).decision
    ).toBe('paused')
  })
})

describe('describeAttempt', () => {
  const fmt = () => 'T'

  it('returns null for runs without attempt information', () => {
    expect(describeAttempt(null)).toBeNull()
    expect(describeAttempt({})).toBeNull()
    expect(describeAttempt({ attempt: 1 })).toBeNull()
  })

  it('says what was decided after each attempt', () => {
    const run = { attempt: 1, maxAttempts: 3 }
    expect(describeAttempt({ ...run, decision: 'retry', retryAt: 5 }, fmt)).toEqual({
      label: 'attempt 1 of 3',
      outcome: 'It failed, so it will be tried again at T.',
    })
    expect(describeAttempt({ ...run, decision: 'retry' }, fmt).outcome).toMatch(/tried again\.$/)
    expect(describeAttempt({ ...run, decision: 'gave_up' }, fmt).outcome).toMatch(
      /cannot fix.*next scheduled run is unchanged/
    )
    expect(
      describeAttempt({ attempt: 3, maxAttempts: 3, decision: 'gave_up' }, fmt).outcome
    ).toMatch(/every attempt/)
    expect(describeAttempt({ ...run, decision: 'paused' }, fmt).outcome).toMatch(/paused after 3/)
    expect(
      describeAttempt({ attempt: 2, maxAttempts: 3, decision: 'recovered' }, fmt).outcome
    ).toMatch(/succeeded after an earlier attempt/)
  })

  it('has no outcome for a plain first attempt', () => {
    expect(describeAttempt({ attempt: 1, maxAttempts: 3 }, fmt)).toEqual({
      label: 'attempt 1 of 3',
      outcome: '',
    })
  })
})
