import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectNoA11yViolations } from './a11y'

const mocks = vi.hoisted(() => ({
  agents: [
    {
      id: 'alpha',
      name: 'Alpha Agent',
      description: 'Writes clear summaries',
      category: 'Content Writing',
      provider: 'openai',
      icon: 'PenLine',
      outputType: 'markdown',
      systemPrompt: 'Summarize clearly.',
      inputs: [
        { id: 'topic', label: 'Topic', type: 'text', required: true },
        { id: 'channels', label: 'Channels', type: 'multiselect', options: ['email', 'slack'] },
      ],
    },
    {
      id: 'beta',
      name: 'Beta Agent',
      description: 'Audits code quality',
      category: 'Engineering',
      provider: 'anthropic',
      icon: 'Code2',
      outputType: 'markdown',
      systemPrompt: 'Review code.',
      inputs: [{ id: 'code', label: 'Code', type: 'textarea', required: true }],
    },
  ],
  favorites: ['alpha'],
  automation: {
    id: 'auto-1',
    name: 'Daily Digest',
    enabled: true,
    schedule: 'daily',
    cron: '0 9 * * *',
    agentId: 'alpha',
    agentName: 'Alpha Agent',
    provider: 'openai',
    model: 'gpt-4o',
    createdAt: 1700000000000,
    missedPolicy: 'skip',
    inputs: {},
  },
  toggleAutomation: vi.fn(),
  toggleJob: vi.fn(),
  jobs: [
    {
      id: 'job-1',
      label: 'Morning Briefing',
      agentId: 'alpha',
      agentName: 'Alpha Agent',
      schedule: 'daily',
      enabled: true,
      lastRunAt: null,
      nextRunAt: Date.now() + 60_000,
    },
  ],
  jobResults: [{ id: 'res-1', jobId: 'job-1', ranAt: Date.now(), duration: 500, output: 'Done' }],
}))

vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({ agents: mocks.agents, loading: false, catalogSize: mocks.agents.length }),
  AgentsContext: {
    _currentValue: { agents: mocks.agents, loading: false },
  },
}))

vi.mock('../lib/useFavorites', () => ({
  useFavorites: () => ({
    favorites: mocks.favorites,
    isFavorite: (id) => mocks.favorites.includes(id),
    toggleFavorite: vi.fn(),
  }),
}))

vi.mock('../lib/useHistory', () => ({
  useHistory: () => ({ history: [], deleteRun: vi.fn(), clearHistory: vi.fn() }),
}))

vi.mock('../lib/useCollections', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    useCollections: () => ({
      collections: [
        { id: original.DEFAULT_COLLECTION_ID, name: 'All Agents', agentIds: [] },
        { id: 'work', name: 'Work', agentIds: ['alpha'] },
      ],
      getAgentCollectionId: (id) => (id === 'alpha' ? 'work' : original.DEFAULT_COLLECTION_ID),
      moveAgentToCollection: () => ({ ok: true }),
    }),
  }
})

vi.mock('../lib/automationsService', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    loadAutomations: () => [mocks.automation],
    loadRuns: () => [],
    getAutomation: () => mocks.automation,
    getRunsForAutomation: () => [],
    getEmailLogs: () => [],
    toggleAutomation: mocks.toggleAutomation,
    initAutomationEngine: vi.fn(),
    createAutomation: vi.fn().mockResolvedValue({}),
  }
})

vi.mock('../lib/useScheduler', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    useScheduler: () => ({
      jobs: mocks.jobs,
      results: mocks.jobResults,
      running: {},
      toggleJob: mocks.toggleJob,
      deleteJob: vi.fn(),
      runJob: vi.fn(),
      deleteResult: vi.fn(),
      clearResultsForJob: vi.fn(),
    }),
  }
})

