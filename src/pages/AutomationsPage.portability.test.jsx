import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expectNoA11yViolations } from '../test/a11y'
import { buildAutomationsExport, serializeAutomationsExport } from '../lib/automationsPortability'
import { VAULT_STORAGE_KEY } from '../lib/automationVault'

const svc = vi.hoisted(() => ({
  automations: [],
  runs: [],
  loadAutomations: vi.fn(),
  loadRuns: vi.fn(),
  toggleAutomation: vi.fn(),
  deleteAutomation: vi.fn(),
  runAutomationNow: vi.fn(),
  initAutomationEngine: vi.fn(),
}))

vi.mock('../lib/automationsService', () => ({
  loadAutomations: svc.loadAutomations,
  loadRuns: svc.loadRuns,
  toggleAutomation: svc.toggleAutomation,
  deleteAutomation: svc.deleteAutomation,
  runAutomationNow: svc.runAutomationNow,
  initAutomationEngine: svc.initAutomationEngine,
}))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))
vi.mock('../components/CreateAutomationModal', () => ({
  default: () => null,
}))

import AutomationsPage from './AutomationsPage'

const existingAutomations = [
  {
    id: 'a1',
    name: 'Daily Digest',
    agentId: '1',
    agentName: 'Summarizer',
    category: 'Research',
    enabled: true,
    schedule: 'daily',
    cron: '0 9 * * *',
    provider: 'openai',
    model: 'gpt-4o',
    emailNotification: true,
    notificationEmail: 'user@example.com',
    hasKey: true,
    apiKey: 'sk-local-secret',
    lastRunAt: Date.now() - 60000,
    nextRunAt: Date.now() + 3600000,
  },
]

function makeJsonFile(content, name = 'backup.json') {
  const file = new File([content], name, { type: 'application/json' })
  if (typeof file.text !== 'function') {
    file.text = () => Promise.resolve(content)
  }
  return file
}

function renderPage() {
  return render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<AutomationsPage />} />
        <Route path="/automations/:id" element={<div>Detail</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  svc.automations = [...existingAutomations]
  svc.runs = []
  svc.loadAutomations.mockImplementation(() => svc.automations)
  svc.loadRuns.mockImplementation(() => svc.runs)
})

