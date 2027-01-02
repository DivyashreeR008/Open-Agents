import { buildAgentNameContext } from '../lib/agentNameContext'
import { useEffect, useState, useMemo, useRef } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  ChevronDown,
  Search,
  X,
  Star,
  History,
  Swords,
  GitBranch,
  Lightbulb,
  LayoutGrid,
  Rows3,
  ExternalLink,
  SlidersHorizontal,
} from 'lucide-react'
import AgentCardSkeleton from '../components/AgentCardSkeleton'
import AgentCard from '../components/AgentCard'
import { useFavorites } from '../lib/useFavorites'
import { useHistory } from '../lib/useHistory'
import RecentRuns from '../components/RecentRuns'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import { useAgents } from '../lib/useAgents'
import { CATEGORIES } from '../agents/categories'
import { useProgressiveList } from '../lib/useProgressiveList'
import RecommendationWizardEntry from '../components/recommendation/RecommendationWizardEntry'
import { DEFAULT_COLLECTION_ID, useCollections } from '../lib/useCollections'
import RecommendationWizardModal from '../components/recommendation/RecommendationWizardModal'
import { getGlobalKeys } from '../lib/globalKeys'
import { canRunWithSavedKeys, useSavedProviders } from '../lib/useApiKey'
import {
  RECENT_AGENTS_PREVIEW_LIMIT,
  RECENT_AGENTS_RETENTION_NOTE,
  clearRecentAgents,
  readRecentAgentIds,
  removeRecentAgent,
} from '../lib/recentAgents'
import Logo from '../components/Logo'
import GitHubIcon from '../components/GitHubIcon'
import { buildSearchIndex, normalizeSearchQuery, scoreAgentSearch } from '../lib/agentSearch'
import SearchHistory from '../components/SearchHistory'
import { useSearchHistory } from '../lib/useSearchHistory'

const providerLabels = {
  any: 'Any Provider',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
}

const CATALOG_PAGE_SIZE = 60

function formatFilterList(items) {
  if (items.length < 2) return items[0] ?? ''
  if (items.length === 2) return `${items[0]} and ${items[1]}`
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
}

function readBannerDismissed() {
  try {
    return localStorage.getItem('OpenAgents_banner_dismissed') === 'true'
  } catch {
    return false
  }
}

/** A filter is a word, not a pill: active options invert to a solid block. */
function RailOption({ selected, onClick, children, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`shrink-0 px-2 py-1 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors ${className} ${
        selected
          ? 'bg-black text-white dark:bg-white dark:text-black'
          : 'text-zinc-500 hover:text-black dark:text-text-muted dark:hover:text-white'
      }`}
    >
      {children}
    </button>
  )
}

