import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_SPEND_LIMIT, normalizeSpendLimit, useSessionSpend } from './useSessionSpend'
import {
  fireStorageEvent,
  simulateQuotaExceeded,
  simulateStorageDisabled,
} from '../test/storageFailures'

const SPEND_KEY = 'oa_session_spend'
const LIMIT_KEY = 'oa_session_spend_limit'

const run = (cost) => ({
  model: 'm',
  inputTokens: 1,
  outputTokens: 1,
  inputCost: cost,
  outputCost: 0,
})

beforeEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('normalizeSpendLimit', () => {
  it.each([
    [5, 5],
    ['5', 5],
    ['0.25', 0.25],
    [' 12.5 ', 12.5],
    [MAX_SPEND_LIMIT, MAX_SPEND_LIMIT],
    [0.0001, 0.0001],
  ])('accepts %j', (input, expected) => {
    expect(normalizeSpendLimit(input)).toBe(expected)
  })

  it.each([
    0,
    -1,
    '0',
    '-3',
    '',
    '   ',
    'abc',
    '5 dollars',
    NaN,
    Infinity,
    -Infinity,
    MAX_SPEND_LIMIT + 1,
    null,
    undefined,
    true,
    false,
    {},
    [],
    [5],
  ])('rejects %j', (input) => {
    expect(normalizeSpendLimit(input)).toBeNull()
  })
})

