import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Navbar from './Navbar'
import { summarizeSpend } from '../lib/spendProvenance'

const state = vi.hoisted(() => ({ spend: null, shortcuts: {} }))

vi.mock('../lib/useSessionSpend', () => ({ useSessionSpend: () => state.spend }))
vi.mock('../hooks/useKeyboardShortcuts', () => ({
  useKeyboardShortcuts: (map) => Object.assign(state.shortcuts, map),
}))
vi.mock('./KeyboardShortcutsModal', () => ({
  default: ({ isOpen }) => (isOpen ? <div role="dialog" aria-label="Shortcuts" /> : null),
}))

function Where() {
  const { pathname, state: routeState } = useLocation()
  return <output data-testid="where">{JSON.stringify({ pathname, routeState })}</output>
}

const mount = (props = {}) => {
  const setSidebarOpen = vi.fn()
  render(
    <MemoryRouter initialEntries={['/']}>
      <Navbar sidebarOpen={false} setSidebarOpen={setSidebarOpen} {...props} />
      <Where />
    </MemoryRouter>
  )
  return { setSidebarOpen }
}
const where = () => JSON.parse(screen.getByTestId('where').textContent)
const searchButtons = () => screen.getAllByRole('button', { name: /Search agents|Jump to agent/ })
const menu = () => screen.getByRole('button', { name: 'Toggle navigation menu' })

beforeEach(() => {
  localStorage.clear()
  document.documentElement.className = ''
  state.spend = { totalSpend: 0, runs: [], clearSession: vi.fn() }
})

describe('Navbar theme', () => {
  it('removes the dark class for a saved light theme', () => {
    localStorage.setItem('oa_theme', 'light')
    document.documentElement.classList.add('dark')
    mount()
    expect(document.documentElement).not.toHaveClass('dark')
  })

  it('switches the class and the stored value both ways', () => {
    localStorage.setItem('oa_theme', 'light')
    mount()
    for (const [label, value, dark] of [
      ['Dark', 'dark', true],
      ['Light', 'light', false],
    ]) {
      fireEvent.click(screen.getByRole('button', { name: 'Theme settings' }))
      fireEvent.click(screen.getByRole('menuitemradio', { name: label }))
      expect(localStorage.getItem('oa_theme')).toBe(value)
      expect(document.documentElement.classList.contains('dark')).toBe(dark)
    }
  })
})

describe('Navbar search', () => {
  it('uses the command palette when one is supplied', () => {
    const onOpenCommandPalette = vi.fn()
    mount({ onOpenCommandPalette })
    fireEvent.click(searchButtons()[0])
    expect(onOpenCommandPalette).toHaveBeenCalledTimes(1)
    expect(where().pathname).toBe('/')
  })

  it('focuses the catalogue input without navigating', () => {
    const input = document.createElement('input')
    input.id = 'agent-search'
    document.body.appendChild(input)
    mount()
    fireEvent.click(searchButtons()[0])
    expect(input).toHaveFocus()
    expect(where().pathname).toBe('/')
    input.remove()
  })

  it('opens the catalogue and asks for focus when the input is missing', () => {
    mount()
    fireEvent.click(searchButtons()[0])
    expect(where()).toEqual({ pathname: '/agents', routeState: { focusSearch: true } })
  })

  it('closes the mobile menu before searching', () => {
    mount()
    fireEvent.click(menu())
    expect(menu()).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(searchButtons().at(-1))
    expect(menu()).toHaveAttribute('aria-expanded', 'false')
    expect(where().pathname).toBe('/agents')
  })
})

describe('Navbar controls', () => {
  it('opens the shortcuts dialog from the global shortcut', () => {
    mount()
    act(() => state.shortcuts['?']())
    expect(screen.getByRole('dialog', { name: 'Shortcuts' })).toBeInTheDocument()
  })

  it('opens the dialog from the named button', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }))
    expect(screen.getByRole('dialog', { name: 'Shortcuts' })).toBeInTheDocument()
  })

  it('closes the mobile menu after its shortcuts action', () => {
    mount()
    fireEvent.click(menu())
    fireEvent.click(screen.getByRole('button', { name: 'Shortcuts' }))
    expect(menu()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('dialog', { name: 'Shortcuts' })).toBeInTheDocument()
  })

  it('reports and flips the sidebar state', () => {
    const { setSidebarOpen } = mount()
    const toggle = screen.getByRole('button', { name: 'Toggle sidebar' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(setSidebarOpen).toHaveBeenCalledWith(true)
  })

  it('routes home and to settings', () => {
    mount()
    expect(screen.getByRole('link', { name: /go to homepage/ })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings')
  })

  it('links the repository safely', () => {
    mount()
    const link = screen.getByRole('link', { name: 'Star Open Agents on GitHub (opens in new tab)' })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })
})

describe('Navbar session spend', () => {
  it('is absent at zero spend', () => {
    mount()
    expect(screen.queryByRole('button', { name: 'Session spend' })).not.toBeInTheDocument()
  })

  it('lists at most ten runs and resets', () => {
    const runs = Array.from({ length: 12 }, (_, i) => ({ model: `model-${i}`, totalCost: 0.125 }))
    state.spend = {
      totalSpend: 1.5,
      retainedSpend: 1.5,
      runs,
      costSummary: summarizeSpend(runs),
      clearSession: vi.fn(),
    }
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Session spend' }))
    expect(screen.getByText('12 runs')).toBeInTheDocument()
    expect(screen.getAllByText(/^model-/)).toHaveLength(10)

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(state.spend.clearSession).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('12 runs')).not.toBeInTheDocument()
  })
})
