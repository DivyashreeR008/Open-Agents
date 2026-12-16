import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const sampleAgent = {
    id: 'test-agent',
    name: 'Test Agent',
    description: 'Tests forced-colors support',
    category: 'Engineering',
    provider: 'openai',
    icon: 'Bot',
    outputType: 'markdown',
    systemPrompt: 'Be helpful.',
    inputs: [
      {
        id: 'tags',
        label: 'Tags',
        type: 'multiselect',
        options: ['Alpha', 'Beta'],
      },
    ],
  }
  const agentsResult = {
    agents: [sampleAgent],
    loading: false,
    error: null,
    reloadAgents: vi.fn(),
    catalogSize: 1,
  }
  const favoritesResult = {
    favorites: [],
    isFavorite: () => false,
    toggleFavorite: vi.fn(),
  }
  const collectionsResult = {
    collections: [],
    getAgentCollectionId: () => 'all',
    moveAgentToCollection: () => ({ ok: true }),
  }
  const apiKeyResult = {
    apiKey: '',
    setApiKey: vi.fn(),
    provider: 'openai',
    setProvider: vi.fn(),
  }
  const analyticsResult = {
    stats: {
      totalRuns: 3,
      uniqueAgents: 1,
      favoriteProvider: 'openai',
      currentStreak: 1,
      longestStreak: 1,
      avgRunsPerDay: 1.5,
      mostProductiveDay: '2026-12-16',
      topAgents: [{ agentId: 'test-agent', agentName: 'Test Agent', count: 3 }],
      providerDistribution: [{ name: 'openai', count: 3, pct: 100 }],
      categoryDistribution: [{ name: 'Engineering', count: 3, pct: 100 }],
      dailyRuns: [
        { date: '2026-12-15', count: 0 },
        { date: '2026-12-16', count: 3 },
      ],
      heatmapData: [
        { date: '2026-12-15', count: 0 },
        { date: '2026-12-16', count: 6 },
      ],
      recentRuns: [
        {
          id: 'test-agent_1',
          agentName: 'Test Agent',
          category: 'Engineering',
          provider: 'openai',
          model: 'gpt-4o',
          duration: 1200,
          timestamp: Date.now(),
        },
      ],
    },
    clearAnalytics: vi.fn(),
  }
  const schedulerResult = {
    jobs: [
      {
        id: 'job-1',
        label: 'Daily Digest',
        agentName: 'Test Agent',
        schedule: 'daily',
        enabled: true,
        lastRunAt: null,
        nextRunAt: Date.now() + 60000,
      },
      {
        id: 'job-2',
        label: 'Paused Digest',
        agentName: 'Test Agent',
        schedule: 'weekly',
        enabled: false,
        lastRunAt: null,
        nextRunAt: null,
      },
    ],
    results: [],
    running: {},
    toggleJob: vi.fn(),
    deleteJob: vi.fn(),
    runJob: vi.fn(),
    deleteResult: vi.fn(),
    clearResultsForJob: vi.fn(),
  }
  const automationsList = [
    {
      id: 'auto-1',
      name: 'Morning Brief',
      agentName: 'Test Agent',
      category: 'Engineering',
      enabled: true,
      schedule: 'daily',
      cron: '0 9 * * *',
      provider: 'openai',
      model: 'gpt-4o',
      emailNotification: true,
      lastRunAt: null,
      nextRunAt: Date.now() + 60000,
    },
    {
      id: 'auto-2',
      name: 'Paused Brief',
      agentName: 'Test Agent',
      category: 'Engineering',
      enabled: false,
      schedule: 'weekly',
      cron: '0 9 * * 1',
      provider: 'openai',
      model: 'gpt-4o',
      emailNotification: false,
      lastRunAt: null,
      nextRunAt: null,
    },
  ]
  const runsList = []
  return {
    agentsResult,
    favoritesResult,
    collectionsResult,
    apiKeyResult,
    analyticsResult,
    schedulerResult,
    automationsList,
    runsList,
  }
})

