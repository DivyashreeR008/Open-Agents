import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { expectNoA11yViolations } from '../test/a11y'
import { readStoredList, readStoredMap } from '../test/storageTestHelpers'
import ListingDetailPage from './ListingDetailPage'

const LISTINGS_KEY = 'oa_marketplace_listings'
const DRAFTS_KEY = 'oa_marketplace_drafts'
const REPORTS_KEY = 'oa_marketplace_reports'

const FULL_DESCRIPTION =
  'A very thorough description explaining how this agent reviews pull requests, highlights edge cases, suggests minimal refactors, and summarizes risk across large diffs without losing context.'

const SYSTEM_PROMPT = 'You are a meticulous senior engineer reviewing diffs.'

const README_CONTENT = [
  '# Usage Guide',
  '',
  'Run with a git diff.',
  '',
  '| Input | Purpose |',
  '| --- | --- |',
  '| diff | Changes |',
  '',
  '[Docs](https://example.com/docs)',
  '',
  '![Architecture diagram](https://images.example/arch.png)',
  '',
  '<script>window.__xss = true</script>',
  '<img src="https://tracker.example/pixel.png" />',
  '[Bad](javascript:alert(1))',
].join('\n')

const seedListing = (overrides = {}) => ({
  id: 'mkt_detail',
  name: 'Code Review Assistant',
  description: FULL_DESCRIPTION,
  tags: ['code-review', 'engineering', 'pr-review'],
  category: 'Research',
  readme: README_CONTENT,
  author: 'Ada Lovelace',
  config: {
    baseAgentId: 'code-reviewer',
    provider: 'openai',
    outputType: 'markdown',
    systemPrompt: SYSTEM_PROMPT,
    apiKey: 'YOUR_APIKEY_HERE',
    auth: { token: 'YOUR_TOKEN_HERE' },
    agentSnapshot: {
      id: 'code-reviewer',
      provider: 'openai',
      defaultProvider: 'openai',
      model: 'gpt-4o',
      outputType: 'markdown',
      inputs: [
        { id: 'diff', label: 'Git diff', type: 'code', required: true },
        { id: 'focus', label: 'Focus area', type: 'text', required: false },
      ],
      systemPrompt: SYSTEM_PROMPT,
    },
  },
  sanitizedFields: ['apiKey', 'auth.token'],
  importCount: 4,
  ratingTotal: 9,
  ratingCount: 2,
  reportCount: 1,
  publishedAt: '2026-03-15T10:00:00.000Z',
  ...overrides,
})

function renderAt(path = '/marketplace/listings/mkt_detail') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/marketplace" element={<div>Marketplace index</div>} />
        <Route path="/marketplace/drafts" element={<div>Drafts index</div>} />
        <Route path="/marketplace/listings/:id" element={<ListingDetailPage />} />
      </Routes>
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
  document.title = ''
  delete window.__xss
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  delete window.__xss
})

