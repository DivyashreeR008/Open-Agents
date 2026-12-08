import { describe, expect, it } from 'vitest'
import { isTransientError } from './transientError'

describe('isTransientError', () => {
  it.each([
    ['a timeout', { type: 'timeout' }],
    ['a lost connection', { type: 'network' }],
    ['a short rate limit', { type: 'rate_limited', status: 429 }],
    ['a 502', { status: 502 }],
    ['a 503', { status: 503 }],
    ['a 504', { status: 504 }],
  ])('treats %s as transient', (_, props) => {
    expect(isTransientError(Object.assign(new Error('x'), props))).toBe(true)
  })

  it.each([
    ['exhausted quota', { type: 'quota_exhausted', status: 429 }],
    ['a bad key', { type: 'invalid_api_key' }],
    ['a plain 500', { status: 500 }],
    ['a 400', { status: 400 }],
    ['an unknown error', {}],
  ])('treats %s as permanent', (_, props) => {
    expect(isTransientError(Object.assign(new Error('x'), props))).toBe(false)
  })

  it('never treats a cancel as transient', () => {
    expect(isTransientError(new DOMException('stopped', 'AbortError'))).toBe(false)
  })

  it('copes with nothing at all', () => {
    expect(isTransientError(undefined)).toBe(false)
    expect(isTransientError(null)).toBe(false)
  })
})
