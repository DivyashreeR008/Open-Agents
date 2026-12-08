import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const svc = vi.hoisted(() => ({
  automations: [],
  runs: [],
  loadAutomations: vi.fn(),
  loadRuns: vi.fn(),
  toggleAutomation: vi.fn(),
  deleteAutomation: vi.fn(),
  runAutomationNow: vi.fn(),
  initAutomationEngine: vi.fn(),
  addExampleAutomations: vi.fn(),
  removeExampleAutomations: vi.fn(),
}))
const notification = vi.hoisted(() => ({ permission: 'default', request: vi.fn() }))

vi.mock('../lib/automationsService', () => ({
  loadAutomations: svc.loadAutomations,
  loadRuns: svc.loadRuns,
  toggleAutomation: svc.toggleAutomation,
  deleteAutomation: svc.deleteAutomation,
  runAutomationNow: svc.runAutomationNow,
  initAutomationEngine: svc.initAutomationEngine,
  addExampleAutomations: svc.addExampleAutomations,
  removeExampleAutomations: svc.removeExampleAutomations,
}))
vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: vi.fn() }))
vi.mock('../components/CreateAutomationModal', () => ({
  default: ({ isOpen, initialData }) =>
    isOpen ? <div role="dialog">Automation form {initialData?.name || 'new'}</div> : null,
}))

import AutomationsPage from './AutomationsPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <AutomationsPage />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  svc.automations = []
  svc.runs = []
  svc.loadAutomations.mockImplementation(() => svc.automations)
  svc.loadRuns.mockImplementation(() => svc.runs)
  notification.permission = 'default'
  notification.request.mockResolvedValue('granted')
})

afterEach(() => vi.unstubAllGlobals())

describe('AutomationsPage empty and notification states', () => {
  it('renders the first-automation state and zero summary counts', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'Scheduled Automations' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'No automations found' })).toBeInTheDocument()
    expect(screen.getByText(/Put your favorite agents on recurring autopilot/)).toBeInTheDocument()
    expect(
      screen.getByText('Total Automations').parentElement.nextElementSibling
    ).toHaveTextContent('0')
    expect(
      screen.getByText('Active Autopilots').parentElement.nextElementSibling
    ).toHaveTextContent('0')
    expect(svc.initAutomationEngine).toHaveBeenCalledTimes(1)
  })

  it('opens the create form from the empty state and the header', () => {
    const first = renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Schedule Your First Agent' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Automation form new')
    first.unmount()

    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /Schedule New Agent/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Automation form new')
  })

  it('requests notification permission and hides the prompt when granted', async () => {
    vi.stubGlobal('Notification', {
      permission: 'default',
      requestPermission: notification.request,
    })
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /Enable Alerts/ }))
    expect(notification.request).toHaveBeenCalledTimes(1)
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Enable Alerts/ })).not.toBeInTheDocument()
    )
  })

  it('omits the prompt for denied and unsupported browsers', () => {
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission: notification.request })
    const denied = renderPage()
    expect(screen.queryByRole('button', { name: /Enable Alerts/ })).not.toBeInTheDocument()
    denied.unmount()

    if ('Notification' in window) delete window.Notification
    renderPage()
    expect(screen.queryByRole('button', { name: /Enable Alerts/ })).not.toBeInTheDocument()
  })
})

describe('AutomationsPage automations without a key', () => {
  it('marks them and opens the edit form from the Add key button', () => {
    svc.automations = [
      {
        id: 'a1',
        name: 'Needs key',
        enabled: true,
        hasKey: false,
        schedule: 'daily',
        cron: '0 9 * * *',
      },
      {
        id: 'a2',
        name: 'Has key',
        enabled: true,
        hasKey: true,
        schedule: 'daily',
        cron: '0 9 * * *',
      },
    ]
    renderPage()

    expect(screen.getAllByText(/No API key/)).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Add an API key for Needs key' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Automation form Needs key')
  })
})

describe('AutomationsPage examples', () => {
  it('explains the first run instead of showing invented activity, and adds examples on request', () => {
    renderPage()
    expect(screen.getByText(/Nothing is created for you/)).toBeInTheDocument()
    expect(screen.queryByText('Example')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /add two example automations/i }))
    expect(svc.addExampleAutomations).toHaveBeenCalledTimes(1)
  })

  it('labels examples and removes them from one button', async () => {
    svc.automations = [
      { id: 'e1', name: 'Sample', example: true, enabled: false, hasKey: false },
      { id: 'a2', name: 'Mine', enabled: true, hasKey: true },
    ]
    svc.removeExampleAutomations.mockResolvedValue(1)
    renderPage()

    expect(screen.getByText('Example')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('1 example automation is shown')
    expect(screen.queryByRole('button', { name: /add two example/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Remove examples' }))
    await waitFor(() => expect(svc.removeExampleAutomations).toHaveBeenCalledTimes(1))
  })

  it('shows no examples notice when none exist', () => {
    svc.automations = [{ id: 'a2', name: 'Mine', enabled: true, hasKey: true }]
    renderPage()
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })
})