describe('useSessionSpend spending limit', () => {
  it('has no limit by default and never reports over limit', () => {
    const { result } = renderHook(() => useSessionSpend())
    act(() => result.current.addRun(run(100)))

    expect(result.current.limit).toBeNull()
    expect(result.current.overLimit).toBe(false)
  })

  it('stores a limit, keeps it across mounts, and removes it again', () => {
    const first = renderHook(() => useSessionSpend())
    let outcome
    act(() => {
      outcome = first.result.current.setLimit('2.50')
    })

    expect(outcome).toEqual({ ok: true, limit: 2.5 })
    expect(first.result.current.limit).toBe(2.5)
    expect(JSON.parse(localStorage.getItem(LIMIT_KEY))).toBe(2.5)
    first.unmount()

    const second = renderHook(() => useSessionSpend())
    expect(second.result.current.limit).toBe(2.5)

    act(() => {
      outcome = second.result.current.removeLimit()
    })
    expect(outcome).toEqual({ ok: true, limit: null })
    expect(second.result.current.limit).toBeNull()
    expect(localStorage.getItem(LIMIT_KEY)).toBeNull()
  })

  it('lets the limit be changed, and an empty value removes it', () => {
    const { result } = renderHook(() => useSessionSpend())
    act(() => result.current.setLimit(1))
    act(() => result.current.setLimit(3))
    expect(result.current.limit).toBe(3)

    act(() => result.current.setLimit(''))
    expect(result.current.limit).toBeNull()
    expect(localStorage.getItem(LIMIT_KEY)).toBeNull()
  })

  it.each([0, -2, 'abc', NaN, Infinity, MAX_SPEND_LIMIT + 1, true])(
    'rejects %j and keeps the current limit unchanged',
    (bad) => {
      const { result } = renderHook(() => useSessionSpend())
      act(() => result.current.setLimit(4))

      let outcome
      act(() => {
        outcome = result.current.setLimit(bad)
      })

      expect(outcome).toEqual({ ok: false })
      expect(result.current.limit).toBe(4)
      expect(JSON.parse(localStorage.getItem(LIMIT_KEY))).toBe(4)
    }
  )

  it('ignores a corrupt or invalid stored limit', () => {
    for (const raw of ['not json', '"abc"', '0', '-1', '{"a":1}', 'null', 'true']) {
      localStorage.setItem(LIMIT_KEY, raw)
      const { result, unmount } = renderHook(() => useSessionSpend())
      expect(result.current.limit).toBeNull()
      unmount()
    }
  })

  it('crosses exactly at the limit: below is quiet, equal and above are over', () => {
    const { result } = renderHook(() => useSessionSpend())
    act(() => result.current.setLimit(1))

    act(() => result.current.addRun(run(0.75)))
    expect(result.current.overLimit).toBe(false)

    act(() => result.current.addRun(run(0.25)))
    expect(result.current.totalSpend).toBeCloseTo(1)
    expect(result.current.overLimit).toBe(true)

    act(() => result.current.addRun(run(0.5)))
    expect(result.current.overLimit).toBe(true)
  })

  it('is over immediately when the limit is set below what was already spent', () => {
    const { result } = renderHook(() => useSessionSpend())
    act(() => result.current.addRun(run(3)))
    expect(result.current.overLimit).toBe(false)

    act(() => result.current.setLimit(2))
    expect(result.current.overLimit).toBe(true)

    act(() => result.current.setLimit(10))
    expect(result.current.overLimit).toBe(false)

    act(() => result.current.setLimit(2))
    act(() => result.current.removeLimit())
    expect(result.current.overLimit).toBe(false)
  })

  it('keeps the limit when the session is reset, and the warning clears', () => {
    const { result } = renderHook(() => useSessionSpend())
    act(() => result.current.setLimit(1))
    act(() => result.current.addRun(run(2)))
    expect(result.current.overLimit).toBe(true)

    act(() => result.current.clearSession())

    expect(result.current.totalSpend).toBe(0)
    expect(result.current.limit).toBe(1)
    expect(result.current.overLimit).toBe(false)
    expect(localStorage.getItem(SPEND_KEY)).toBeNull()
    expect(JSON.parse(localStorage.getItem(LIMIT_KEY))).toBe(1)
  })

  it('updates every hook instance in the same tab, not just the one that changed', () => {
    const navbar = renderHook(() => useSessionSpend())
    const runner = renderHook(() => useSessionSpend())

    act(() => navbar.result.current.setLimit(1))
    expect(runner.result.current.limit).toBe(1)

    act(() => runner.result.current.addRun(run(1.5)))
    expect(navbar.result.current.totalSpend).toBeCloseTo(1.5)
    expect(navbar.result.current.overLimit).toBe(true)

    act(() => navbar.result.current.clearSession())
    expect(runner.result.current.totalSpend).toBe(0)
    expect(runner.result.current.overLimit).toBe(false)
  })

  it('follows a limit changed in another tab through the storage event', () => {
    const { result } = renderHook(() => useSessionSpend())

    localStorage.setItem(LIMIT_KEY, '7')
    act(() => fireStorageEvent(LIMIT_KEY, '7'))
    expect(result.current.limit).toBe(7)

    localStorage.removeItem(LIMIT_KEY)
    act(() => fireStorageEvent(LIMIT_KEY, null))
    expect(result.current.limit).toBeNull()

    localStorage.setItem(LIMIT_KEY, '9')
    act(() => fireStorageEvent(null, null))
    expect(result.current.limit).toBe(9)
  })

  it('still reports the new limit for this page when storage is full or blocked', () => {
    const { result } = renderHook(() => useSessionSpend())
    simulateQuotaExceeded()

    let outcome
    act(() => {
      outcome = result.current.setLimit(5)
    })

    expect(outcome).toEqual({ ok: true, limit: 5 })
    expect(result.current.limit).toBe(5)

    vi.restoreAllMocks()
    simulateStorageDisabled()
    expect(() => renderHook(() => useSessionSpend())).not.toThrow()
  })

  it('does not lose the completed run when the quota blocks the write, and still warns', () => {
    const { result } = renderHook(() => useSessionSpend())
    act(() => result.current.setLimit(1))
    simulateQuotaExceeded()

    act(() => result.current.addRun(run(2)))

    expect(result.current.runs).toHaveLength(1)
    expect(result.current.overLimit).toBe(true)
  })
})