vi.mock('../lib/useAgents', () => ({
  useAgents: () => mocks.agentsResult,
}))

vi.mock('../lib/useFavorites', () => ({
  useFavorites: () => mocks.favoritesResult,
}))

vi.mock('../lib/useCollections', () => ({
  DEFAULT_COLLECTION_ID: 'all',
  useCollections: () => mocks.collectionsResult,
}))

vi.mock('../lib/useApiKey', async (importOriginal) => ({
  ...(await importOriginal()),
  useApiKey: () => mocks.apiKeyResult,
}))

vi.mock('../lib/useAnalytics', () => ({
  recordAnalyticsRun: vi.fn(),
  useAnalytics: () => mocks.analyticsResult,
}))

vi.mock('../lib/useScheduler', () => ({
  useScheduler: () => mocks.schedulerResult,
  SCHEDULE_OPTIONS: [
    { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' },
  ],
}))

vi.mock('../lib/automationsService', async (importOriginal) => ({
  ...(await importOriginal()),
  loadAutomations: () => mocks.automationsList,
  loadRuns: () => mocks.runsList,
  initAutomationEngine: vi.fn(),
  toggleAutomation: vi.fn(),
}))

import AgentCard from '../components/AgentCard'
import AgentRunner from '../components/AgentRunner'
import CreateAutomationModal from '../components/CreateAutomationModal'
import CustomSelect from '../components/CustomSelect'
import Navbar from '../components/Navbar'
import RunRating from '../components/RunRating'
import ScheduleAgentModal from '../components/ScheduleAgentModal'
import SuiteWizard from '../components/SuiteWizard'
import RecommendationWizardStep from '../components/recommendation/RecommendationWizardStep'
import AnalyticsPage from '../pages/AnalyticsPage'
import AutomationsPage from '../pages/AutomationsPage'
import BattleModeSetup from '../pages/BattleModeSetup'
import HomePage from '../pages/HomePage'
import SchedulerPage from '../pages/SchedulerPage'

const sampleAgent = {
  id: 'test-agent',
  name: 'Test Agent',
  description: 'Tests forced-colors support',
  category: 'Engineering',
  provider: 'openai',
  icon: 'Bot',
  outputType: 'markdown',
  systemPrompt: 'Be helpful.',
  inputs: [
    {
      id: 'tags',
      label: 'Tags',
      type: 'multiselect',
      options: ['Alpha', 'Beta'],
    },
  ],
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('Forced-colors accessibility support', () => {
  it('defines forced-colors system palette rules in index.css without disabling forced-color-adjust', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
    expect(css).toContain('@media (forced-colors: active)')
    expect(css).not.toContain('forced-color-adjust: none')
    expect(css).toContain('ButtonText')
    expect(css).toContain('ButtonFace')
    expect(css).toContain('CanvasText')
    expect(css).toContain('Highlight')
    expect(css).toContain('HighlightText')
    expect(css).toContain('Mark')
    expect(css).toContain('MarkText')
    expect(css).toContain('.forced-colors-switch-track')
    expect(css).toContain("[aria-pressed='true']")
    expect(css).toContain("[role='option'][aria-selected='true']")
    expect(css).toContain("[role='menuitemradio'][aria-checked='true']")
    expect(css).toContain("[role='progressbar']")
  })

  it('keeps custom toggle switches and schedule preset states structurally distinct in CreateAutomationModal', () => {
    const { container } = render(
      <CreateAutomationModal isOpen onClose={() => {}} preselectedAgent={sampleAgent} />
    )

    const switchTrack = container.querySelector('.forced-colors-switch-track')
    expect(switchTrack).not.toBeNull()
    expect(switchTrack).toHaveClass('border')

    const dailyPreset = screen.getByRole('button', { name: /Every day/i })
    const weeklyPreset = screen.getByRole('button', { name: /Every week/i })
    expect(dailyPreset).toHaveAttribute('aria-pressed', 'true')
    expect(weeklyPreset).toHaveAttribute('aria-pressed', 'false')
    expect(dailyPreset.querySelector('svg')).not.toBeNull()
    expect(weeklyPreset.querySelector('svg')).toBeNull()

    fireEvent.click(weeklyPreset)
    expect(weeklyPreset).toHaveAttribute('aria-pressed', 'true')
    expect(dailyPreset).toHaveAttribute('aria-pressed', 'false')
    expect(weeklyPreset.querySelector('svg')).not.toBeNull()
    expect(dailyPreset.querySelector('svg')).toBeNull()
  })

  it('exposes aria-pressed and border cues on AgentRunner view and batch toggles', () => {
    render(
      <MemoryRouter>
        <AgentRunner agent={sampleAgent} />
      </MemoryRouter>
    )

    const codeBtn = screen.getByRole('button', { name: 'Code' })
    const previewBtn = screen.getByRole('button', { name: 'Preview' })
    expect(codeBtn).toHaveAttribute('aria-pressed', 'true')
    expect(codeBtn).toHaveClass('border')
    expect(previewBtn).toHaveAttribute('aria-pressed', 'false')
    expect(previewBtn).toHaveClass('border')

    fireEvent.click(previewBtn)
    expect(previewBtn).toHaveAttribute('aria-pressed', 'true')
    expect(codeBtn).toHaveAttribute('aria-pressed', 'false')
  })

  it('renders checkmark and border indicators for selected Navbar theme and CustomSelect options', () => {
    render(
      <MemoryRouter>
        <Navbar sidebarOpen={false} setSidebarOpen={vi.fn()} />
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Theme settings' }))
    const radios = screen.getAllByRole('menuitemradio')
    const checkedRadio = radios.find((el) => el.getAttribute('aria-checked') === 'true')
    const uncheckedRadio = radios.find((el) => el.getAttribute('aria-checked') === 'false')
    expect(checkedRadio).toHaveClass('border')
    expect(checkedRadio.querySelector('svg.lucide-check')).not.toBeNull()
    expect(uncheckedRadio.querySelector('svg.lucide-check')).toBeNull()

    render(
      <CustomSelect
        label="Provider"
        value="openai"
        onChange={vi.fn()}
        options={[
          { value: 'openai', label: 'OpenAI' },
          { value: 'anthropic', label: 'Anthropic' },
        ]}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Provider' }))
    const options = screen.getAllByRole('option')
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
    expect(options[0]).toHaveClass('border')
    expect(options[0].querySelector('svg.lucide-check')).not.toBeNull()
    expect(options[1]).toHaveAttribute('aria-selected', 'false')
    expect(options[1].querySelector('svg.lucide-check')).toBeNull()
  })

  it('gives non-color selection states in SuiteWizard, ScheduleAgentModal, RecommendationWizardStep, BattleModeSetup, and RunRating', () => {
    const suite = {
      id: 'dev',
      name: 'Developer Suite',
      icon: 'Code2',
      color: '#ffffff',
      agents: ['test-agent'],
      quiz: {
        questions: [
          {
            id: 'q1',
            question: 'Focus area?',
            options: [
              { label: 'Frontend', tags: ['ui'] },
              { label: 'Backend', tags: ['api'] },
            ],
          },
        ],
      },
    }

    const { container: suiteContainer } = render(
      <MemoryRouter>
        <SuiteWizard suite={suite} onBack={vi.fn()} />
      </MemoryRouter>
    )
    expect(suiteContainer.querySelector('[role="progressbar"]')).toHaveClass('border')
    const frontendBtn = screen.getByRole('button', { name: 'Frontend' })
    expect(frontendBtn).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(frontendBtn)
    expect(frontendBtn).toHaveAttribute('aria-pressed', 'true')
    expect(frontendBtn.querySelector('svg.lucide-check')).not.toBeNull()

    render(
      <ScheduleAgentModal
        agent={sampleAgent}
        inputs={{}}
        provider="openai"
        apiKey=""
        onSchedule={vi.fn()}
        onClose={vi.fn()}
      />
    )
    const dailyFreq = screen.getByRole('button', { name: /Every day/i })
    const weeklyFreq = screen.getByRole('button', { name: /Every week/i })
    expect(dailyFreq).toHaveAttribute('aria-pressed', 'true')
    expect(dailyFreq.querySelector('svg.lucide-check')).not.toBeNull()
    expect(weeklyFreq).toHaveAttribute('aria-pressed', 'false')
    expect(weeklyFreq.querySelector('svg.lucide-check')).toBeNull()

    render(
      <RecommendationWizardStep
        stepIndex={4}
        preferences={{
          primaryGoal: 'coding',
          experienceLevel: 'intermediate',
          providerPreference: 'any',
          budgetPreference: 'balanced',
          extraPreferences: ['fast-setup'],
          freeTextGoal: '',
        }}
        errors={{}}
        setPreference={vi.fn()}
        toggleExtraPreference={vi.fn()}
      />
    )
    const pressedPref = screen
      .getAllByRole('button')
      .find((b) => b.getAttribute('aria-pressed') === 'true')
    expect(pressedPref).toHaveClass('border-2')
    expect(pressedPref.querySelector('svg.lucide-check')).not.toBeNull()

    render(
      <MemoryRouter>
        <BattleModeSetup />
      </MemoryRouter>
    )
    fireEvent.click(screen.getByRole('button', { name: /Test Agent/i }))
    const parallelBtn = screen.getByRole('button', { name: /Parallel/i })
    expect(parallelBtn).toHaveAttribute('aria-pressed', 'true')
    expect(parallelBtn.querySelector('svg.lucide-check')).not.toBeNull()

    render(<RunRating agentId="test-agent" runId="run-1" />)
    const goodBtn = screen.getByRole('button', { name: 'Good output' })
    expect(goodBtn).toHaveClass('border')
    expect(goodBtn).toHaveAttribute('aria-pressed', 'false')
  })

  it('adds borders and non-color indicators to badges, dots, and analytics charts', () => {
    const { container: cardContainer } = render(
      <MemoryRouter>
        <AgentCard agent={sampleAgent} variant="row" index={1} />
      </MemoryRouter>
    )
    expect(cardContainer.querySelector('.forced-colors-dot')).not.toBeNull()

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    )
    const indexViewBtn = screen.getByRole('button', { name: 'Index view' })
    expect(indexViewBtn).toHaveAttribute('aria-pressed', 'true')
    expect(indexViewBtn).toHaveClass('border')

    render(
      <MemoryRouter>
        <AutomationsPage />
      </MemoryRouter>
    )
    expect(screen.getByText('Active')).toHaveClass('border')
    expect(screen.getAllByText('Paused')[0]).toHaveClass('border', 'border-dashed')
    expect(screen.getByTitle('Pause Autopilot')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTitle('Resume Autopilot')).toHaveAttribute('aria-pressed', 'false')

    render(
      <MemoryRouter>
        <SchedulerPage />
      </MemoryRouter>
    )
    expect(screen.getAllByText('Paused').at(-1)).toHaveClass('border', 'border-dashed')
    expect(screen.getByTitle('Disable')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTitle('Enable')).toHaveAttribute('aria-pressed', 'false')

    const { container: analyticsContainer } = render(
      <MemoryRouter>
        <AnalyticsPage />
      </MemoryRouter>
    )
    expect(
      analyticsContainer.querySelectorAll('.forced-colors-heatmap-cell').length
    ).toBeGreaterThan(0)
    expect(analyticsContainer.querySelectorAll('.forced-colors-bar').length).toBeGreaterThan(0)
    expect(analyticsContainer.querySelectorAll('.forced-colors-bar-fill').length).toBeGreaterThan(0)
  })
})
