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

let blob

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  blob = null
  URL.createObjectURL = vi.fn((created) => {
    blob = created
    return 'blob:workspace-export'
  })
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  delete URL.createObjectURL
  delete URL.revokeObjectURL
  localStorage.clear()
})

describe('Settings workspace backup', () => {
  it('explains what the file holds and what it leaves out', () => {
    renderSettings()

    expect(screen.getByRole('heading', { name: 'Workspace backup' })).toBeInTheDocument()
    expect(screen.getByText(/schema version 1/)).toBeInTheDocument()
    expect(
      screen.getByText(/Provider API keys and the encrypted automation vault are never/)
    ).toBeInTheDocument()
  })

  it('writes the workspace to one JSON file and reports the filename', async () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['alpha']))
    localStorage.setItem('oa_encrypted_vault_v2', JSON.stringify({ wrapped: 'secret' }))
    renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Export workspace data' }))

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
    const content = await blob.text()
    expect(content).toContain('"oa_favorites"')
    expect(content).not.toContain('secret')
    expect(screen.getByRole('status')).toHaveTextContent(
      /Workspace exported to open-agents-workspace-\d{4}-\d{2}-\d{2}\.json/
    )
  })

  it('reports a failed download instead of pretending it worked', () => {
    URL.createObjectURL = vi.fn(() => {
      throw new Error('downloads blocked')
    })
    renderSettings()

    fireEvent.click(screen.getByRole('button', { name: 'Export workspace data' }))

    expect(screen.getByRole('status')).toHaveTextContent(/could not be created/)
    expect(screen.getByRole('status')).not.toHaveTextContent(/Workspace exported/)
  })
})
