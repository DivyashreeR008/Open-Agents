import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE } from '../lib/automationHistoryRetention'

const mocks = vi.hoisted(() => ({
  runs: [],
  getAutomation: vi.fn(),
  getRunsForAutomation: vi.fn(),
  toggleAutomation: vi.fn(),
  deleteAutomation: vi.fn(),
  runAutomationNow: vi.fn(),
  sendResendNotification: vi.fn(),
  deleteRun: vi.fn(),
  clearRunsForAutomation: vi.fn(),
  downloadRunsArchive: vi.fn(),
  getEmailLogs: vi.fn(),
}))

vi.mock('../lib/automationsService', () => mocks)
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))
vi.mock('../components/AutomationRunDrawer', () => ({
  default: ({ run, isOpen }) => (isOpen ? <div>Run drawer: {run?.id}</div> : null),
}))
vi.mock('../components/CreateAutomationModal', () => ({ default: () => null }))

import AutomationDetailPage from './AutomationDetailPage'

const automation = {
  id: 'a1',
  name: 'Daily digest',
  enabled: true,
  schedule: 'daily',
  cron: '0 9 * * *',
  agentId: 'summarizer',
  agentName: 'Summarizer',
  provider: 'openai',
  model: 'gpt-4.1-mini',
  createdAt: 1700000000000,
  notificationEmail: '',
  missedPolicy: 'skip',
  inputs: {},
}

const runs = [
  { id: 'r1', automationId: 'a1', status: 'success', startedAt: 1700000000000 },
  { id: 'r2', automationId: 'a1', status: 'failed', startedAt: 1699990000000 },
]

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/automations/a1']}>
      <Routes>
        <Route path="/automations/:id" element={<AutomationDetailPage />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.runs = [...runs]
  mocks.getAutomation.mockReturnValue(automation)
  mocks.getRunsForAutomation.mockImplementation(() => mocks.runs)
  mocks.getEmailLogs.mockReturnValue([])
  mocks.downloadRunsArchive.mockReturnValue({
    ok: true,
    count: 2,
    filename: 'daily-digest-automation-history-2026-12-18.json',
  })
  mocks.clearRunsForAutomation.mockImplementation((id) => {
    const removed = mocks.runs.filter((run) => run.automationId === id).length
    mocks.runs = mocks.runs.filter((run) => run.automationId !== id)
    return { ok: true, removed, runs: mocks.runs }
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AutomationDetailPage history retention and cleanup', () => {
  it('documents retention and archives this automation history', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Daily digest' })

    expect(
      screen.getByText(/This automation keeps its newest 25 runs, out of at most 100 stored runs/)
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Archive history' }))

    expect(mocks.downloadRunsArchive).toHaveBeenCalledWith({
      automationId: 'a1',
      automationName: 'Daily digest',
    })
    expect(
      await screen.findByText('Archived 2 runs to daily-digest-automation-history-2026-12-18.json.')
    ).toBeInTheDocument()
  })

  it('clears this automation history after confirmation and keeps the automation view', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Daily digest' })

    fireEvent.click(screen.getByRole('button', { name: 'Clear history' }))
    expect(screen.getByText("Clear this automation's runs?")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(mocks.clearRunsForAutomation).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Clear history' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm clear history' }))

    await waitFor(() => expect(mocks.clearRunsForAutomation).toHaveBeenCalledWith('a1'))
    expect(await screen.findByText('Cleared 2 saved runs for this automation.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Daily digest' })).toBeInTheDocument()
    expect(screen.getByText('No recorded runs yet')).toBeInTheDocument()
  })

  it('shows storage warnings with cleanup options and lets the user dismiss them', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Daily digest' })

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

  it('reports when clearing this automation history fails', async () => {
    mocks.clearRunsForAutomation.mockReturnValue({
      ok: false,
      reason: 'storage',
      message: 'Storage is unavailable right now.',
    })
    renderPage()
    await screen.findByRole('heading', { name: 'Daily digest' })

    fireEvent.click(screen.getByRole('button', { name: 'Clear history' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm clear history' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Storage is unavailable right now.')
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Daily digest' })).toBeInTheDocument()
  })
})
