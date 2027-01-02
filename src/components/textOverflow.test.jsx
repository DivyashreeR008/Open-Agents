import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const {
  LONG_UNBROKEN,
  LONG_PROVIDER,
  LONG_PROMPT,
  longAgent,
  mockAgents,
  mockFavorites,
  mockCollections,
  mockHistory,
  mockListings,
  mockMarketplaceCategories,
  mockMarketplaceSorts,
  mockUserVotes,
  mockImportedIds,
  mockDrafts,
  mockPrompts,
  mockPromptFavorites,
  mocks,
} = vi.hoisted(() => {
  const LONG_UNBROKEN = 'SuperLongUnbrokenIdentifier_' + 'x'.repeat(160)
  const LONG_PROVIDER = 'CustomEnterpriseMultiRegionLLMProvider_' + 'p'.repeat(80)
  const LONG_PROMPT = 'https://example.com/' + 'very-long-unbroken-path-segment-'.repeat(12) + 'end'

  const longAgent = {
    id: 'long-agent-id',
    name: LONG_UNBROKEN,
    description: `Description with ${LONG_PROMPT}`,
    category: 'Engineering',
    provider: LONG_PROVIDER,
    icon: 'Bot',
    outputType: 'text',
    systemPrompt: `System prompt with ${LONG_PROMPT}`,
    inputs: [
      {
        id: 'prompt',
        label: `Input label ${LONG_UNBROKEN}`,
        type: 'textarea',
        placeholder: LONG_PROMPT,
        options: [LONG_UNBROKEN],
        required: true,
      },
    ],
  }

  const mockPromptEntry = {
    id: 'p1',
    text: LONG_PROMPT,
    agentId: 'long-agent-id',
    agentName: LONG_UNBROKEN,
    createdAt: Date.now(),
    favorite: false,
  }

  return {
    LONG_UNBROKEN,
    LONG_PROVIDER,
    LONG_PROMPT,
    longAgent,
    mockAgents: [longAgent],
    mockFavorites: [],
    mockCollections: [
      { id: 'all', name: 'All Agents', agentIds: ['long-agent-id'] },
      { id: 'col-long', name: LONG_UNBROKEN, agentIds: [] },
    ],
    mockHistory: [],
    mockListings: [
      {
        id: 'listing-1',
        name: LONG_UNBROKEN,
        author: `Author_${LONG_UNBROKEN}`,
        category: `Category_${LONG_UNBROKEN}`,
        description: `Marketplace description ${LONG_PROMPT}`,
        tags: ['test'],
        importCount: 3,
        ratings: [],
        publishedAt: '2026-01-01T00:00:00Z',
      },
    ],
    mockMarketplaceCategories: ['Engineering', 'Writing'],
    mockMarketplaceSorts: [{ value: 'newest', label: 'Newest' }],
    mockUserVotes: {},
    mockImportedIds: new Set(),
    mockDrafts: [],
    mockPrompts: [mockPromptEntry],
    mockPromptFavorites: [],
    mocks: {
      streamAgent: vi.fn(),
      runBatch: vi.fn(),
    },
  }
})

vi.mock('../lib/useFavorites', () => ({
  useFavorites: () => ({
    isFavorite: () => false,
    toggleFavorite: vi.fn(),
    favorites: mockFavorites,
  }),
}))

vi.mock('./ScheduleAgentModal', () => ({
  default: () => null,
}))

vi.mock('../lib/useAgents', () => ({
  useAgents: () => ({
    agents: mockAgents,
    loading: false,
    error: null,
    reloadAgents: vi.fn(),
    catalogSize: 1,
  }),
}))

vi.mock('../lib/useCollections', () => ({
  DEFAULT_COLLECTION_ID: 'all',
  useCollections: () => ({
    collections: mockCollections,
    getAgentCollectionId: () => 'all',
  }),
}))

vi.mock('../lib/useHistory', () => ({
  useHistory: () => ({
    history: mockHistory,
    saveRun: vi.fn(),
    deleteRun: vi.fn(),
    clearHistory: vi.fn(),
  }),
}))