describe('AutomationsPage export and import', () => {
  it('exports automations to JSON without API keys and shows feedback', () => {
    const origCreateObjectURL = URL.createObjectURL
    const origRevokeObjectURL = URL.revokeObjectURL
    URL.createObjectURL = vi.fn(() => 'blob:test')
    URL.revokeObjectURL = vi.fn()
    const origCreateElement = document.createElement.bind(document)
    const click = vi.fn()
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      const el = origCreateElement(tag)
      if (tag === 'a') el.click = click
      return el
    })

    try {
      renderPage()
      fireEvent.click(screen.getByRole('button', { name: /Export automations/i }))
      expect(click).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('status')).toHaveTextContent(/Exported 1 automation/i)
      expect(screen.getByRole('status')).toHaveTextContent(/API keys were excluded/i)
    } finally {
      URL.createObjectURL = origCreateObjectURL
      URL.revokeObjectURL = origRevokeObjectURL
    }
  })

  it('disables export when there are no automations', () => {
    svc.automations = []
    renderPage()
    expect(screen.getByRole('button', { name: /Export automations/i })).toBeDisabled()
  })

  it('shows a helpful error for invalid files without opening the preview modal', async () => {
    renderPage()
    const input = screen.getByLabelText('Import automations JSON file')
    fireEvent.change(input, { target: { files: [makeJsonFile('{bad json')] } })

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/Could not import automations/i)
    expect(alert).toHaveTextContent(/valid JSON/i)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('previews valid imports, passes axe checks, cancels safely, and commits on confirm', async () => {
    localStorage.setItem(
      VAULT_STORAGE_KEY,
      JSON.stringify({ a1: { version: 1, ciphertext: 'v2:keep' } })
    )

    const payload = serializeAutomationsExport(
      buildAutomationsExport([
        existingAutomations[0], // collision -> skipped
        {
          id: 'a2',
          name: 'Imported Weekly Check',
          agentId: '2',
          agentName: 'Reviewer',
          provider: 'anthropic',
          model: 'claude-3-5-sonnet',
          schedule: 'weekly',
          cron: '0 9 * * 1',
          enabled: true,
        },
      ])
    )

    const { container } = renderPage()
    const input = screen.getByLabelText('Import automations JSON file')

    // 1. Open preview and verify axe compliance + Cancel
    fireEvent.change(input, { target: { files: [makeJsonFile(payload)] } })
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Imported Weekly Check')
    expect(dialog).toHaveTextContent('Skipped existing IDs (1)')
    expect(dialog).toHaveTextContent(/start paused/i)
    await expectNoA11yViolations(container)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(localStorage.getItem('oa_automations_v2:a2')).toBeNull()

    // 2. Re-open preview and Confirm
    fireEvent.change(input, { target: { files: [makeJsonFile(payload)] } })
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 automation' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent(/Imported 1 automation/i)
    expect(screen.getByRole('status')).toHaveTextContent(/Skipped 1 existing duplicate/i)

    const stored = JSON.parse(localStorage.getItem('oa_automations_v2:a2'))
    expect(stored).toMatchObject({
      id: 'a2',
      name: 'Imported Weekly Check',
      enabled: false,
      hasKey: false,
      lastRunAt: null,
      nextRunAt: null,
    })

    // Vault remains untouched
    expect(JSON.parse(localStorage.getItem(VAULT_STORAGE_KEY))).toEqual({
      a1: { version: 1, ciphertext: 'v2:keep' },
    })
  })

  it('disables confirm when every automation in the file is an existing duplicate', async () => {
    const payload = serializeAutomationsExport(buildAutomationsExport(existingAutomations))
    renderPage()
    const input = screen.getByLabelText('Import automations JSON file')
    fireEvent.change(input, { target: { files: [makeJsonFile(payload)] } })

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/already exists locally/i)
    expect(screen.getByRole('button', { name: 'Import 0 automations' })).toBeDisabled()

    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('warns when credential fields are stripped and allows dismissing alerts', async () => {
    const payload = JSON.stringify({
      app: 'open-agents',
      type: 'automations-export',
      schemaVersion: 1,
      automations: [
        {
          id: 'a3',
          name: 'Secret Bearing Import',
          agentName: 'Helper',
          schedule: 'daily',
          apiKey: 'sk-should-be-stripped',
        },
      ],
    })

    renderPage()
    const input = screen.getByLabelText('Import automations JSON file')
    fireEvent.change(input, { target: { files: [makeJsonFile(payload)] } })

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/1 credential field was detected/i)
    fireEvent.click(screen.getByRole('button', { name: 'Import 1 automation' }))

    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent(/Imported 1 automation/i)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss import notice' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('reports file read failures and storage quota errors on confirm', async () => {
    renderPage()
    const input = screen.getByLabelText('Import automations JSON file')

    const unreadable = new File(['{}'], 'bad.json', { type: 'application/json' })
    unreadable.text = () => Promise.reject(new Error('read failed'))
    fireEvent.change(input, { target: { files: [unreadable] } })

    const readAlert = await screen.findByRole('alert')
    expect(readAlert).toHaveTextContent(/Could not read the selected file/i)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss import error' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    const validPayload = serializeAutomationsExport(
      buildAutomationsExport([
        {
          id: 'a4',
          name: 'Quota Fail Import',
          agentName: 'Helper',
          schedule: 'daily',
        },
      ])
    )
    fireEvent.change(input, { target: { files: [makeJsonFile(validPayload)] } })
    await screen.findByRole('dialog')

    const quotaErr = new Error('Quota exceeded')
    quotaErr.name = 'QuotaExceededError'
    const origSetItem = Storage.prototype.setItem
    Storage.prototype.setItem = vi.fn(() => {
      throw quotaErr
    })

    try {
      fireEvent.click(screen.getByRole('button', { name: 'Import 1 automation' }))
      const quotaAlert = await screen.findByRole('alert')
      expect(quotaAlert).toHaveTextContent(/browser storage is full/i)
    } finally {
      Storage.prototype.setItem = origSetItem
    }
  })

  it('shows an error banner if export fails', () => {
    const origCreateObjectURL = URL.createObjectURL
    URL.createObjectURL = vi.fn(() => {
      throw new Error('blob error')
    })

    try {
      renderPage()
      fireEvent.click(screen.getByRole('button', { name: /Export automations/i }))
      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent(/Could not export automations/i)
      expect(alert).not.toHaveTextContent(/Could not import automations/i)
    } finally {
      URL.createObjectURL = origCreateObjectURL
    }
  })
})
