import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../lib/automationsService', () => ({
  clearAutomationKeys: vi.fn().mockResolvedValue(0),
}))

import SettingsPage from './SettingsPage'

function renderSettings() {
  return render(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>
  )
}

describe('Settings workspace health and backup reminder (#276)', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    URL.createObjectURL = vi.fn(() => 'blob:workspace')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete URL.createObjectURL
    delete URL.revokeObjectURL
  })

  it('acknowledges browser storage risks, tracks export health, and updates on export', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['alpha', 'beta']))
    renderSettings()

    const summary = screen.getByTestId('workspace-health-summary')
    expect(summary).toHaveTextContent('Workspace health: Backup recommended')
    expect(summary).toHaveTextContent('Last export: Never exported')
    expect(summary).toHaveTextContent('2 entries across 1 area not yet exported.')
    expect(
      screen.getByText(/clearing site data, switching devices, or closing private windows/i)
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Silence reminder' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Export workspace data' }))

    expect(summary).toHaveTextContent('Workspace health: Up to date')
    expect(summary).toHaveTextContent('No changes recorded since the last export.')
    expect(summary).not.toHaveTextContent('Never exported')
    expect(screen.queryByRole('button', { name: 'Silence reminder' })).not.toBeInTheDocument()
  })

  it('lets users silence and resume the backup reminder', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['alpha']))
    renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Silence reminder' }))

    expect(screen.getByRole('status')).toHaveTextContent('Workspace backup reminders silenced.')
    expect(screen.getByText('Backup reminders are silenced.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Silence reminder' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Resume reminders' }))

    expect(screen.getByRole('status')).toHaveTextContent('Workspace backup reminders resumed.')
    expect(screen.getByRole('button', { name: 'Silence reminder' })).toBeInTheDocument()
  })
})