vi.mock('../lib/useApiKey', async (importOriginal) => ({
  ...(await importOriginal()),
  useSavedProviders: () => [],
  useApiKey: () => ({
    provider: 'openai',
    setProvider: vi.fn(),
    apiKey: 'sk-test-key',
    setApiKey: vi.fn(),
    saveForSession: false,
    setSaveForSession: vi.fn(),
  }),
  readSessionKeyExpiryInfo: () => null,
  validateApiKeyFormat: () => null,
}))

vi.mock('../lib/llmAdapter', () => ({
  streamAgent: mocks.streamAgent,
  runAgent: vi.fn(),
  fetchGeminiModels: vi.fn().mockResolvedValue([]),
}))

vi.mock('../lib/batchRunner', () => ({
  runBatch: mocks.runBatch,
  parsePastedLines: (text) => text.split('\n').filter(Boolean),
  parseCSV: () => ({ rows: [] }),
}))

vi.mock('../hooks/useWorkflows', () => ({
  fetchWorkflowById: vi.fn(),
  incrementUsage: vi.fn(),
}))

vi.mock('../lib/marketplace', () => ({
  MARKETPLACE_CATEGORIES: mockMarketplaceCategories,
  MARKETPLACE_SORTS: mockMarketplaceSorts,
  formatPublishedDate: () => '',
  getImportNotice: () => '',
  getMarketplaceListingPath: (id) => `/marketplace/listings/${encodeURIComponent(id)}`,
  loadListings: () => mockListings,
  loadUserVotes: () => mockUserVotes,
  getImportedListingIds: () => mockImportedIds,
  loadDrafts: () => mockDrafts,
  filterListings: (items) => items,
  sortListings: (items) => items,
  importAgent: vi.fn(),
  rateAgent: vi.fn(),
  getAverageRating: () => 0,
}))

vi.mock('../lib/usePromptHistory', () => ({
  usePromptHistory: () => ({
    prompts: mockPrompts,
    favorites: mockPromptFavorites,
    savePrompt: vi.fn(),
    deletePrompt: vi.fn(),
    clearHistory: vi.fn(),
    toggleFavorite: vi.fn(),
    searchPrompts: () => mockPrompts,
  }),
}))

import { MODELS, registerProviderModels } from '../lib/resolveAgentModel'
import AgentCard from './AgentCard'
import AgentRunner, { AGENT_RUNNER_PROMPT_HISTORY_LABEL } from './AgentRunner'
import AgentPreviewPanel from './AgentPreviewPanel'
import OutputRenderer from './OutputRenderer'
import PromptHistoryPanel from './PromptHistoryPanel'
import CustomSelect from './CustomSelect'
import RecentRuns from './RecentRuns'
import BatchModeRunner from './BatchModeRunner'
import BattleModeArena from '../pages/BattleModeArena'
import BattleModeSetup from '../pages/BattleModeSetup'
import BattleModeWinner from '../pages/BattleModeWinner'
import WorkflowRunner from '../pages/WorkflowRunner'
import MarketplacePage from '../pages/MarketplacePage'
import HomePage from '../pages/HomePage'

