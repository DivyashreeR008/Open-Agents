import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useKeyboardShortcuts } from './useKeyboardShortcuts'

function Harness({ shortcuts }) {
  useKeyboardShortcuts(shortcuts)
  return <input aria-label="field" />
}

const keydownCalls = (spy) => spy.mock.calls.filter(([type]) => type === 'keydown').length

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('useKeyboardShortcuts window listener', () => {
  it('registers once across re-renders with inline maps and uses the latest map', () => {
    const add = vi.spyOn(window, 'addEventListener')
    const remove = vi.spyOn(window, 'removeEventListener')
    const first = vi.fn()
    const latest = vi.fn()

    const { rerender, unmount } = render(<Harness shortcuts={{ '/': first }} />)
    rerender(<Harness shortcuts={{ '/': vi.fn() }} />)
    rerender(<Harness shortcuts={{ '/': latest }} />)

    expect(keydownCalls(add)).toBe(1)
    expect(keydownCalls(remove)).toBe(0)

    fireEvent.keyDown(document.body, { key: '/' })
    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledTimes(1)

    unmount()
    expect(keydownCalls(remove)).toBe(1)
  })
})

describe('useKeyboardShortcuts held keys', () => {
  it('runs a bound action once while the key is held down', () => {
    const toggle = vi.fn()
    render(<Harness shortcuts={{ 'Control+k': toggle }} />)

    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true })
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true, repeat: true })
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true, repeat: true })
    expect(toggle).toHaveBeenCalledTimes(1)

    // Releasing and pressing again is a new press.
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true })
    expect(toggle).toHaveBeenCalledTimes(2)
  })

  it('keeps cancelling the repeats of a press that the action cancelled', () => {
    const toggle = vi.fn((event) => event.preventDefault())
    render(<Harness shortcuts={{ 'Control+k': toggle }} />)

    expect(fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true })).toBe(false)
    expect(fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true, repeat: true })).toBe(false)
    expect(toggle).toHaveBeenCalledTimes(1)
  })

  it('leaves the repeats of a press that was not cancelled to the browser', () => {
    const close = vi.fn()
    render(<Harness shortcuts={{ Escape: close }} />)

    expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(true)
    expect(fireEvent.keyDown(document.body, { key: 'Escape', repeat: true })).toBe(true)
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('still lets a held key repeat while typing in a text field', () => {
    const help = vi.fn()
    render(<Harness shortcuts={{ '?': help }} />)
    const field = screen.getByLabelText('field')

    expect(fireEvent.keyDown(field, { key: '?', shiftKey: true })).toBe(true)
    expect(fireEvent.keyDown(field, { key: '?', shiftKey: true, repeat: true })).toBe(true)
    expect(help).not.toHaveBeenCalled()
  })
})
