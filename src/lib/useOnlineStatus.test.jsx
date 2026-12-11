import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useOnlineStatus } from './useOnlineStatus'

describe('useOnlineStatus', () => {
  const originalOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine')

  function setNavigatorOnline(value) {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => value,
    })
  }

  beforeEach(() => {
    vi.useFakeTimers()
    setNavigatorOnline(true)
  })

  afterEach(() => {
    vi.useRealTimers()
    if (originalOnLine) {
      Object.defineProperty(navigator, 'onLine', originalOnLine)
    }
  })

  it('transitions from online to offline after debounce', () => {
    const { result } = renderHook(() => useOnlineStatus({ debounceMs: 300 }))
    expect(result.current.isOnline).toBe(true)
    expect(result.current.isOffline).toBe(false)

    act(() => {
      setNavigatorOnline(false)
      window.dispatchEvent(new Event('offline'))
    })

    // Not yet flipped before debounce elapses
    expect(result.current.isOnline).toBe(true)

    act(() => {
      vi.advanceTimersByTime(300)
    })

    expect(result.current.isOnline).toBe(false)
    expect(result.current.isOffline).toBe(true)
  })

  it('prevents UI flashing when a brief offline blip recovers within debounceMs', () => {
    const { result } = renderHook(() => useOnlineStatus({ debounceMs: 300 }))

    act(() => {
      window.dispatchEvent(new Event('offline'))
      vi.advanceTimersByTime(150)
      window.dispatchEvent(new Event('online'))
      vi.advanceTimersByTime(300)
    })

    expect(result.current.isOnline).toBe(true)
    expect(result.current.justReconnected).toBe(false)
  })

  it('transitions from offline to online and auto-clears reconnected notice', () => {
    setNavigatorOnline(false)
    const { result } = renderHook(() =>
      useOnlineStatus({ debounceMs: 200, reconnectedBannerMs: 4000 })
    )
    expect(result.current.isOffline).toBe(true)

    act(() => {
      setNavigatorOnline(true)
      window.dispatchEvent(new Event('online'))
      vi.advanceTimersByTime(200)
    })

    expect(result.current.isOnline).toBe(true)
    expect(result.current.justReconnected).toBe(true)

    act(() => {
      vi.advanceTimersByTime(4000)
    })

    expect(result.current.justReconnected).toBe(false)
  })
})