vi.mock('../lib/useDocumentTitle', () => ({ useDocumentTitle: () => {} }))
vi.mock('../hooks/useKeyboardShortcuts', () => ({ useKeyboardShortcuts: () => {} }))
vi.mock('../components/ApiKeyBar', () => ({ default: () => null }))
vi.mock('../components/CostEstimator', () => ({ default: () => null }))
vi.mock('../components/TokenCounter', () => ({ default: () => null }))
vi.mock('../components/VoiceInput', () => ({ default: () => null }))
vi.mock('../components/SuggestedChainPills', () => ({ default: () => null }))
vi.mock('../components/AgentActivity', () => ({ default: () => null }))
vi.mock('../components/PromptHistoryPanel', () => ({ default: () => null }))
vi.mock('../components/ScheduleAgentModal', () => ({ default: () => null }))

import Sidebar from '../components/Sidebar'
import AgentCard from '../components/AgentCard'
import AgentRunner from '../components/AgentRunner'
import BatchModeRunner from '../components/BatchModeRunner'
import CreateAutomationModal from '../components/CreateAutomationModal'
import SuiteWizard from '../components/SuiteWizard'
import Navbar from '../components/Navbar'
import RecommendationWizardStep from '../components/recommendation/RecommendationWizardStep'
import HomePage from '../pages/HomePage'
import AutomationDetailPage from '../pages/AutomationDetailPage'
import AutomationsPage from '../pages/AutomationsPage'
import SchedulerPage from '../pages/SchedulerPage'

function getLiveRegion(container) {
  return container.querySelector('[aria-live="polite"].sr-only')
}

function getLiveText(container) {
  return Array.from(container.querySelectorAll('[aria-live="polite"].sr-only'))
    .map((node) => node.textContent)
    .join(' ')
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.clearAllMocks()
})

