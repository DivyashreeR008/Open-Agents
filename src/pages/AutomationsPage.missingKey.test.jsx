import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import AutomationDetailPage from './AutomationDetailPage'
import AutomationsPage from './AutomationsPage'

vi.mock('../components/OutputRenderer', () => ({ default: ({ content }) => <div>{content}</div> }))
vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents: [] }) }))
vi.mock('../lib/useApiKey', () => ({ useApiKey: () => ({ apiKey: '' }) }))
vi.mock('../lib/automationsService', async (importOriginal) => ({
  ...(await importOriginal()),
  initAutomationEngine: vi.fn(),
}))

const NOW = Date.UTC(2026, 10, 3, 12, 0, 0)
const DAY = 24 * 60 * 60 * 1000

const automation = (overrides = {}) => ({
  id: 'auto_1',
  name: 'Morning digest',
  agentId: 'a1',
  agentName: 'Summarizer',
  category: 'General',
  provider: 'openai',
  model: 'gpt-4o',
  schedule: 'daily',
  cron: '0 9 * * *',
  enabled: true,
  inputs: {},
  systemPrompt: '',
  emailNotification: false,
  notificationEmail: '',
  createdAt: NOW - 20 * DAY,
  lastRunAt: NOW - DAY,
  nextRunAt: NOW + DAY,
  hasKey: true,
  ...overrides,
})

function seed(list) {
  localStorage.setItem('oa_automations_v2', JSON.stringify(list))
  localStorage.setItem('oa_automation_runs_v2', '[]')
}

const renderList = () =>
  render(
    <MemoryRouter>
      <AutomationsPage />
    </MemoryRouter>
  )

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('automations list: an automation without its key', () => {
  it('shows that it needs a key and offers to restore it', () => {
    seed([automation({ hasKey: false })])
    renderList()
    expect(screen.getByText('Needs API key')).toBeInTheDocument()
    expect(
      screen.getByText(/Runs are skipped until the API key is added again/)
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restore API key for Morning digest' })).toBeVisible()
  })

  it('opens the edit dialog from Restore key', () => {
    seed([automation({ hasKey: false })])
    renderList()
    fireEvent.click(screen.getByRole('button', { name: /Restore API key for/ }))
    expect(screen.getByRole('button', { name: /Save Changes/ })).toBeInTheDocument()
  })

  it('says to add the key before resuming when the automation is paused', () => {
    seed([automation({ hasKey: false, enabled: false })])
    renderList()
    expect(screen.getByText(/Add the API key again before resuming/)).toBeInTheDocument()
  })

  it('shows nothing extra for an automation that has its key', () => {
    seed([automation()])
    renderList()
    expect(screen.queryByText('Needs API key')).toBeNull()
    expect(screen.queryByRole('button', { name: /Restore API key/ })).toBeNull()
  })
})

describe('automation detail: an automation without its key', () => {
  const renderDetail = () =>
    render(
      <MemoryRouter initialEntries={['/automations/auto_1']}>
        <Routes>
          <Route path="/automations/:id" element={<AutomationDetailPage />} />
        </Routes>
      </MemoryRouter>
    )

  it('explains the skipped runs and opens the edit dialog', () => {
    seed([automation({ hasKey: false })])
    renderDetail()
    expect(screen.getByText(/This automation has no API key/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Restore key' }))
    expect(screen.getByRole('button', { name: /Save Changes/ })).toBeInTheDocument()
  })

  it('does not show the notice when the key is present', () => {
    seed([automation()])
    renderDetail()
    expect(screen.queryByText(/This automation has no API key/)).toBeNull()
    expect(within(document.body).queryByRole('button', { name: 'Restore key' })).toBeNull()
  })
})
