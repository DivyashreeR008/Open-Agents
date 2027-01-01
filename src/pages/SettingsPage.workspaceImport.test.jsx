import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../lib/automationsService', () => ({
  clearAutomationKeys: vi.fn().mockResolvedValue(0),
}))

import SettingsPage from './SettingsPage'
import { WORKSPACE_EXPORT_APP, WORKSPACE_EXPORT_VERSION } from '../lib/workspaceExport'

function renderSettings() {
  return render(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>
  )
}

function makeFile(content, name = 'open-agents-workspace-2026-12-16.json') {
  const file = new File([content], name, { type: 'application/json' })
  file.text = vi.fn().mockResolvedValue(content)
  return file
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('Settings workspace import/restore', () => {
  it('opens the modal, previews records, merges, and announces success', async () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['existing']))
    renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Import / Restore workspace data' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    const payload = JSON.stringify({
      app: WORKSPACE_EXPORT_APP,
      schemaVersion: WORKSPACE_EXPORT_VERSION,
      exportedAt: '2026-12-16T09:00:00.000Z',
      data: {
        favorites: { oa_favorites: ['alpha', 'beta'] },
      },
    })

    const input = screen.getByLabelText(/Workspace backup file/i)
    fireEvent.change(input, { target: { files: [makeFile(payload)] } })

    await waitFor(() => {
      expect(screen.getByText(/Preview \(1 section\)/)).toBeInTheDocument()
    })
    expect(screen.getByText('Favorite agents')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Restore workspace data' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(JSON.parse(localStorage.getItem('oa_favorites'))).toEqual(['alpha', 'beta', 'existing'])
    expect(screen.getByRole('status')).toHaveTextContent(/Workspace data merged/)
  })

  it('requires explicit confirmation before Replace mode', async () => {
    localStorage.setItem('oa_theme', 'light')
    renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Import / Restore workspace data' }))

    const payload = JSON.stringify({
      app: WORKSPACE_EXPORT_APP,
      schemaVersion: WORKSPACE_EXPORT_VERSION,
      data: {
        favorites: { oa_favorites: ['only-this'] },
      },
    })

    fireEvent.change(screen.getByLabelText(/Workspace backup file/i), {
      target: { files: [makeFile(payload)] },
    })

    await waitFor(() => {
      expect(screen.getByText(/Preview \(1 section\)/)).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('radio', { name: /Replace/i }))

    const submit = screen.getByRole('button', { name: 'Replace workspace data' })
    expect(submit).toBeDisabled()

    fireEvent.click(screen.getByRole('checkbox'))
    expect(submit).not.toBeDisabled()

    fireEvent.click(submit)

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(JSON.parse(localStorage.getItem('oa_favorites'))).toEqual(['only-this'])
    expect(localStorage.getItem('oa_theme')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent(/Workspace data replaced/)
  })

  it('shows an error for malformed JSON and closes on cancel', async () => {
    renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Import / Restore workspace data' }))
    fireEvent.change(screen.getByLabelText(/Workspace backup file/i), {
      target: { files: [makeFile('{bad json')] },
    })

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/not valid JSON/i)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('returns focus to the trigger button after Cancel, Escape, and successful import', async () => {
    renderSettings()
    const trigger = screen.getByRole('button', { name: 'Import / Restore workspace data' })

    // Cancel
    trigger.focus()
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(trigger).toHaveFocus()

    // Escape
    fireEvent.click(trigger)
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(trigger).toHaveFocus()

    // Successful import
    fireEvent.click(trigger)
    const payload = JSON.stringify({
      app: WORKSPACE_EXPORT_APP,
      schemaVersion: WORKSPACE_EXPORT_VERSION,
      data: {
        favorites: { oa_favorites: ['alpha'] },
      },
    })
    fireEvent.change(screen.getByLabelText(/Workspace backup file/i), {
      target: { files: [makeFile(payload)] },
    })
    await waitFor(() => {
      expect(screen.getByText(/Preview \(1 section\)/)).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Restore workspace data' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(trigger).toHaveFocus()
  })
})