describe('Text overflow and wrapping regression tests (#348)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('AgentCard grid variant constrains long agent name, description, and provider with titles', () => {
    render(
      <MemoryRouter>
        <AgentCard agent={longAgent} variant="grid" />
      </MemoryRouter>
    )

    const link = screen.getByRole('link')
    expect(link).toHaveClass('min-w-0')

    const heading = screen.getByRole('heading', { level: 3 })
    expect(heading).toHaveClass('truncate')
    expect(heading).toHaveAttribute('title', LONG_UNBROKEN)
    expect(heading.parentElement).toHaveClass('min-w-0', 'flex-1')

    const description = screen.getByText(/Description with/)
    expect(description).toHaveClass('break-words', 'line-clamp-2')

    const copyBtn = screen.getByRole('button', { name: /Copy prompt/i })
    expect(copyBtn.parentElement).toHaveClass('shrink-0')
  })

  it('AgentCard row variant allows name to shrink and constrains provider badge with title', () => {
    render(
      <MemoryRouter>
        <AgentCard agent={longAgent} variant="row" index={1} />
      </MemoryRouter>
    )

    const link = screen.getByRole('link')
    expect(link).toHaveClass('min-w-0')

    const nameEl = screen.getByText(LONG_UNBROKEN)
    expect(nameEl).toHaveClass('truncate')
    expect(nameEl.parentElement).toHaveClass('min-w-0', 'flex-1')
    expect(nameEl.parentElement).toHaveAttribute('title', LONG_UNBROKEN)

    const copyBtn = screen.getByRole('button', { name: /Copy prompt/i })
    expect(copyBtn.parentElement).toHaveClass('shrink-0')
  })

  it('AgentRunner wraps long agent name, provider badge, description, and streaming output', async () => {
    // AgentRunner blocks a run when the provider does not list the selected model.
    registerProviderModels(LONG_PROVIDER, MODELS.openai)
    let resolveStream
    mocks.streamAgent.mockImplementation(
      ({ onChunk }) =>
        new Promise((resolve) => {
          resolveStream = resolve
          onChunk(LONG_PROMPT)
        })
    )

    const { unmount } = render(
      <MemoryRouter>
        <AgentRunner agent={longAgent} />
      </MemoryRouter>
    )

    const heading = screen.getByRole('heading', { level: 1, name: LONG_UNBROKEN })
    expect(heading).toHaveClass('[overflow-wrap:anywhere]')
    expect(heading.closest('.flex-1')).toHaveClass('min-w-0')

    const providerBadge = screen.getByText(LONG_PROVIDER)
    expect(providerBadge).toHaveClass('max-w-full', '[overflow-wrap:anywhere]')

    const historyBtn = screen.getByRole('button', { name: AGENT_RUNNER_PROMPT_HISTORY_LABEL })
    expect(historyBtn.parentElement).toHaveClass('shrink-0')

    const runBtn = screen.getByRole('button', { name: /Run Agent/i })
    expect(runBtn.parentElement).toHaveClass('flex-wrap')

    const textarea = screen.getByRole('textbox', { name: new RegExp(LONG_UNBROKEN) })
    fireEvent.change(textarea, { target: { value: 'hello' } })
    fireEvent.click(runBtn)

    const streamingPre = await screen.findByText(LONG_PROMPT, { selector: 'pre' })
    expect(streamingPre).toHaveClass('whitespace-pre-wrap', '[overflow-wrap:anywhere]')

    resolveStream({ content: LONG_PROMPT, duration: 100 })
    unmount()
  })

  it('AgentPreviewPanel constrains long agent metadata and input descriptions', () => {
    render(<AgentPreviewPanel agent={longAgent} />)

    const heading = screen.getByRole('heading', { level: 2, name: LONG_UNBROKEN })
    expect(heading).toHaveClass('[overflow-wrap:anywhere]')
    expect(heading.closest('.flex-1')).toHaveClass('min-w-0')

    const typeBadge = screen.getByText('Textarea')
    expect(typeBadge).toHaveClass('shrink-0')

    const placeholder = screen.getByText(new RegExp(`Placeholder: "${LONG_PROMPT}"`))
    expect(placeholder).toHaveClass('[overflow-wrap:anywhere]')
    expect(placeholder.parentElement).toHaveClass('min-w-0', 'flex-1')
  })

  it('OutputRenderer wraps toolbar buttons and constrains text and markdown outputs', () => {
    const { rerender } = render(
      <OutputRenderer
        content={LONG_PROMPT}
        outputType="text"
        agentName={LONG_UNBROKEN}
        systemPrompt=""
        userMessage=""
      />
    )

    const exportBtn = screen.getByRole('button', { name: /Export PDF/i })
    expect(exportBtn.parentElement).toHaveClass('flex-wrap')
    expect(exportBtn.parentElement.parentElement).toHaveClass('flex-wrap')

    const pre = screen.getByText(LONG_PROMPT)
    expect(pre.tagName).toBe('PRE')
    expect(pre).toHaveClass('whitespace-pre-wrap', '[overflow-wrap:anywhere]')

    rerender(
      <OutputRenderer
        content={`Paragraph with ${LONG_PROMPT}`}
        outputType="markdown"
        agentName={LONG_UNBROKEN}
        systemPrompt=""
        userMessage=""
      />
    )

    const markdownParagraph = screen.getByText(new RegExp(LONG_PROMPT))
    expect(markdownParagraph.closest('.markdown-output')).toBeInTheDocument()
  })

  it('PromptHistoryPanel wraps long pasted prompts and truncates long agent names with title', () => {
    render(<PromptHistoryPanel open={true} onClose={vi.fn()} onUsePrompt={vi.fn()} />)

    const promptParagraph = screen.getByText(/https:\/\/example\.com\//)
    expect(promptParagraph).toHaveClass('whitespace-pre-wrap', '[overflow-wrap:anywhere]')

    const agentTag = screen.getByText(LONG_UNBROKEN)
    expect(agentTag).toHaveClass('min-w-0', 'truncate')
    expect(agentTag).toHaveAttribute('title', LONG_UNBROKEN)

    const deleteBtn = screen.getByRole('button', { name: /Delete prompt/i })
    expect(deleteBtn.parentElement).toHaveClass('shrink-0')
  })

  it('BattleModeArena wraps pane headers and constrains long agent names', () => {
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/battle/arena',
            state: {
              agent: longAgent,
              inputs: { prompt: LONG_PROMPT },
              apiKeys: { openai: '', anthropic: '', gemini: '', openrouter: '' },
            },
          },
        ]}
      >
        <BattleModeArena />
      </MemoryRouter>
    )

    const subtitle = screen.getByText(/across your configured providers/i)
    expect(subtitle).toHaveClass('[overflow-wrap:anywhere]')

    const openaiTitle = screen.getByRole('heading', { level: 2, name: 'GPT-4o' })
    expect(openaiTitle).toHaveClass('min-w-0', '[overflow-wrap:anywhere]')
    expect(openaiTitle.parentElement).toHaveClass('flex-wrap')

    const statusBadge = screen.getByTestId('arena-status-openai')
    expect(statusBadge).toHaveClass('shrink-0')
  })

  it('BattleModeSetup and BattleModeWinner constrain long agent names and provider labels', () => {
    const { unmount } = render(
      <MemoryRouter>
        <BattleModeSetup />
      </MemoryRouter>
    )

    const cardName = screen.getByText(LONG_UNBROKEN)
    expect(cardName).toHaveClass('min-w-0', 'flex-1', '[overflow-wrap:anywhere]')
    expect(cardName.closest('button')).toHaveClass('min-w-0')
    unmount()

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/battle/winner',
            state: {
              provider: { id: 'custom', label: LONG_PROVIDER },
              content: LONG_PROMPT,
              duration: 1200,
              agentName: LONG_UNBROKEN,
            },
          },
        ]}
      >
        <BattleModeWinner />
      </MemoryRouter>
    )

    expect(screen.getByText(LONG_PROVIDER)).toHaveClass('[overflow-wrap:anywhere]')
    expect(screen.getByText(new RegExp(`Agent: ${LONG_UNBROKEN}`))).toHaveClass(
      '[overflow-wrap:anywhere]'
    )
  })

  it('WorkflowRunner wraps long workflow titles and step agent names', () => {
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/workflows/run',
            state: {
              workflow: {
                id: 'wf-1',
                title: `Workflow ${LONG_UNBROKEN}`,
                agents: [longAgent.id],
              },
            },
          },
        ]}
      >
        <Routes>
          <Route path="/workflows/run" element={<WorkflowRunner />} />
        </Routes>
      </MemoryRouter>
    )

    const title = screen.getByRole('heading', { level: 1 })
    expect(title).toHaveClass('[overflow-wrap:anywhere]')
    expect(title.parentElement).toHaveClass('min-w-0', 'flex-1')

    const stepName = screen.getByText(LONG_UNBROKEN)
    expect(stepName).toHaveClass('[overflow-wrap:anywhere]')

    const runBtn = screen.getByRole('button', { name: /Run Workflow/i })
    expect(runBtn.parentElement).toHaveClass('flex-wrap')
  })

  it('BatchModeRunner wraps action toolbar and constrains long row inputs and outputs', async () => {
    mocks.runBatch.mockImplementation(async ({ onItemUpdate }) => {
      onItemUpdate(0, { status: 'done', output: LONG_PROMPT })
    })

    render(
      <BatchModeRunner
        agent={longAgent}
        provider="openai"
        apiKey="sk-test"
        selectedModel="gpt-4o"
        systemPrompt=""
      />
    )

    const pasteArea = screen.getByRole('textbox', { name: /Batch items, one per line/i })
    fireEvent.change(pasteArea, { target: { value: LONG_UNBROKEN } })

    const runBtn = screen.getByRole('button', { name: /Run Batch/i })
    expect(runBtn.parentElement).toHaveClass('flex-wrap')
    fireEvent.click(runBtn)

    await waitFor(() => expect(screen.getByText(LONG_PROMPT)).toBeInTheDocument())

    const rowInput = screen.getByText(LONG_UNBROKEN, { selector: 'span' })
    expect(rowInput).toHaveClass('min-w-0', 'flex-1', 'truncate')
    expect(rowInput).toHaveAttribute('title', LONG_UNBROKEN)

    const rowOutput = screen.getByText(LONG_PROMPT)
    expect(rowOutput).toHaveClass('whitespace-pre-wrap', '[overflow-wrap:anywhere]')
  })

  it('MarketplacePage constrains long listing name, author, category, and description', () => {
    render(
      <MemoryRouter>
        <MarketplacePage />
      </MemoryRouter>
    )

    const title = screen.getByRole('heading', { level: 3, name: LONG_UNBROKEN })
    expect(title).toHaveClass('truncate')
    expect(title).toHaveAttribute('title', LONG_UNBROKEN)

    const author = screen.getByText(new RegExp(`by Author_${LONG_UNBROKEN}`))
    expect(author).toHaveClass('truncate')

    const category = screen.getByText(`Category_${LONG_UNBROKEN}`)
    expect(category).toHaveClass('max-w-full', 'truncate')
    expect(category).toHaveAttribute('title', `Category_${LONG_UNBROKEN}`)

    const description = screen.getByText(new RegExp(`Marketplace description ${LONG_PROMPT}`))
    expect(description).toHaveClass('line-clamp-2', '[overflow-wrap:anywhere]')
  })

  it('HomePage constrains long collection title and empty-search query text', () => {
    render(
      <MemoryRouter initialEntries={[`/agents?collection=col-long&q=${LONG_UNBROKEN}`]}>
        <HomePage />
      </MemoryRouter>
    )

    const heading = screen.getByRole('heading', { level: 1, name: LONG_UNBROKEN })
    expect(heading).toHaveClass('[overflow-wrap:anywhere]')

    const emptyHeading = screen.getByRole('heading', {
      level: 3,
      name: new RegExp(`No agents match "${LONG_UNBROKEN}"`),
    })
    expect(emptyHeading).toHaveClass('[overflow-wrap:anywhere]')
  })

  it('CustomSelect truncates long selected option with min-w-0 and title', () => {
    render(
      <CustomSelect
        label="Provider"
        value={LONG_PROVIDER}
        onChange={vi.fn()}
        options={[{ value: LONG_PROVIDER, label: LONG_PROVIDER }]}
      />
    )

    const labelSpan = screen.getByText(LONG_PROVIDER)
    expect(labelSpan).toHaveClass('truncate')
    expect(labelSpan).toHaveAttribute('title', LONG_PROVIDER)
    expect(labelSpan.parentElement).toHaveClass('min-w-0', 'flex-1', 'truncate')
  })

  it('RecentRuns constrains long agent names, providers, and unbroken output', () => {
    render(
      <RecentRuns
        history={[
          {
            id: 'r1',
            agentId: 'long-agent-id',
            agentName: LONG_UNBROKEN,
            provider: LONG_PROVIDER,
            timestamp: Date.now(),
            output: LONG_PROMPT,
          },
        ]}
        onRerun={vi.fn()}
        onCopy={vi.fn()}
        onDelete={vi.fn()}
        onClearAll={vi.fn()}
      />
    )

    const agentHeading = screen.getByRole('heading', { level: 3, name: LONG_UNBROKEN })
    expect(agentHeading).toHaveClass('truncate')
    expect(agentHeading).toHaveAttribute('title', LONG_UNBROKEN)

    const providerEl = screen.getByText(LONG_PROVIDER)
    expect(providerEl).toHaveClass('truncate')
    expect(providerEl).toHaveAttribute('title', LONG_PROVIDER)

    const outputEl = screen.getByText(LONG_PROMPT)
    expect(outputEl).toHaveClass('line-clamp-3', '[overflow-wrap:anywhere]')
  })
})
