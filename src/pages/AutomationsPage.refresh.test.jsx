import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AutomationDetailPage from './AutomationDetailPage'
import AutomationsPage from './AutomationsPage'
import { ACTIVITY_EVENT } from '../lib/agentActivity'

vi.mock('../components/OutputRenderer', () => ({ default: ({ content }) => <div>{content}</div> }))
vi.mock('../lib/useAgents', () => ({ useAgents: () => ({ agents: [] }) }))
vi.mock('../lib/useApiKey', () => ({ useApiKey: () => ({ apiKey: '' }) }))
vi.mock('../lib/automationsService', async (importOriginal) => ({
  ...(await importOriginal()),
  initAutomationEngine: vi.fn(),
}))

const DAY = 24 * 60 * 60 * 1000
let hidden = false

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
  createdAt: Date.now() - 20 * DAY,
  lastRunAt: Date.now() - DAY,
  nextRunAt: Date.now() + DAY,
  hasKey: true,
  ...overrides,
})

const seed = (list) => {
  localStorage.setItem('oa_automations_v2', JSON.stringify(list))
  localStorage.setItem('oa_automation_runs_v2', '[]')
}

const renderList = () =>
  render(
    <MemoryRouter>
      <AutomationsPage />
    </MemoryRouter>
  )

const renderDetail = () =>
  render(
    <MemoryRouter initialEntries={['/automations/auto_1']}>
      <Routes>
        <Route path="/automations/:id" element={<AutomationDetailPage />} />
      </Routes>
    </MemoryRouter>
  )

beforeEach(() => {
  hidden = false
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  localStorage.clear()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete document.hidden
})

describe.each([
  ['automations list', renderList],
  ['automation detail', renderDetail],
])('%s', (_name, renderPage) => {
  it('does not read storage again on a timer', () => {
    seed([automation()])
    renderPage()
    const read = vi.spyOn(Storage.prototype, 'getItem')
    act(() => {
      vi.advanceTimersByTime(60 * 1000)
    })
    expect(read).not.toHaveBeenCalled()
  })

  it('shows data saved after it rendered, without waiting for a timer', () => {
    seed([automation()])
    renderPage()
    expect(screen.getAllByText('Morning digest').length).toBeGreaterThan(0)

    seed([automation({ name: 'Evening digest' })])
    act(() => {
      window.dispatchEvent(new Event(ACTIVITY_EVENT))
    })
    expect(screen.getAllByText('Evening digest').length).toBeGreaterThan(0)
  })

  it('does not read storage while hidden, and catches up when shown again', () => {
    seed([automation()])
    renderPage()
    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))

    seed([automation({ name: 'Evening digest' })])
    const read = vi.spyOn(Storage.prototype, 'getItem')
    act(() => {
      window.dispatchEvent(new Event(ACTIVITY_EVENT))
      window.dispatchEvent(new StorageEvent('storage', { key: 'oa_automations_v2' }))
      vi.advanceTimersByTime(60 * 1000)
    })
    expect(read).not.toHaveBeenCalled()
    expect(screen.queryByText('Evening digest')).toBeNull()

    hidden = false
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(screen.getAllByText('Evening digest').length).toBeGreaterThan(0)
  })

  it('picks up a change made in another tab', () => {
    seed([automation()])
    renderPage()
    seed([automation({ name: 'Evening digest' })])
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'oa_automations_v2' }))
    })
    expect(screen.getAllByText('Evening digest').length).toBeGreaterThan(0)
  })
})