describe('ListingDetailPage', () => {
  it('renders complete listing details when opened via direct URL', () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    renderAt('/marketplace/listings/mkt_detail')

    expect(screen.getByRole('heading', { level: 1, name: 'Code Review Assistant' })).toBeVisible()
    const description = screen.getByText(FULL_DESCRIPTION)
    expect(description).toBeVisible()
    expect(description).not.toHaveClass('line-clamp-2')
    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument()
    expect(screen.getByText('Research')).toBeInTheDocument()
    expect(screen.getByText('Published Mar 15, 2026')).toBeInTheDocument()
    expect(screen.getByText('code-review')).toBeInTheDocument()
    expect(screen.getByText('engineering')).toBeInTheDocument()
    expect(screen.getByText('pr-review')).toBeInTheDocument()
    expect(screen.getByText('4 imports')).toBeInTheDocument()
    expect(screen.getByText('4.5 (2)')).toBeInTheDocument()
    expect(screen.getByText('1 report')).toBeInTheDocument()
  })

  it('renders README with safe Markdown and drops raw HTML and unsafe links', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const { container } = renderAt()

    expect(
      await screen.findByRole('heading', { name: 'Usage Guide' }, { timeout: 5000 })
    ).toBeInTheDocument()
    expect(screen.getByRole('table')).toHaveTextContent('Input')
    expect(screen.getByRole('link', { name: 'Docs' })).toHaveAttribute(
      'href',
      'https://example.com/docs'
    )
    expect(
      screen.getByRole('button', { name: 'Load image from images.example' })
    ).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('[href^="javascript:"]')).toBeNull()
    expect(container.innerHTML).not.toContain('tracker.example')
    expect(container.innerHTML).not.toContain('javascript:')
    expect(window.__xss).toBeUndefined()
  })

  it('displays credential field paths without exposing placeholder values', () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const { container } = renderAt()

    expect(screen.getByText('apiKey')).toBeInTheDocument()
    expect(screen.getByText('auth.token')).toBeInTheDocument()
    expect(screen.getByText(/own.*(credential|value|key)|draft/i)).toBeInTheDocument()
    expect(container.textContent).not.toContain('YOUR_APIKEY_HERE')
    expect(container.textContent).not.toContain('YOUR_TOKEN_HERE')
  })

  it('never renders a raw secret sentinel from a legacy or untrusted config', () => {
    const sentinel = 'sk-sentinel-never-render-98765'
    const nestedSentinel = 'tok-nested-sentinel-54321'
    localStorage.setItem(
      LISTINGS_KEY,
      JSON.stringify([
        seedListing({
          config: {
            baseAgentId: 'code-reviewer',
            provider: 'openai',
            outputType: 'markdown',
            apiKey: sentinel,
            auth: { token: nestedSentinel },
          },
          sanitizedFields: ['apiKey', 'auth.token'],
        }),
      ])
    )
    const { container } = renderAt()

    expect(screen.getByText('apiKey')).toBeInTheDocument()
    expect(screen.getByText('auth.token')).toBeInTheDocument()
    expect(container.textContent).not.toContain(sentinel)
    expect(container.textContent).not.toContain(nestedSentinel)
    expect(container.innerHTML).not.toContain(sentinel)
    expect(container.innerHTML).not.toContain(nestedSentinel)
  })

  it('displays safe metadata from config and agentSnapshot', () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    renderAt()

    expect(screen.getByText(/openai/i)).toBeInTheDocument()
    expect(screen.getByText('markdown')).toBeInTheDocument()
    expect(screen.getByText('gpt-4o')).toBeInTheDocument()
    expect(screen.getByText('code-reviewer')).toBeInTheDocument()
    expect(screen.getByText('Git diff')).toBeInTheDocument()
    expect(screen.getByText('Focus area')).toBeInTheDocument()
  })

  it('keeps the system prompt collapsed by default and toggles via keyboard', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const user = userEvent.setup()
    renderAt()

    const toggle = screen.getByRole('button', { name: /system prompt/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(SYSTEM_PROMPT)).not.toBeInTheDocument()

    toggle.focus()
    await user.keyboard('{Enter}')
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(SYSTEM_PROMPT)).toBeVisible()

    await user.keyboard(' ')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(SYSTEM_PROMPT)).not.toBeInTheDocument()
  })

  it('redacts known credential patterns inside the system prompt while keeping text readable', async () => {
    const apiKeySentinel = 'sk-proj-TestSentinelKey1234567890'
    const ghTokenSentinel = 'ghp_TestSentinelGitHubToken123456'
    const passwordSentinel = 'SuperSecretSentinel99'
    const promptWithSecrets = [
      'You are a helpful code reviewer. Focus on clarity and edge cases.',
      `Key: ${apiKeySentinel}`,
      `Token: ${ghTokenSentinel}`,
      `password=${passwordSentinel}`,
    ].join('\n')

    localStorage.setItem(
      LISTINGS_KEY,
      JSON.stringify([
        seedListing({
          config: {
            baseAgentId: 'code-reviewer',
            provider: 'openai',
            outputType: 'markdown',
            systemPrompt: promptWithSecrets,
          },
          sanitizedFields: [],
        }),
      ])
    )
    const user = userEvent.setup()
    const { container } = renderAt()

    await user.click(screen.getByRole('button', { name: /system prompt/i }))

    expect(
      screen.getByText(/You are a helpful code reviewer\. Focus on clarity and edge cases\./)
    ).toBeVisible()
    expect(screen.getByText(/\[REDACTED\]/)).toBeVisible()
    expect(container.textContent).not.toContain(apiKeySentinel)
    expect(container.textContent).not.toContain(ghTokenSentinel)
    expect(container.textContent).not.toContain(passwordSentinel)
    expect(container.innerHTML).not.toContain(apiKeySentinel)
    expect(container.innerHTML).not.toContain(ghTokenSentinel)
    expect(container.innerHTML).not.toContain(passwordSentinel)
  })

  it('handles older listings missing optional fields gracefully', () => {
    localStorage.setItem(
      LISTINGS_KEY,
      JSON.stringify([
        {
          id: 'mkt_old',
          name: 'Legacy Helper',
          description: 'Minimal stored listing.',
          category: 'Research',
          author: 'Old Author',
          config: {},
        },
      ])
    )
    renderAt('/marketplace/listings/mkt_old')

    expect(screen.getByRole('heading', { level: 1, name: 'Legacy Helper' })).toBeVisible()
    expect(screen.getByText('Minimal stored listing.')).toBeVisible()
    expect(screen.getByText(/date unknown/i)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /readme/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /system prompt/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/\b\d+ reports?\b/i)).not.toBeInTheDocument()
  })

  it('renders a not-found state for an invalid or missing listing ID', async () => {
    const user = userEvent.setup()
    renderAt('/marketplace/listings/does-not-exist')

    expect(screen.getByText('Listing not found')).toBeInTheDocument()
    expect(document.title).toContain('Listing not found')

    await user.click(screen.getByRole('link', { name: /back to marketplace/i }))
    expect(screen.getByText('Marketplace index')).toBeInTheDocument()
  })

  it('imports directly from the detail page and updates counts and draft link', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const user = userEvent.setup()
    renderAt()

    await user.click(screen.getByRole('button', { name: 'Import' }))

    expect(screen.getByRole('status')).toHaveTextContent(
      /Imported "Code Review Assistant \(imported\)"/
    )
    expect(screen.getByRole('button', { name: 'Imported' })).toBeDisabled()
    expect(screen.getByText('5 imports')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View draft' })).toHaveAttribute(
      'href',
      '/marketplace/drafts'
    )
    expect(readStoredList(DRAFTS_KEY)).toHaveLength(1)
  })

  it('shows already-imported state when a draft exists for the listing', () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    localStorage.setItem(
      DRAFTS_KEY,
      JSON.stringify([
        {
          id: 'draft_1',
          sourceListingId: 'mkt_detail',
          name: 'Code Review Assistant (imported)',
          description: FULL_DESCRIPTION,
          tags: ['code-review'],
          config: {},
          pendingCredentialFields: ['apiKey'],
          readyToRun: false,
          importedAt: '2026-03-16T00:00:00.000Z',
        },
      ])
    )
    renderAt()

    expect(screen.getByRole('button', { name: 'Imported' })).toBeDisabled()
    expect(screen.getByRole('link', { name: 'View draft' })).toHaveAttribute(
      'href',
      '/marketplace/drafts'
    )
  })

  it('reports storage failure when importing without falsely marking imported', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const user = userEvent.setup()
    renderAt()

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })

    await user.click(screen.getByRole('button', { name: 'Import' }))

    expect(screen.getByRole('status')).toHaveTextContent(
      /Import could not be saved because browser storage is unavailable or full/i
    )
    expect(screen.getByRole('button', { name: 'Import' })).toBeEnabled()
    expect(screen.getByText('4 imports')).toBeInTheDocument()
    expect(readStoredList(DRAFTS_KEY)).toEqual([])
  })

  it('supports reporting a listing through ReportListingModal', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const user = userEvent.setup()
    renderAt()

    await user.click(screen.getByRole('button', { name: /Report/i }))
    const dialog = screen.getByRole('dialog', { name: 'Report listing' })
    await user.click(within(dialog).getByLabelText(/Broken or fails on import/i))
    await user.click(within(dialog).getByRole('button', { name: 'Submit report' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/Report submitted/i)
    expect(screen.getByText('2 reports')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Reported/i })).toBeInTheDocument()
    expect(readStoredMap(REPORTS_KEY).mkt_detail).toMatchObject({ reason: 'broken' })
  })

  it('navigates back to the marketplace via the back link when opened directly', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const user = userEvent.setup()
    renderAt()

    await user.click(screen.getByRole('link', { name: /back to marketplace/i }))
    expect(screen.getByText('Marketplace index')).toBeInTheDocument()
  })

  it('passes axe accessibility checks in collapsed, expanded, and not-found states', async () => {
    localStorage.setItem(LISTINGS_KEY, JSON.stringify([seedListing()]))
    const user = userEvent.setup()
    const { container, unmount } = renderAt()

    await screen.findByRole('heading', { name: 'Usage Guide' }, { timeout: 5000 })
    await expectNoA11yViolations(container)

    await user.click(screen.getByRole('button', { name: /system prompt/i }))
    await expectNoA11yViolations(container)
    unmount()

    const notFound = renderAt('/marketplace/listings/missing')
    await expectNoA11yViolations(notFound.container)
  })
})
