import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRefreshOnChange } from './useRefreshOnChange'
import { ACTIVITY_EVENT } from '../lib/agentActivity'

let hidden = false

function setHidden(value) {
  hidden = value
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  hidden = false
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  delete document.hidden
})

describe('useRefreshOnChange', () => {
  it('does not reload on a timer', () => {
    const reload = vi.fn()
    renderHook(() => useRefreshOnChange(reload))
    vi.advanceTimersByTime(10 * 60 * 1000)
    expect(reload).not.toHaveBeenCalled()
  })

  it('reloads when this tab announces a change', () => {
    const reload = vi.fn()
    renderHook(() => useRefreshOnChange(reload))
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reloads for a watched key from another tab, and when storage is cleared', () => {
    const reload = vi.fn()
    renderHook(() => useRefreshOnChange(reload, ['watched']))
    window.dispatchEvent(new StorageEvent('storage', { key: 'watched' }))
    expect(reload).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('ignores storage changes to other keys', () => {
    const reload = vi.fn()
    renderHook(() => useRefreshOnChange(reload, ['watched']))
    window.dispatchEvent(new StorageEvent('storage', { key: 'something_else' }))
    expect(reload).not.toHaveBeenCalled()
  })

  it('does no work while hidden and reloads once when the page is visible again', () => {
    const reload = vi.fn()
    renderHook(() => useRefreshOnChange(reload, ['watched']))
    setHidden(true)
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
    window.dispatchEvent(new StorageEvent('storage', { key: 'watched' }))
    expect(reload).not.toHaveBeenCalled()

    setHidden(false)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload on becoming visible when nothing changed while hidden', () => {
    const reload = vi.fn()
    renderHook(() => useRefreshOnChange(reload))
    setHidden(true)
    setHidden(false)
    expect(reload).not.toHaveBeenCalled()
  })

  it('always calls the latest reload function', () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = renderHook(({ fn }) => useRefreshOnChange(fn), {
      initialProps: { fn: first },
    })
    rerender({ fn: second })
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('removes its listeners on unmount', () => {
    const reload = vi.fn()
    const { unmount } = renderHook(() => useRefreshOnChange(reload))
    unmount()
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(reload).not.toHaveBeenCalled()
  })
})