describe('Selection, current, and pressed states (#353)', () => {
  it('reports aria-current on active sidebar collection links and active category', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/agents?collection=work']}>
        <Sidebar open onClose={vi.fn()} />
      </MemoryRouter>
    )

    const workLink = screen.getByRole('link', { name: /Work\s*1$/ })
    const allAgentsLink = screen.getByRole('link', { name: /All agents/ })
    expect(workLink).toHaveAttribute('aria-current', 'page')
    expect(allAgentsLink).not.toHaveAttribute('aria-current')

    await expectNoA11yViolations(container)
  })

  it('reports aria-current on active agent link and its category button in Sidebar', () => {
    render(
      <MemoryRouter initialEntries={['/agent/alpha']}>
        <Sidebar open onClose={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: /Alpha Agent/ })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(screen.getByRole('button', { name: /Writing/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: /Engineering/ })).not.toHaveAttribute('aria-current')
  })

  it('reports pressed state and announces changes on AgentRunner view mode, batch mode, and multiselect chips', async () => {
    const { container } = render(
      <MemoryRouter>
        <AgentRunner agent={mocks.agents[0]} />
      </MemoryRouter>
    )

    const viewGroup = screen.getByRole('group', { name: 'View mode' })
    const codeBtn = within(viewGroup).getByRole('button', { name: 'Code' })
    const previewBtn = within(viewGroup).getByRole('button', { name: 'Preview' })
    expect(codeBtn).toHaveAttribute('aria-pressed', 'true')
    expect(previewBtn).toHaveAttribute('aria-pressed', 'false')

    const batchBtn = screen.getByRole('button', { name: /batch mode/i })
    expect(batchBtn).toHaveAttribute('aria-pressed', 'false')

    const chipGroup = screen.getByRole('group', { name: 'Channels' })
    const emailChip = within(chipGroup).getByRole('button', { name: 'email' })
    expect(emailChip).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(emailChip)
    expect(emailChip).toHaveAttribute('aria-pressed', 'true')
    expect(getLiveRegion(container)).toHaveTextContent('email selected for Channels.')

    fireEvent.click(emailChip)
    expect(emailChip).toHaveAttribute('aria-pressed', 'false')
    expect(getLiveRegion(container)).toHaveTextContent('email deselected for Channels.')

    fireEvent.click(batchBtn)
    expect(screen.getByRole('button', { name: /exit batch mode/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(getLiveRegion(container)).toHaveTextContent('Batch mode enabled.')

    fireEvent.click(previewBtn)
    expect(previewBtn).toHaveAttribute('aria-pressed', 'true')
    expect(codeBtn).toHaveAttribute('aria-pressed', 'false')
    expect(getLiveRegion(container)).toHaveTextContent('Preview view selected.')

    await expectNoA11yViolations(container)
  })

  it('reports pressed state and announces multiselect changes in BatchModeRunner', () => {
    const { container } = render(
      <BatchModeRunner
        agent={mocks.agents[0]}
        provider="openai"
        apiKey="sk-test"
        selectedModel="gpt-4o"
        systemPrompt="Test"
      />
    )

    const group = screen.getByRole('group', { name: 'Channels' })
    const slackChip = within(group).getByRole('button', { name: 'slack' })
    expect(slackChip).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(slackChip)
    expect(slackChip).toHaveAttribute('aria-pressed', 'true')
    expect(getLiveRegion(container)).toHaveTextContent('slack selected for Channels.')
  })

  it('reports pressed state and announces changes in CreateAutomationModal', () => {
    const { container } = render(<CreateAutomationModal isOpen onClose={vi.fn()} />)

    const agentGroup = screen.getByRole('group', { name: 'Select AI agent' })
    const alphaBtn = within(agentGroup).getByRole('button', { name: /Alpha Agent/ })
    const betaBtn = within(agentGroup).getByRole('button', { name: /Beta Agent/ })
    expect(alphaBtn).toHaveAttribute('aria-pressed', 'true')
    expect(betaBtn).toHaveAttribute('aria-pressed', 'false')

    const chips = screen.getByRole('group', { name: 'Channels' })
    const emailChip = within(chips).getByRole('button', { name: 'email' })
    expect(emailChip).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(emailChip)
    expect(emailChip).toHaveAttribute('aria-pressed', 'true')
    expect(getLiveRegion(container)).toHaveTextContent('email selected for Channels.')

    const scheduleGroup = screen.getByRole('group', { name: 'Recurring autopilot interval' })
    const weeklyBtn = within(scheduleGroup).getByRole('button', { name: /Every week/ })
    expect(weeklyBtn).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(weeklyBtn)
    expect(weeklyBtn).toHaveAttribute('aria-pressed', 'true')
    expect(getLiveRegion(container)).toHaveTextContent('Schedule set to Every week (Mon 9:00 AM).')

    fireEvent.click(betaBtn)
    expect(betaBtn).toHaveAttribute('aria-pressed', 'true')
    expect(alphaBtn).toHaveAttribute('aria-pressed', 'false')
    expect(getLiveRegion(container)).toHaveTextContent('Selected agent: Beta Agent.')
  })

  it('reports pressed state and announces answers in SuiteWizard', () => {
    const suite = {
      id: 'test-suite',
      name: 'Test Suite',
      icon: 'Code2',
      color: '#111111',
      agents: ['alpha', 'beta'],
      quiz: {
        questions: [
          {
            question: 'What is your goal?',
            options: [
              { label: 'Write faster', tags: ['writing'] },
              { label: 'Review code', tags: ['code'] },
            ],
          },
          {
            question: 'Second question?',
            options: [{ label: 'Depth', tags: ['depth'] }],
          },
        ],
      },
    }

    const { container } = render(
      <MemoryRouter>
        <SuiteWizard suite={suite} onBack={vi.fn()} />
      </MemoryRouter>
    )

    const optionGroup = screen.getByRole('group', { name: 'What is your goal?' })
    const firstOpt = within(optionGroup).getByRole('button', { name: 'Write faster' })
    expect(firstOpt).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(firstOpt)
    expect(firstOpt).toHaveAttribute('aria-pressed', 'true')
    expect(getLiveRegion(container)).toHaveTextContent('Selected: Write faster.')

    fireEvent.click(screen.getByRole('button', { name: /Next/i }))
    expect(getLiveRegion(container)).toHaveTextContent('')
  })

  it('reports aria-pressed on AgentCard favorite button', () => {
    render(
      <MemoryRouter>
        <AgentCard agent={mocks.agents[0]} />
      </MemoryRouter>
    )

    expect(screen.getByRole('button', { name: 'Remove from favorites' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('groups filter rails and announces filter and view transitions on HomePage', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/agents']}>
        <HomePage />
      </MemoryRouter>
    )

    const categoryGroup = screen.getByRole('group', { name: 'Filter by category' })
    const providerGroup = screen.getByRole('group', { name: 'Filter by provider' })
    const writingChip = within(categoryGroup).getByRole('button', { name: /Writing/ })
    const openAiChip = within(providerGroup).getByRole('button', { name: /OpenAI/ })

    expect(writingChip).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(writingChip)
    expect(getLiveText(container)).toContain('Filtered by category Content Writing.')

    expect(openAiChip).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(openAiChip)
    expect(getLiveText(container)).toContain('Filtered by provider OpenAI.')

    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }))
    expect(getLiveText(container)).toContain('Switched to grid view.')
  })

  it('announces tab and autopilot toggle changes on AutomationDetailPage', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/automations/auto-1']}>
        <Routes>
          <Route path="/automations/:id" element={<AutomationDetailPage />} />
        </Routes>
      </MemoryRouter>
    )

    const toggleBtn = await screen.findByRole('button', { name: 'Pause Autopilot' })
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(toggleBtn)
    await waitFor(() => expect(mocks.toggleAutomation).toHaveBeenCalledWith('auto-1'))
    expect(getLiveRegion(container)).toHaveTextContent('Autopilot paused.')

    fireEvent.click(screen.getByRole('tab', { name: 'Agent Configuration' }))
    expect(getLiveRegion(container)).toHaveTextContent('Showing Agent Configuration tab.')
  })

  it('reports pressed and expanded states on AutomationsPage and SchedulerPage', async () => {
    const { container: autoContainer } = render(
      <MemoryRouter>
        <AutomationsPage />
      </MemoryRouter>
    )
    const pauseBtn = screen.getByTitle('Pause Autopilot')
    expect(pauseBtn).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(pauseBtn)
    await waitFor(() => expect(mocks.toggleAutomation).toHaveBeenCalledWith('auto-1'))
    expect(getLiveRegion(autoContainer)).toHaveTextContent('Daily Digest paused.')

    const { container: schedContainer } = render(
      <MemoryRouter>
        <SchedulerPage />
      </MemoryRouter>
    )
    const jobToggle = screen.getByTitle('Disable')
    expect(jobToggle).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(jobToggle)
    expect(mocks.toggleJob).toHaveBeenCalledWith('job-1')
    expect(getLiveRegion(schedContainer)).toHaveTextContent('Morning Briefing disabled.')

    const expandResults = screen.getByTitle('View results')
    expect(expandResults).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(expandResults)
    expect(expandResults).toHaveAttribute('aria-expanded', 'true')

    const viewResult = screen.getByRole('button', { name: 'View' })
    expect(viewResult).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(viewResult)
    expect(screen.getByRole('button', { name: 'Hide' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('announces theme and recommendation wizard selection changes politely', () => {
    const { container: navContainer } = render(
      <MemoryRouter>
        <Navbar sidebarOpen={false} setSidebarOpen={vi.fn()} />
      </MemoryRouter>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Theme settings' }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Dark' }))
    expect(getLiveRegion(navContainer)).toHaveTextContent('Theme set to Dark.')

    const { container: wizContainer } = render(
      <RecommendationWizardStep
        stepIndex={4}
        preferences={{
          primaryGoal: 'coding',
          experienceLevel: 'guided',
          providerPreference: 'any',
          budgetPreference: 'balanced',
          extraPreferences: [],
          freeTextGoal: '',
        }}
        errors={{}}
        setPreference={vi.fn()}
        toggleExtraPreference={vi.fn()}
      />
    )
    const group = screen.getByRole('group')
    const firstChip = within(group).getAllByRole('button')[0]
    fireEvent.click(firstChip)
    expect(getLiveRegion(wizContainer)).toHaveTextContent(/selected\./)
  })
})
