import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE } from '../lib/automationHistoryRetention'

const svc = vi.hoisted(() => ({
  automations: [],
  runs: [],
  loadAutomations: vi.fn(),
  loadRuns: vi.fn(),
  toggleAutomation: vi.fn(),
  deleteAutomation: vi.fn(),
  runAutomationNow: vi.fn(),
  initAutomationEngine: vi.fn(),
  clearAllAutomationRuns: vi.fn(),
  downloadRunsArchive: vi.fn(),
}))

vi.mock('../lib/automationsService', () => ({
  loadAutomations: svc.loadAutomations,
  loadRuns: svc.loadRuns,
  toggleAutomation: svc.toggleAutomation,
  deleteAutomation: svc.deleteAutomation,
  runAutomationNow: svc.runAutomationNow,
  initAutomationEngine: svc.initAutomationEngine,
  clearAllAutomationRuns: svc.clearAllAutomationRuns,
  downloadRunsArchive: svc.downloadRunsArchive,
}))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))
vi.mock('../components/CreateAutomationModal', () => ({ default: () => null }))

import AutomationsPage from './AutomationsPage'

const automation = {
  id: 'a1',
  name: 'Daily Digest',
  agentName: 'Summarizer',
  category: 'Research',
  enabled: true,
  schedule: 'daily',
  cron: '0 9 * * *',
  provider: 'openai',
  model: 'gpt-4o',
  emailNotification: false,
  lastRunAt: 1000,
  nextRunAt: Date.now() + 3600000,
}

const runs = [
  { id: 'r1', automationId: 'a1', status: 'success' },
  { id: 'r2', automationId: 'a1', status: 'failed' },
  { id: 'r3', automationId: 'a1', status: 'success' },
]

function renderPage() {
  return render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<AutomationsPage />} />
        <Route path="/automations/:id" element={<div>Automation detail</div>} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
  svc.automations = [automation]
  svc.runs = [...runs]
  svc.loadAutomations.mockImplementation(() => svc.automations)
  svc.loadRuns.mockImplementation(() => svc.runs)
  svc.clearAllAutomationRuns.mockImplementation(() => {
    const removed = svc.runs.length
    svc.runs = []
    return { ok: true, removed, runs: [] }
  })
  svc.downloadRunsArchive.mockReturnValue({
    ok: true,
    count: 3,
    filename: 'automation-history-2026-12-18.json',
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AutomationsPage history retention and cleanup', () => {
  it('documents retention limits and archives history', async () => {
    renderPage()

    expect(
      screen.getByText(
        /Run history keeps the newest 25 runs per automation and up to 100 runs overall\./
      )
    ).toBeInTheDocument()
    expect(screen.getByText(/12,?000 characters are shortened/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Archive history' }))

    expect(svc.downloadRunsArchive).toHaveBeenCalledTimes(1)
    expect(
      await screen.findByText('Archived 3 runs to automation-history-2026-12-18.json.')
    ).toBeInTheDocument()
  })

  it('asks for confirmation, clears saved runs, and keeps automations configured', async () => {
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: 'Clear history' }))
    expect(screen.getByText('Clear all saved run logs?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(svc.clearAllAutomationRuns).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Clear history' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm clear history' }))

    await waitFor(() => expect(svc.clearAllAutomationRuns).toHaveBeenCalledTimes(1))
    expect(
      await screen.findByText('Cleared 3 saved runs. Automations remain configured.')
    ).toBeInTheDocument()
    expect(screen.getByText('Logs (0)')).toBeInTheDocument()
    expect(screen.getByText('Daily Digest')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archive history' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Clear history' })).toBeDisabled()
  })

  it('reports a storage limit event with cleanup options and can dismiss it', async () => {
    renderPage()

    act(() => {
      window.dispatchEvent(
        new CustomEvent('oa_automation_storage_error', {
          detail: { reason: 'quota', message: AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE },
        })
      )
    })

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Automation history was not saved')
    expect(alert).toHaveTextContent(AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE)
    expect(within(alert).getByRole('button', { name: 'Archive history' })).toBeEnabled()
    expect(within(alert).getByRole('button', { name: 'Clear history' })).toBeEnabled()

    fireEvent.click(within(alert).getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps a visible error when clearing history cannot be saved', async () => {
    svc.clearAllAutomationRuns.mockReturnValue({
      ok: false,
      reason: 'quota',
      message: 'History could not be cleared because storage is still full.',
    })
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: 'Clear history' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm clear history' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('History could not be cleared because storage is still full.')
    expect(screen.getByText('Logs (3)')).toBeInTheDocument()
    expect(screen.getByText('Daily Digest')).toBeInTheDocument()
  })

  it('disables archive and clear controls when there are no saved runs', () => {
    svc.runs = []
    renderPage()

    expect(screen.getByRole('button', { name: 'Archive history' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Clear history' })).toBeDisabled()
  })
})
