import { useId, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, ChevronDown, Search, X } from 'lucide-react'
import HighlightedText from '../HighlightedText'
import { resolveAgentIcon } from '../../lib/agentIcons'
import {
  buildSearchIndex,
  catalogueUrl,
  countBy,
  matchesFilters,
  pickPreviewAgents,
  providerLabel,
  providerOf,
} from '../../lib/agentSearch'

const PREVIEW_SIZE = 6

function FilterSelect({ label, value, onChange, allLabel, options }) {
  return (
    <div className="relative min-w-0 flex-1 md:w-48 md:flex-none">
      <select
        aria-label={label}
        value={value || ''}
        onChange={(event) => onChange(event.target.value || null)}
        className="h-12 w-full cursor-pointer appearance-none truncate bg-black pl-3.5 pr-9 text-base font-medium text-white hover:bg-surface-input focus-visible:outline-white md:text-sm"
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label} ({option.count})
          </option>
        ))}
      </select>
      <ChevronDown
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white"
      />
    </div>
  )
}

function FinderRow({ agent, query }) {
  const Icon = resolveAgentIcon(agent.icon)
  return (
    <li className="index-row group">
      <Link
        to={`/agent/${agent.id}`}
        className="flex min-h-14 items-center gap-4 py-2.5 pl-4 pr-3 focus-visible:-outline-offset-2 sm:pl-5 sm:pr-5"
      >
        <Icon
          size={18}
          aria-hidden="true"
          className="hidden shrink-0 text-zinc-500 sm:block dark:text-text-muted"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-x-6 gap-y-0.5 xl:flex-row xl:items-baseline">
          <span className="truncate text-[15px] font-semibold text-zinc-900 xl:w-72 xl:shrink-0 dark:text-text-primary">
            <HighlightedText text={agent.name} query={query} />
          </span>
          <span className="min-w-0 truncate text-[13px] text-zinc-600 xl:flex-1 dark:text-text-secondary">
            <HighlightedText text={agent.description} query={query} />
          </span>
          <span className="text-xs font-medium text-zinc-500 md:hidden dark:text-text-muted">
            {agent.category}
          </span>
        </span>
        <span className="hidden w-36 shrink-0 text-[13px] text-zinc-500 md:block dark:text-text-muted">
          <HighlightedText text={agent.category} query={query} />
        </span>
        <ArrowRight
          size={16}
          aria-hidden="true"
          className="shrink-0 text-zinc-400 group-hover:text-accent dark:text-text-muted dark:group-hover:text-accent-ink"
        />
      </Link>
    </li>
  )
}

/**
 * A working slice of the catalogue on the landing page. Filters stay local
 * while typing, because a URL write per keystroke would scroll the page back
 * to the top, and are handed to /agents as the query params it already reads.
 */
