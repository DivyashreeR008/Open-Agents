import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Navbar from './Navbar'
import { expectNoA11yViolations } from '../test/a11y'

function renderNavbar(onOpenCommandPalette = vi.fn()) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Navbar
        sidebarOpen={false}
        setSidebarOpen={() => {}}
        onOpenCommandPalette={onOpenCommandPalette}
      />
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Navbar mobile menu actions', () => {
  it('closes the mobile menu when its search affordance opens the palette', () => {
    const openPalette = vi.fn()
    renderNavbar(openPalette)

    const menuButton = screen.getByRole('button', { name: 'Toggle navigation menu' })
    fireEvent.click(menuButton)
    fireEvent.click(screen.getByRole('button', { name: /Jump to agent, workflow/i }))

    expect(openPalette).toHaveBeenCalledTimes(1)
    expect(menuButton).toHaveAttribute('aria-expanded', 'false')
  })

  it('opens the shortcuts dialog from the mobile menu and closes the menu', () => {
    renderNavbar()
    const menuButton = screen.getByRole('button', { name: 'Toggle navigation menu' })

    fireEvent.click(menuButton)
    fireEvent.click(screen.getByRole('button', { name: 'Shortcuts' }))

    expect(screen.getByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeInTheDocument()
    expect(menuButton).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('Navbar mobile menu accessibility', () => {
  const getToggle = () => screen.getByRole('button', { name: 'Toggle navigation menu' })
  const getPanel = () => document.getElementById(getToggle().getAttribute('aria-controls'))
  const pressEscape = () => fireEvent.keyDown(document.activeElement, { key: 'Escape' })

  it('points the toggle at the panel with aria-controls', () => {
    renderNavbar()

    expect(getToggle()).toHaveAttribute('aria-controls', 'nav-mobile-menu')
    expect(getPanel()).toContainElement(screen.getByText('Shortcuts'))
  })

  it('makes the controls unreachable while the menu is closed', () => {
    renderNavbar()

    // jsdom does not apply inert to focus, so check the attribute itself.
    expect(getPanel()).toHaveAttribute('inert')
    expect(screen.queryByRole('button', { name: 'Shortcuts' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Jump to agent/ })).not.toBeInTheDocument()

    fireEvent.click(getToggle())
    expect(getPanel()).not.toHaveAttribute('inert')
    expect(screen.getByRole('button', { name: 'Shortcuts' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Jump to agent/ })).toBeInTheDocument()

    fireEvent.click(getToggle())
    expect(getPanel()).toHaveAttribute('inert')
  })

  it('closes on Escape and returns focus to the toggle', () => {
    renderNavbar()
    fireEvent.click(getToggle())
    screen.getByRole('button', { name: 'Shortcuts' }).focus()

    fireEvent.keyDown(document.activeElement, { key: 'a' })
    expect(getToggle()).toHaveAttribute('aria-expanded', 'true')

    pressEscape()
    expect(getToggle()).toHaveAttribute('aria-expanded', 'false')
    expect(getPanel()).toHaveAttribute('inert')
    expect(getToggle()).toHaveFocus()
  })

  it('does not pass the Escape that closes it on to page shortcuts', () => {
    const onPageKeyDown = vi.fn()
    window.addEventListener('keydown', onPageKeyDown)
    renderNavbar()
    fireEvent.click(getToggle())

    pressEscape()
    expect(onPageKeyDown).not.toHaveBeenCalled()

    pressEscape()
    expect(onPageKeyDown).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', onPageKeyDown)
  })

  it('leaves focus alone on Escape while the menu is closed', () => {
    renderNavbar()
    const themeToggle = screen.getByRole('button', { name: 'Theme settings' })
    themeToggle.focus()

    pressEscape()
    expect(themeToggle).toHaveFocus()
  })

  it('closes a popup opened over the menu first', () => {
    renderNavbar()
    fireEvent.click(getToggle())
    const themeToggle = screen.getByRole('button', { name: 'Theme settings' })
    fireEvent.click(themeToggle)

    pressEscape()
    expect(screen.queryByRole('menu', { name: 'Theme' })).not.toBeInTheDocument()
    expect(getToggle()).toHaveAttribute('aria-expanded', 'true')
    expect(themeToggle).toHaveFocus()

    pressEscape()
    expect(getToggle()).toHaveAttribute('aria-expanded', 'false')
    expect(getToggle()).toHaveFocus()
  })

  it('keeps the menu open when Escape closes a dialog above it', () => {
    renderNavbar()
    fireEvent.click(getToggle())
    fireEvent.keyDown(document.body, { key: '?' })
    expect(screen.getByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeInTheDocument()

    pressEscape()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getToggle()).toHaveAttribute('aria-expanded', 'true')
  })

  it('returns focus to the toggle after a dialog opened from the menu closes', () => {
    renderNavbar()
    fireEvent.click(getToggle())
    const shortcuts = screen.getByRole('button', { name: 'Shortcuts' })
    shortcuts.focus()
    fireEvent.click(shortcuts)

    pressEscape()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(getToggle()).toHaveFocus()
  })

  it('has no axe violations while open', async () => {
    const { container } = renderNavbar()
    fireEvent.click(getToggle())

    await expectNoA11yViolations(container)
  })
})
