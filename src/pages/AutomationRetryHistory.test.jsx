import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import AutomationDetailPage from './AutomationDetailPage'
import AutomationsPage from './AutomationsPage'
import AutomationRunDrawer from '../components/AutomationRunDrawer'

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

const run = (overrides = {}) => ({
  id: `r_${Math.random()}`,
  automationId: 'auto_1',
  automationName: 'Morning digest',
  agentName: 'Summarizer',
  trigger: 'scheduled',
  status: 'failed',
  startedAt: NOW - 3000,
  completedAt: NOW - 1000,
  duration: 2000,
  tokens: 0,
  output: '',
  error: 'Bad gateway',
  emailSent: false,
  scheduledFor: NOW - 4000,
  attempt: 1,
  maxAttempts: 3,
  ...overrides,
})

function seed(automations, runs) {
  localStorage.setItem('oa_automations_v2', JSON.stringify(automations))
  localStorage.setItem('oa_automation_runs_v2', JSON.stringify(runs))
}

const renderDetail = () =>
  render(
    <MemoryRouter initialEntries={['/automations/auto_1']}>
      <Routes>
        <Route path="/automations/:id" element={<AutomationDetailPage />} />
      </Routes>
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

describe('history shows each attempt and what was decided after it', () => {
  it('labels attempts and the decision on the detail page', () => {
    seed(
      [automation()],
      [
        run({ id: 'r3', attempt: 3, decision: 'gave_up', startedAt: NOW - 1000 }),
        run({
          id: 'r2',
          attempt: 2,
          decision: 'retry',
          retryAt: NOW + 600000,
          startedAt: NOW - 2000,
        }),
        run({
          id: 'r1',
          attempt: 1,
          decision: 'retry',
          retryAt: NOW + 120000,
          startedAt: NOW - 3000,
        }),
      ]
    )
    renderDetail()
    const table = screen.getByRole('table')
    expect(within(table).getByText('attempt 1 of 3')).toBeInTheDocument()
    expect(within(table).getByText('attempt 2 of 3')).toBeInTheDocument()
    expect(within(table).getByText('attempt 3 of 3')).toBeInTheDocument()
    expect(within(table).getAllByText(/will be tried again at/)).toHaveLength(2)
    expect(within(table).getByText(/failed on every attempt/)).toBeInTheDocument()
  })

  it('shows nothing extra for a first attempt that has no decision', () => {
    seed([automation()], [run({ status: 'success', error: null })])
    renderDetail()
    const table = screen.getByRole('table')
    expect(within(table).queryByText(/attempt 1 of 3/)).toBeNull()
  })

  it('explains the attempt in the run drawer', () => {
    render(
      <AutomationRunDrawer
        run={run({ attempt: 2, decision: 'recovered', status: 'success', error: null })}
        isOpen
        onClose={() => {}}
      />
    )
    expect(
      screen.getByText(/This was attempt 2 of 3\. It succeeded after an earlier attempt/)
    ).toBeInTheDocument()
  })

  it('opens a failed attempt with its decision from the table', () => {
    seed([automation()], [run({ decision: 'paused', attempt: 3 })])
    renderDetail()
    fireEvent.click(screen.getByText('Inspect Output'))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/paused after 3 failed runs in a row/)).toBeInTheDocument()
  })
})

describe('an automation paused by repeated failures', () => {
  const paused = () =>
    automation({ enabled: false, pausedReason: 'repeated_failures', consecutiveFailures: 3 })

  it('says so on the list', () => {
    seed([paused()], [])
    render(
      <MemoryRouter>
        <AutomationsPage />
      </MemoryRouter>
    )
    expect(screen.getByText('Paused: repeated failures')).toBeInTheDocument()
  })

  it('says so on the detail page', () => {
    seed([paused()], [])
    renderDetail()
    expect(screen.getByRole('status')).toHaveTextContent(/Paused after 3 scheduled runs failed/)
  })

  it('does not say it for an automation the user paused', () => {
    seed([automation({ enabled: false })], [])
    renderDetail()
    expect(screen.queryByText(/Paused after 3/)).toBeNull()
  })
})