export default function AgentFinder({ agents, loading, error, onRetry, catalogSize }) {
  const navigate = useNavigate()
  const headingId = useId()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState(null)
  const [provider, setProvider] = useState(null)

  const index = useMemo(() => buildSearchIndex(agents), [agents])
  const categoryOptions = useMemo(
    () =>
      Object.entries(countBy(agents, (agent) => agent.category))
        .map(([value, count]) => ({ value, label: value, count }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [agents]
  )
  const providerOptions = useMemo(
    () =>
      Object.entries(countBy(agents, providerOf))
        .map(([value, count]) => ({ value, label: providerLabel(value), count }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [agents]
  )

  const preview = useMemo(() => pickPreviewAgents(agents, PREVIEW_SIZE), [agents])

  const filters = { query, category, provider }
  const isFiltering = Boolean(query.trim() || category || provider)
  const matches = isFiltering
    ? agents.filter((agent) => matchesFilters(agent, filters, index))
    : agents
  const visible = isFiltering ? matches.slice(0, PREVIEW_SIZE) : preview
  const total = agents.length || catalogSize || 0

  const clear = () => {
    setQuery('')
    setCategory(null)
    setProvider(null)
  }

  const status = loading
    ? 'Loading agents…'
    : error
      ? 'The agent catalogue could not be loaded.'
      : isFiltering
        ? `${matches.length} ${matches.length === 1 ? 'agent matches' : 'agents match'}`
        : 'Today’s picks from the largest categories'

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="sr-only">
        Find an agent
      </h2>

      <form
        role="search"
        aria-label="Find an agent"
        onSubmit={(event) => {
          event.preventDefault()
          navigate(catalogueUrl(filters))
        }}
        className="hero-slab flex flex-col gap-2 bg-accent p-2 md:flex-row sm:p-3"
      >
        <div className="relative min-w-0 flex-1">
          <Search
            size={18}
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-600"
          />
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="What do you need done?"
            aria-label="Search agents by name, task or category"
            className="h-12 w-full bg-white pl-11 pr-12 text-base font-medium text-black focus-visible:outline-white"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-0 top-0 inline-flex h-12 w-12 items-center justify-center text-zinc-600 hover:text-black focus-visible:-outline-offset-4 focus-visible:outline-black"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex gap-2 max-[359px]:flex-col">
          <FilterSelect
            label="Filter by category"
            allLabel="All categories"
            value={category}
            onChange={setCategory}
            options={categoryOptions}
          />
          <FilterSelect
            label="Filter by provider"
            allLabel="All providers"
            value={provider}
            onChange={setProvider}
            options={providerOptions}
          />
        </div>
      </form>

      <div className="border-x border-b border-zinc-200 dark:border-border">
        <div className="flex min-h-11 items-center justify-between gap-4 border-b border-zinc-200 px-4 py-1 text-[13px] text-zinc-600 sm:px-5 dark:border-border dark:text-text-secondary">
          <p role="status" aria-live="polite">
            {status}
          </p>
          {isFiltering && (
            <button
              type="button"
              onClick={clear}
              className="-mr-2 inline-flex min-h-11 shrink-0 items-center px-2 font-semibold text-zinc-900 underline underline-offset-4 hover:text-accent dark:text-text-primary dark:hover:text-accent-ink"
            >
              Clear filters
            </button>
          )}
        </div>

        {loading ? (
          <div aria-hidden="true">
            {Array.from({ length: PREVIEW_SIZE }).map((_, row) => (
              <div
                key={row}
                className="flex min-h-[83px] items-center gap-6 border-b border-zinc-200 px-5 md:min-h-[65px] xl:min-h-[57px] dark:border-border"
              >
                <div className="h-3.5 w-48 bg-zinc-200 dark:bg-surface-input" />
                <div className="hidden h-3 flex-1 bg-zinc-100 sm:block dark:bg-surface-card" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="px-5 py-10" role="alert">
            <p className="text-[15px] text-zinc-900 dark:text-text-primary">
              The agents did not load. Check your connection and try again.
            </p>
            <button type="button" onClick={onRetry} className="btn-secondary mt-4">
              Retry loading agents
            </button>
          </div>
        ) : visible.length > 0 ? (
          <ul aria-label="Agents">
            {visible.map((agent) => (
              <FinderRow key={agent.id} agent={agent} query={query.trim()} />
            ))}
          </ul>
        ) : (
          <div className="border-b border-zinc-200 px-5 py-10 dark:border-border">
            <p className="text-[15px] font-semibold text-zinc-900 [overflow-wrap:anywhere] dark:text-text-primary">
              {query.trim() ? `Nothing matches “${query.trim()}”` : 'Nothing matches those filters'}
            </p>
            <p className="mt-1 text-[13px] text-zinc-600 dark:text-text-secondary">
              Try one word for the task, such as “invoice” or “tests”, or clear the filters.
            </p>
          </div>
        )}

        <Link
          to={matches.length > 0 ? catalogueUrl(filters) : '/agents'}
          className="group flex min-h-14 items-center justify-between gap-4 px-4 text-[15px] font-semibold text-zinc-900 hover:bg-accent hover:text-white focus-visible:-outline-offset-2 sm:px-5 dark:text-text-primary dark:hover:bg-accent"
        >
          {isFiltering && matches.length > 0
            ? `See ${matches.length === 1 ? 'this match' : `all ${matches.length} matches`} in the catalogue`
            : `See all ${total} agents`}
          <ArrowRight size={18} aria-hidden="true" className="shrink-0" />
        </Link>
      </div>
    </section>
  )
}