export default function HomePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const {
    agents,
    loading: agentsLoading,
    error: agentsError,
    reloadAgents,
    catalogSize,
  } = useAgents()
  const [isRecommendationWizardOpen, setIsRecommendationWizardOpen] = useState(false)
  const recommendationWizardHeroTriggerRef = useRef(null)
  const recommendationWizardReturnFocusRef = useRef(null)
  const [viewMode, setViewMode] = useState('index')
  const [selectionAnnouncement, setSelectionAnnouncement] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const searchHistory = useSearchHistory()
  const { collections, getAgentCollectionId } = useCollections()
  const nameContexts = useMemo(() => buildAgentNameContext(agents), [agents])

  // Filters live in the URL so a search or category can be linked to directly.
  const searchQuery = searchParams.get('q') || ''
  const selectedCategory = searchParams.get('category') || null
  const selectedProvider = searchParams.get('provider') || null
  const savedKeysOnly = searchParams.get('ready') === '1'
  const activeCollectionId = searchParams.get('collection') || DEFAULT_COLLECTION_ID
  const isFavoritesScope =
    activeCollectionId === DEFAULT_COLLECTION_ID && searchParams.get('scope') === 'favorites'
  const isCollectionScope = activeCollectionId !== DEFAULT_COLLECTION_ID
  const isScopedView = isFavoritesScope || isCollectionScope
  const customCollections = useMemo(
    () => collections.filter((collection) => collection.id !== DEFAULT_COLLECTION_ID),
    [collections]
  )
  const selectedCollection = collections.find((collection) => collection.id === activeCollectionId)
  const activeScopeLabel = isFavoritesScope
    ? 'Favorites'
    : selectedCollection?.name || (isCollectionScope ? 'Collection' : null)
  const savedProviders = useSavedProviders()
  const rememberSearch = () =>
    searchHistory.remember({
      surface: 'catalogue',
      query: searchQuery,
      scope: searchParams.toString(),
      view: viewMode,
    })

  const updateFilter = (key, value) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true }
    )
  }

  const setCatalogueScope = (kind, collectionId = null) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.delete('scope')
        next.delete('collection')
        if (kind === 'favorites') {
          next.set('scope', 'favorites')
        } else if (kind === 'collection' && collectionId) {
          next.set('collection', collectionId)
        }
        return next
      },
      { replace: true }
    )
    if (kind === 'favorites') {
      setSelectionAnnouncement('Search scoped to Favorites.')
    } else if (kind === 'collection' && collectionId) {
      const target = collections.find((collection) => collection.id === collectionId)
      setSelectionAnnouncement(`Search scoped to ${target?.name || 'collection'}.`)
    } else {
      setSelectionAnnouncement('Search scope cleared, showing all agents.')
    }
  }

  const setSearchQuery = (value) => updateFilter('q', value)
  const setSelectedCategory = (value) => {
    updateFilter('category', value)
    setSelectionAnnouncement(
      value ? `Filtered by category ${value}.` : 'Category filter cleared, showing all.'
    )
  }
  const setSelectedProvider = (value) => {
    updateFilter('provider', value)
    setSelectionAnnouncement(
      value
        ? `Filtered by provider ${providerLabels[value] || value}.`
        : 'Provider filter cleared, showing all.'
    )
  }

  // ── First-time banner: show only if no global keys saved and not dismissed
  const [showBanner, setShowBanner] = useState(() => {
    if (readBannerDismissed()) return false
    const keys = getGlobalKeys()
    return !keys.openai && !keys.anthropic && !keys.gemini && !keys.openrouter
  })

  const dismissBanner = () => {
    try {
      localStorage.setItem('OpenAgents_banner_dismissed', 'true')
    } catch {
      // The banner can still be dismissed for this visit when storage is unavailable.
    }
    setShowBanner(false)
  }
  const usesCanonicalTaxonomy = useMemo(
    () => agents.length === 0 || agents.some((agent) => CATEGORIES.includes(agent.category)),
    [agents]
  )

  const allCategories = useMemo(() => {
    const base = usesCanonicalTaxonomy ? CATEGORIES : []
    return [...new Set([...base, ...agents.map((a) => a.category).filter(Boolean)])].sort()
  }, [agents, usesCanonicalTaxonomy])

  const globalCategoryCounts = useMemo(() => {
    const counts = {}
    agents.forEach((agent) => {
      counts[agent.category] = (counts[agent.category] || 0) + 1
    })
    return counts
  }, [agents])

  const allProviders = useMemo(() => {
    return [...new Set(agents.map((agent) => agent.provider || 'any'))].sort((a, b) => {
      return (providerLabels[a] || a).localeCompare(providerLabels[b] || b)
    })
  }, [agents])

  const providerCounts = useMemo(() => {
    const counts = {}
    agents.forEach((agent) => {
      const provider = agent.provider || 'any'
      counts[provider] = (counts[provider] || 0) + 1
    })
    return counts
  }, [agents])

  const providerOptions = useMemo(() => {
    return [
      { value: null, label: 'All Providers', count: agents.length },
      ...allProviders.map((provider) => ({
        value: provider,
        label: providerLabels[provider] || provider,
        count: providerCounts[provider] || 0,
      })),
    ]
  }, [allProviders, providerCounts, agents.length])

  const suggestedCategories = useMemo(() => {
    return allCategories
      .filter((cat) => cat !== selectedCategory && (globalCategoryCounts[cat] || 0) > 0)
      .map((cat) => ({
        value: cat,
        label: cat,
        count: globalCategoryCounts[cat] || 0,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .slice(0, 3)
  }, [allCategories, globalCategoryCounts, selectedCategory])

  useDocumentTitle()

  // The global navbar search can arrive before this lazy-loaded page exists.
  // Focus now that the input is mounted so the user can type immediately.
  useEffect(() => {
    if (!location.state?.focusSearch) return
    document.getElementById('agent-search')?.focus()
  }, [location.state])

  useKeyboardShortcuts({
    '/': (e) => {
      e.preventDefault()
      document.getElementById('agent-search')?.focus()
    },
  })

  const [recentIds, setRecentIds] = useState(readRecentAgentIds)
  const [showAllRecent, setShowAllRecent] = useState(false)

  const { favorites } = useFavorites()
  const { history, deleteRun, clearHistory } = useHistory()
  const favoriteIdSet = useMemo(() => new Set(favorites), [favorites])

  const recentAgents = useMemo(
    () => recentIds.map((id) => agents.find((a) => a.id === id)).filter(Boolean),
    [agents, recentIds]
  )
  const visibleRecentAgents = showAllRecent
    ? recentAgents
    : recentAgents.slice(0, RECENT_AGENTS_PREVIEW_LIMIT)

  const handleRemoveRecent = (id) => setRecentIds(removeRecentAgent(id))
  const handleClearRecent = () => setRecentIds(clearRecentAgents())

  // Resolve favorite agents (preserving the user's star order)
  const favoriteAgents = useMemo(() => {
    return favorites.map((id) => agents.find((a) => a.id === id)).filter(Boolean)
  }, [favorites, agents])

  // Pre-index searchable agent text once per catalogue load so filtering 870+ agents stays fast.
  const searchableByAgent = useMemo(() => buildSearchIndex(agents), [agents])

  // Agents matching active search, provider, and collection (before category filter),
  // ranked by the most specific field they hit while keeping catalogue order for ties.
  const agentsMatchingNonCategoryFilters = useMemo(() => {
    const q = normalizeSearchQuery(searchQuery)
    // Judge membership by the collection's own list so a duplicated or
    // imported collection that shares agents with another still shows them.
    const activeCollection = collections.find((c) => c.id === activeCollectionId)
    const matches = []

    agents.forEach((agent, order) => {
      const provider = agent.provider || 'any'
      const matchesProvider = !selectedProvider || provider === selectedProvider
      if (!matchesProvider) return
      if (savedKeysOnly && !canRunWithSavedKeys(agent, savedProviders)) return
      if (isFavoritesScope && !favoriteIdSet.has(agent.id)) return

      const matchesCollection =
        activeCollectionId === DEFAULT_COLLECTION_ID
          ? true
          : activeCollection
            ? activeCollection.agentIds.includes(agent.id)
            : getAgentCollectionId(agent.id) === activeCollectionId

      if (!matchesCollection) return

      if (!q) {
        matches.push(agent)
        return
      }

      const { score } = scoreAgentSearch(searchableByAgent.get(agent), q)
      if (score > 0) matches.push({ agent, order, score })
    })

    if (!q) return matches

    return matches.sort((a, b) => b.score - a.score || a.order - b.order).map(({ agent }) => agent)
  }, [
    activeCollectionId,
    agents,
    collections,
    favoriteIdSet,
    getAgentCollectionId,
    isFavoritesScope,
    searchableByAgent,
    searchQuery,
    selectedProvider,
    savedKeysOnly,
    savedProviders,
  ])

  const categoryCounts = useMemo(() => {
    const counts = {}
    agentsMatchingNonCategoryFilters.forEach((agent) => {
      counts[agent.category] = (counts[agent.category] || 0) + 1
    })
    return counts
  }, [agentsMatchingNonCategoryFilters])

  const dropdownOptions = useMemo(() => {
    return [
      { value: null, label: 'All Categories', count: agentsMatchingNonCategoryFilters.length },
      ...allCategories.map((cat) => ({
        value: cat,
        label: cat,
        count: categoryCounts[cat] || 0,
      })),
    ]
  }, [allCategories, categoryCounts, agentsMatchingNonCategoryFilters.length])

  // Filter agents based on search + category
  const filteredAgents = useMemo(() => {
    if (!selectedCategory) return agentsMatchingNonCategoryFilters
    return agentsMatchingNonCategoryFilters.filter((agent) => agent.category === selectedCategory)
  }, [agentsMatchingNonCategoryFilters, selectedCategory])

  const {
    visibleItems: visibleAgents,
    visibleCount,
    total: filteredCount,
    hasMore,
    remaining,
    showMore,
  } = useProgressiveList(filteredAgents, {
    pageSize: CATALOG_PAGE_SIZE,
    resetKey: [
      searchQuery,
      selectedCategory,
      selectedProvider,
      activeCollectionId,
      isFavoritesScope ? 'favorites' : '',
      savedKeysOnly,
      savedKeysOnly ? savedProviders.join() : '',
    ].join('|'),
  })

  const handleOpenRecommendationWizard = (event) => {
    event?.preventDefault()
    if (event?.currentTarget) recommendationWizardReturnFocusRef.current = event.currentTarget
    setIsRecommendationWizardOpen(true)
  }

  const handleRerun = (run) => {
    navigate(`/agent/${run.agentId}`, { state: { prefill: run.inputs } })
  }

  const handleCopy = async (text) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // Clipboard API unavailable — fall back to hidden textarea
      try {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      } catch {
        // Both paths failed — silently ignore
      }
    }
  }

  const showingFiltered =
    searchQuery.trim() || selectedCategory || selectedProvider || savedKeysOnly || isScopedView

  const resultsStatus = agentsLoading
    ? 'Loading agents.'
    : agentsError
      ? 'Agent catalogue could not be loaded.'
      : filteredCount === 0
        ? isScopedView
          ? `No agents in ${activeScopeLabel} match the current search and filters.`
          : 'No agents match the current search and filters.'
        : visibleCount < filteredCount
          ? `Showing ${visibleCount} of ${filteredCount} agents${isScopedView ? ` in ${activeScopeLabel}` : ''}.`
          : showingFiltered
            ? `${filteredCount} ${filteredCount === 1 ? 'agent matches' : 'agents match'} the current filters${isScopedView ? ` in ${activeScopeLabel}` : ''}.`
            : `${filteredCount} ${filteredCount === 1 ? 'agent is' : 'agents are'} in the catalogue.`

  const ledger = [
    { label: 'Agents', value: agents.length || catalogSize || 0 },
    { label: 'Categories', value: allCategories.length },
    { label: 'Providers', value: allProviders.length },
    { label: 'Starred', value: favoriteAgents.length },
  ]

  const clearFilters = () => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.delete('q')
        next.delete('category')
        next.delete('provider')
        next.delete('collection')
        next.delete('scope')
        next.delete('ready')
        return next
      },
      { replace: true }
    )
    setSelectionAnnouncement('All filters cleared.')
  }

  const trimmedSearchQuery = searchQuery.trim()
  const narrowingFilters = []

  if (selectedCategory) narrowingFilters.push(`category ${selectedCategory}`)
  if (selectedProvider) {
    narrowingFilters.push(`provider ${providerLabels[selectedProvider] || selectedProvider}`)
  }
  if (savedKeysOnly) narrowingFilters.push('saved keys only')

  const hasLimitingScope = narrowingFilters.length > 0 || isScopedView

  const applySuggestedCategory = (category) => {
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.delete('q')
        next.delete('provider')
        next.delete('collection')
        next.delete('scope')
        next.set('category', category)
        return next
      },
      { replace: true }
    )
  }

  return (
    <div className="animate-fade-in">
      <RecommendationWizardModal
        agents={agents}
        isOpen={isRecommendationWizardOpen}
        onClose={() => setIsRecommendationWizardOpen(false)}
        triggerRef={recommendationWizardReturnFocusRef}
      />

      {/* ── Masthead ─────────────────────────────────────────────────── */}
      <header className="mb-6">
        <div className="rule-head mb-3">Open Agents — Catalogue</div>

        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <h1 className="font-display text-[clamp(2.25rem,5vw,3.25rem)] font-semibold leading-[0.95] tracking-[-0.04em] text-zinc-900 dark:text-text-primary [overflow-wrap:anywhere]">
              {isFavoritesScope
                ? 'Favorite agents'
                : isCollectionScope
                  ? selectedCollection?.name || 'Collection'
                  : 'Agents'}
            </h1>
            <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400 dark:text-text-muted">
              community-built · bring your own API key
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <RecommendationWizardEntry
              ref={recommendationWizardHeroTriggerRef}
              onOpen={handleOpenRecommendationWizard}
              disabled={agentsLoading}
              loading={agentsLoading}
            />
            <button onClick={() => navigate('/battle')} className="btn-secondary">
              <Swords size={14} aria-hidden="true" />
              Battle
            </button>
          </div>
        </div>

        <dl className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-2 border-y border-zinc-200 py-3 dark:border-border">
          {ledger.map((item) => (
            <div key={item.label} className="flex items-baseline gap-2">
              <dt className="eyebrow">{item.label}</dt>
              <dd className="font-mono text-[15px] font-medium tabular-nums text-zinc-900 dark:text-text-primary">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>

        {/* First-time notice — a margin note, not a card */}
        {showBanner && (
          <div className="mt-4 flex items-start justify-between gap-3 border-l-2 border-black pl-3 dark:border-white">
            <p className="text-[13px] leading-relaxed text-zinc-600 dark:text-text-secondary">
              <strong className="text-zinc-900 dark:text-text-primary">First time here?</strong>{' '}
              Save your API keys once in Settings and use all agents instantly. No re-entering ever.
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                to="/settings"
                className="font-mono text-[11px] uppercase tracking-[0.1em] text-zinc-900 underline underline-offset-4 hover:no-underline dark:text-white"
              >
                Settings →
              </Link>
              <button
                onClick={dismissBanner}
                className="text-zinc-400 transition-colors hover:text-black dark:text-text-muted dark:hover:text-white"
                aria-label="Dismiss banner"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Pinned + recent — one hairline strip of shortcuts */}
        {!showingFiltered && (favoriteAgents.length > 0 || recentAgents.length > 0) && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {favoriteAgents.length > 0 && (
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="eyebrow flex items-center gap-1">
                  <Star size={10} className="fill-current" aria-hidden="true" />
                  Pinned
                </span>
                {favoriteAgents.map((agent) => (
                  <Link
                    key={agent.id}
                    to={`/agent/${agent.id}`}
                    className="max-w-[180px] truncate text-[12.5px] text-zinc-600 underline decoration-zinc-300 underline-offset-4 transition-colors hover:text-black hover:decoration-current dark:text-text-secondary dark:hover:text-white"
                  >
                    {agent.name}
                  </Link>
                ))}
              </div>
            )}

            {recentAgents.length > 0 && (
              <div
                role="group"
                aria-label="Recent agents"
                className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
              >
                <span className="eyebrow flex items-center gap-1">
                  <History size={10} aria-hidden="true" />
                  Recent
                </span>
                {visibleRecentAgents.map((agent) => (
                  <span key={agent.id} className="inline-flex min-w-0 items-center gap-0.5">
                    <Link
                      to={`/agent/${agent.id}`}
                      className="max-w-[180px] truncate text-[12.5px] text-zinc-600 underline decoration-zinc-300 underline-offset-4 transition-colors hover:text-black hover:decoration-current dark:text-text-secondary dark:hover:text-white"
                    >
                      {agent.name}
                    </Link>
                    {showAllRecent && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRecent(agent.id)}
                        aria-label={`Remove ${agent.name} from recent agents`}
                        title="Remove from recent agents"
                        className="p-0.5 text-zinc-400 transition-colors hover:text-black dark:hover:text-white"
                      >
                        <X size={10} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                ))}
                {recentAgents.length > RECENT_AGENTS_PREVIEW_LIMIT && (
                  <button
                    type="button"
                    onClick={() => setShowAllRecent((prev) => !prev)}
                    aria-expanded={showAllRecent}
                    className="text-[11px] font-medium text-zinc-500 underline decoration-zinc-300 underline-offset-4 transition-colors hover:text-black dark:text-text-muted dark:hover:text-white"
                  >
                    {showAllRecent ? 'Show fewer' : `See all ${recentAgents.length}`}
                  </button>
                )}
                {showAllRecent && (
                  <button
                    type="button"
                    onClick={handleClearRecent}
                    className="text-[11px] font-medium text-zinc-500 underline decoration-zinc-300 underline-offset-4 transition-colors hover:text-black dark:text-text-muted dark:hover:text-white"
                  >
                    Clear recent agents
                  </button>
                )}
                {showAllRecent && (
                  <span className="text-[10px] text-zinc-400 dark:text-text-muted">
                    {RECENT_AGENTS_RETENTION_NOTE}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      <SearchHistory
        history={searchHistory}
        surface="catalogue"
        onRecall={(entry) => {
          setViewMode(entry.view)
          setSearchParams(new URLSearchParams(entry.scope))
          document.getElementById('agent-search')?.focus()
        }}
      />

      {/* ── Filter bar ───────────────────────────────────────────────── */}
      <div className="sticky top-12 z-30 -mx-1 mb-5 border-b border-zinc-200 bg-white/90 px-1 py-2.5 backdrop-blur-xl dark:border-border dark:bg-surface/90">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                size={14}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 dark:text-text-muted"
                aria-hidden="true"
              />
              <input
                id="agent-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    !event.nativeEvent.isComposing &&
                    searchQuery.trim()
                  ) {
                    event.preventDefault()
                    rememberSearch()
                  }
                }}
                placeholder={
                  isScopedView
                    ? `Search agents in ${activeScopeLabel}…`
                    : 'Search agents by name, description, or category…'
                }
                aria-label={isScopedView ? `Search agents in ${activeScopeLabel}` : 'Search agents'}
                className="field h-9 pl-8 pr-16"
              />
              {searchQuery ? (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute inset-y-0 right-2 flex items-center px-1 text-zinc-400 transition-colors hover:text-black dark:text-text-muted dark:hover:text-white"
                  aria-label="Clear search input"
                >
                  <X size={14} />
                </button>
              ) : (
                <span
                  className="kbd absolute right-2.5 top-1/2 hidden -translate-y-1/2 sm:inline-flex"
                  aria-hidden="true"
                >
                  /
                </span>
              )}
            </div>

            <div
              className="flex shrink-0 items-center border border-zinc-200 dark:border-border"
              role="group"
              aria-label="View mode"
            >
              {[
                { id: 'index', Icon: Rows3, label: 'Index view' },
                { id: 'grid', Icon: LayoutGrid, label: 'Grid view' },
              ].map(({ id, Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setViewMode(id)
                    setSelectionAnnouncement(`Switched to ${id} view.`)
                  }}
                  aria-pressed={viewMode === id}
                  aria-label={label}
                  title={label}
                  className={`inline-flex h-8 w-8 items-center justify-center transition-colors ${
                    viewMode === id
                      ? 'bg-black text-white dark:bg-white dark:text-black'
                      : 'text-zinc-400 hover:text-black dark:text-text-muted dark:hover:text-white'
                  }`}
                >
                  <Icon size={14} />
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="min-h-11 self-start px-2 text-xs underline"
            disabled={!searchQuery.trim()}
            onClick={rememberSearch}
          >
            Remember search
          </button>

          <div
            role="group"
            aria-label="Filter by category"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar"
          >
            <span className="eyebrow mr-1 shrink-0">Category</span>
            {dropdownOptions.map((option) => (
              <RailOption
                key={option.value || 'all-categories'}
                selected={option.value === selectedCategory}
                onClick={() => setSelectedCategory(option.value)}
              >
                {option.value === null ? 'All' : option.label}
                <span className="ml-1.5 tabular-nums opacity-55">{option.count}</span>
              </RailOption>
            ))}
          </div>

          <div
            role="group"
            aria-label="Filter by provider"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar"
          >
            <span className="eyebrow mr-1 shrink-0">Provider</span>
            {providerOptions.map((option) => (
              <RailOption
                key={option.value || 'all-providers'}
                selected={option.value === selectedProvider}
                onClick={() => setSelectedProvider(option.value)}
              >
                {option.value === null ? 'All' : option.label}
                <span className="ml-1.5 tabular-nums opacity-55">{option.count}</span>
              </RailOption>
            ))}

            <RailOption
              selected={savedKeysOnly}
              className="min-h-11"
              onClick={() => updateFilter('ready', savedKeysOnly ? null : '1')}
            >
              With saved keys
            </RailOption>

            {(selectedCategory ||
              selectedProvider ||
              searchQuery ||
              savedKeysOnly ||
              isScopedView) && (
              <button
                type="button"
                onClick={clearFilters}
                className="ml-2 shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-zinc-500 transition-colors hover:text-black dark:text-text-muted dark:hover:text-white"
              >
                Reset
              </button>
            )}
          </div>
          <div
            role="group"
            aria-label="Filter by scope"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar"
          >
            <span className="eyebrow mr-1 shrink-0">Scope</span>
            <RailOption selected={!isScopedView} onClick={() => setCatalogueScope(null)}>
              All agents
              <span className="ml-1.5 tabular-nums opacity-55">{agents.length}</span>
            </RailOption>
            <RailOption
              selected={isFavoritesScope}
              onClick={() => setCatalogueScope(isFavoritesScope ? null : 'favorites')}
            >
              Favorites
              <span className="ml-1.5 tabular-nums opacity-55">{favoriteAgents.length}</span>
            </RailOption>
            {customCollections.map((collection) => (
              <RailOption
                key={collection.id}
                selected={activeCollectionId === collection.id}
                onClick={() =>
                  setCatalogueScope(
                    activeCollectionId === collection.id ? null : 'collection',
                    collection.id
                  )
                }
              >
                {collection.name}
                <span className="ml-1.5 tabular-nums opacity-55">
                  {collection.agentIds?.length || 0}
                </span>
              </RailOption>
            ))}
          </div>
          <p className="text-xs text-zinc-500 dark:text-text-secondary">
            Saved keys unlock matching agents. Provider validity and quota are checked when you run.
          </p>
        </div>
      </div>

      {/* ── Results ──────────────────────────────────────────────────── */}
      <div className="mb-10 flex flex-col gap-8 lg:flex-row">
        <section
          className="min-w-0 flex-1"
          aria-labelledby="agent-results-heading"
          aria-busy={agentsLoading}
        >
          <div className="mb-2 flex items-baseline justify-between gap-3 border-b border-zinc-900 pb-1.5 dark:border-white">
            <div className="flex min-w-0 flex-wrap items-baseline gap-2.5">
              <h2
                id="agent-results-heading"
                className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500 dark:text-text-secondary"
              >
                {showingFiltered ? 'Matching entries' : 'All entries'}
              </h2>
              <span className="font-mono text-[10px] tabular-nums text-zinc-400 dark:text-text-muted">
                {filteredCount}
              </span>
              {isScopedView && (
                <span
                  data-testid="active-scope-indicator"
                  className="inline-flex items-center border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-900 dark:border-border dark:bg-surface-hover dark:text-text-primary"
                >
                  Scope: {activeScopeLabel}
                </span>
              )}
            </div>

            {isScopedView && (
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="shrink-0 font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500 transition-colors hover:text-black dark:text-text-muted dark:hover:text-white"
              >
                Show all
              </button>
            )}
          </div>

          <p
            role="status"
            aria-label="Agent catalogue status"
            aria-live="polite"
            aria-atomic="true"
            className="sr-only"
          >
            {resultsStatus}
          </p>
          <p aria-live="polite" aria-atomic="true" className="sr-only">
            {selectionAnnouncement}
          </p>

          {agentsLoading ? (
            <div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3'
                  : 'flex flex-col'
              }
            >
              {Array.from({ length: 9 }).map((_, idx) => (
                <AgentCardSkeleton key={idx} variant={viewMode === 'grid' ? 'grid' : 'index'} />
              ))}
            </div>
          ) : agentsError ? (
            <div className="flex flex-col items-start py-14" role="alert">
              <span className="eyebrow mb-2">Catalogue unavailable</span>
              <h3 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary">
                The agent catalogue could not be loaded
              </h3>
              <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-zinc-500 dark:text-text-secondary">
                This is a loading problem, not an empty catalogue. Retry once; if it keeps failing,
                check your connection and try again.
              </p>
              <button
                type="button"
                onClick={reloadAgents}
                className="btn-secondary mt-4 h-7 text-[11px]"
              >
                Retry loading agents
              </button>
            </div>
          ) : filteredCount > 0 ? (
            viewMode === 'grid' ? (
              <div
                role="list"
                aria-label="Agent catalogue, grid view"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3"
              >
                {visibleAgents.map((agent) => (
                  <div role="listitem" key={agent.id} className="min-w-0">
                    <AgentCard
                      agent={agent}
                      nameContext={nameContexts.get(agent.id)}
                      variant="grid"
                      searchQuery={searchQuery}
                      savedProviders={savedProviders}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div
                role="list"
                aria-label="Agent catalogue, index view"
                className="border-t border-zinc-200 dark:border-border"
              >
                {visibleAgents.map((agent, i) => (
                  <div role="listitem" key={agent.id}>
                    <AgentCard
                      agent={agent}
                      nameContext={nameContexts.get(agent.id)}
                      variant="row"
                      index={i + 1}
                      searchQuery={searchQuery}
                      savedProviders={savedProviders}
                    />
                  </div>
                ))}
              </div>
            )
          ) : (
            <div className="flex flex-col items-start py-14">
              {savedKeysOnly && savedProviders.length === 0 && (
                <Link to="/settings" className="mb-3 text-sm underline">
                  Add a provider key in Settings
                </Link>
              )}
              <span className="eyebrow mb-2">
                {trimmedSearchQuery
                  ? 'No matches'
                  : isFavoritesScope
                    ? 'No favorites'
                    : isCollectionScope
                      ? 'Empty collection'
                      : 'No entries'}
              </span>
              <h3 className="max-w-full font-display text-[20px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary [overflow-wrap:anywhere]">
                {trimmedSearchQuery
                  ? `No agents match "${trimmedSearchQuery}"`
                  : isFavoritesScope
                    ? 'No favorite agents yet'
                    : isCollectionScope
                      ? 'This collection is empty'
                      : 'No agents match those filters'}
              </h3>

              {trimmedSearchQuery ? (
                <>
                  <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-zinc-500 dark:text-text-secondary [overflow-wrap:anywhere]">
                    Nothing in{' '}
                    {isFavoritesScope
                      ? 'your favorites'
                      : isCollectionScope
                        ? selectedCollection?.name || 'this collection'
                        : 'the catalogue'}{' '}
                    matches &quot;{trimmedSearchQuery}&quot;.
                    {narrowingFilters.length > 0 && (
                      <> The view is also limited by {formatFilterList(narrowingFilters)}.</>
                    )}
                  </p>
                  <p className="mt-2 max-w-md text-[13px] leading-relaxed text-zinc-500 dark:text-text-secondary">
                    {hasLimitingScope
                      ? isFavoritesScope
                        ? 'This can happen when favorites or several filters narrow the view. Clear one before assuming the agent is missing.'
                        : 'This can happen when a collection or several filters narrow the view. Clear one before assuming the agent is missing.'
                      : 'Check the spelling first. If the capability is genuinely missing, use the guided flow or start from a category.'}
                  </p>
                </>
              ) : (
                <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-zinc-500 dark:text-text-secondary">
                  {isFavoritesScope
                    ? 'Star agents in the catalogue to add them to Favorites, or switch back to all agents.'
                    : isCollectionScope
                      ? 'Switch back to all agents or drag an agent into it from the index.'
                      : 'Try a different search term, or clear the category and provider filters.'}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {trimmedSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="btn-secondary h-7 text-[11px]"
                    aria-label="Clear search"
                  >
                    Clear search
                  </button>
                )}
                {(selectedCategory || selectedProvider) && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="btn-secondary h-7 text-[11px]"
                  >
                    Clear filters
                  </button>
                )}
                {isScopedView && (
                  <button
                    type="button"
                    onClick={() => setSearchParams({})}
                    className="btn-ghost h-7 text-[11px]"
                  >
                    Show all agents
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenRecommendationWizard}
                  className="btn-primary h-7 text-[11px]"
                  aria-label="Open recommendation wizard for this search"
                >
                  <SlidersHorizontal size={12} aria-hidden="true" />
                  Find my agent
                </button>
              </div>

              {suggestedCategories.length > 0 && (
                <section
                  className="mt-7 w-full max-w-xl border-t border-zinc-200 pt-4 dark:border-border"
                  aria-labelledby="empty-categories-heading"
                >
                  <h4 id="empty-categories-heading" className="eyebrow">
                    Start from a category
                  </h4>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {suggestedCategories.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => applySuggestedCategory(option.value)}
                        aria-label={`Browse ${option.label} (${option.count} ${
                          option.count === 1 ? 'agent' : 'agents'
                        })`}
                        className="inline-flex items-center gap-1.5 border border-zinc-200 px-2.5 py-1 text-[12px] text-zinc-600 transition-colors hover:border-black hover:text-black dark:border-border dark:text-text-secondary dark:hover:border-white dark:hover:text-white"
                      >
                        {option.label}
                        <span className="font-mono text-[10px] tabular-nums text-zinc-400 dark:text-text-muted">
                          {option.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {!agentsLoading && filteredCount > 0 && (
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-zinc-200 pt-3 dark:border-border">
              <span className="font-mono text-[10px] tabular-nums text-zinc-400 dark:text-text-muted">
                Showing {visibleCount} of {filteredCount}
              </span>
              {hasMore && (
                <button type="button" onClick={showMore} className="btn-secondary h-7 text-[11px]">
                  Load {Math.min(CATALOG_PAGE_SIZE, remaining)} more
                  <ChevronDown size={12} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </section>

        <aside className="w-full flex-shrink-0 lg:w-72">
          <RecentRuns
            history={history}
            onRerun={handleRerun}
            onCopy={handleCopy}
            onDelete={deleteRun}
            onClearAll={clearHistory}
          />
        </aside>
      </div>

      {/* ── Colophon: workflows + agent request, side by side ────────── */}
      {!showingFiltered && (
        <div className="grid gap-x-8 gap-y-8 border-t border-zinc-200 pt-6 md:grid-cols-2 dark:border-border">
          <section>
            <div className="rule-head mb-3">01 — Workflows</div>
            <p className="text-[13px] leading-relaxed text-zinc-500 dark:text-text-secondary">
              Chain agents together and automate a multi-step process end to end.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <button onClick={() => navigate('/workflows')} className="btn-secondary">
                <GitBranch size={13} aria-hidden="true" />
                Explore
              </button>
              <button onClick={() => navigate('/workflows/build')} className="btn-primary">
                Build a workflow
              </button>
            </div>
          </section>

          <section>
            <div className="rule-head mb-3">02 — Request an agent</div>
            <p className="text-[13px] leading-relaxed text-zinc-500 dark:text-text-secondary">
              Missing something? Describe the agent you need and we&apos;ll build it.
            </p>
            <div className="mt-4">
              <AgentRequestPanel />
            </div>
          </section>
        </div>
      )}

      {/* ── Footer ───────────────────────────────────────────────────── */}
      <footer className="mt-12 border-t border-zinc-900 py-10 dark:border-white">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
          <div className="col-span-2 flex flex-col gap-2.5 md:col-span-1">
            <Logo height={18} className="text-zinc-900 dark:text-text-primary" />
            <p className="max-w-xs text-xs leading-relaxed text-zinc-500 dark:text-text-secondary">
              Open-source AI agents that run entirely in your browser. Bring your own API key.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <span className="eyebrow">Resources</span>
            <a
              href="https://github.com/DivyashreeR008/Open-Agents#readme"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit items-center gap-1 text-[13px] text-zinc-500 underline decoration-zinc-300 underline-offset-4 transition-colors hover:text-black hover:decoration-current dark:text-text-secondary dark:hover:text-white"
            >
              Documentation
              <ExternalLink size={11} aria-hidden="true" />
              <span className="sr-only">(opens in new tab)</span>
            </a>
            <a
              href="https://github.com/DivyashreeR008/Open-Agents/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit items-center gap-1 text-[13px] text-zinc-500 underline decoration-zinc-300 underline-offset-4 transition-colors hover:text-black hover:decoration-current dark:text-text-secondary dark:hover:text-white"
            >
              Request an agent
              <ExternalLink size={11} aria-hidden="true" />
              <span className="sr-only">(opens in new tab)</span>
            </a>
          </div>

          <div className="flex flex-col gap-2">
            <span className="eyebrow">Legal</span>
            <Link
              to="/privacy"
              className="w-fit text-[13px] text-zinc-500 underline decoration-zinc-300 underline-offset-4 transition-colors hover:text-black hover:decoration-current dark:text-text-secondary dark:hover:text-white"
            >
              Privacy policy
            </Link>
            <Link
              to="/terms"
              className="w-fit text-[13px] text-zinc-500 underline decoration-zinc-300 underline-offset-4 transition-colors hover:text-black hover:decoration-current dark:text-text-secondary dark:hover:text-white"
            >
              Terms of service
            </Link>
          </div>

          <div className="flex flex-col gap-2">
            <span className="eyebrow">Contribute</span>
            <a
              href="https://github.com/DivyashreeR008/Open-Agents"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary w-fit"
            >
              <GitHubIcon size={14} aria-hidden="true" />
              GitHub
              <ExternalLink size={12} aria-hidden="true" />
              <span className="sr-only">(opens in new tab)</span>
            </a>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-zinc-200 pt-4 sm:flex-row dark:border-border">
          <span className="font-mono text-[11px] text-zinc-400 dark:text-text-muted">
            © {new Date().getFullYear()} OpenAgents
          </span>
          <span className="font-mono text-[11px] text-zinc-400 dark:text-text-muted">
            Open source · MIT licensed
          </span>
        </div>
      </footer>
    </div>
  )
}

// ── Agent Request Panel
function AgentRequestPanel() {
  const [agentName, setAgentName] = useState('')
  const [description, setDescription] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const handleRequest = () => {
    if (!agentName.trim() || !description.trim()) return
    const title = encodeURIComponent(`[Agent Request]: ${agentName}`)
    const body = encodeURIComponent(
      `### What should this agent do?
${description}

### Additional context
-Requested via open-agents.vercel.app`
    )
    const url = `https://github.com/DivyashreeR008/Open-Agents/issues/new?title=${title}&body=${body}&labels=agent-request`
    window.open(url, '_blank')
    setSubmitted(true)
    setTimeout(() => setSubmitted(false), 3000)
  }

  return (
    <div className="flex flex-col gap-3">
      <input
        aria-label="Agent name"
        type="text"
        value={agentName}
        onChange={(e) => setAgentName(e.target.value)}
        placeholder="Agent name — e.g. Resume Bullet Point Generator"
        className="field h-9"
      />
      <textarea
        aria-label="What the agent should do"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Describe what it should do — e.g. Takes a job description and rewrites my resume bullet points to match it"
        rows={3}
        className="w-full resize-none border px-2.5 py-2 text-[13px] transition-colors border-zinc-200 bg-white text-zinc-900 placeholder:text-zinc-400 focus:border-black focus:outline-none dark:border-border dark:bg-surface-input dark:text-text-primary dark:placeholder:text-text-muted dark:focus:border-white"
      />
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[10px] leading-relaxed text-zinc-400 dark:text-text-muted">
          Opens a pre-filled GitHub issue.
        </p>
        <button
          onClick={handleRequest}
          disabled={!agentName.trim() || !description.trim()}
          className="btn-primary"
        >
          {submitted ? (
            'Opening GitHub…'
          ) : (
            <>
              <ArrowRight size={13} aria-hidden="true" />
              Request agent
            </>
          )}
        </button>
      </div>
    </div>
  )
}
