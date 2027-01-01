import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { useProgressiveList } from '../lib/useProgressiveList'

function getMatchRank(agent, q) {
  const name = (agent.name || '').toLowerCase()
  if (name === q) return 1
  if (name.startsWith(q)) return 2
  if (name.includes(q)) return 3
  if ((agent.category || '').toLowerCase().includes(q)) return 4
  if ((agent.description || '').toLowerCase().includes(q)) return 5
  if ((agent.id || '').toLowerCase().includes(q)) return 6
  return 0
}

export function rankAgents(agents, query) {
  const q = String(query || '')
    .trim()
    .toLowerCase()
  if (!q) return agents

  const ranked = []
  for (let i = 0; i < agents.length; i += 1) {
    const agent = agents[i]
    if (!agent) continue
    const rank = getMatchRank(agent, q)
    if (rank > 0) {
      ranked.push({ agent, rank, index: i })
    }
  }
  ranked.sort((a, b) => a.rank - b.rank || a.index - b.index)
  return ranked.map((entry) => entry.agent)
}

export default function SearchableAgentSelect({
  agents = [],
  value = '',
  onChange,
  id = 'publish-agent',
  label = 'Agent to publish',
  placeholder = 'Search agents by name, description, category, or ID...',
  required = false,
  autoFocus = false,
  pageSize = 24,
}) {
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const containerRef = useRef(null)
  const inputRef = useRef(null)
  const listboxRef = useRef(null)
  const generatedId = useId()
  const listboxId = `${id || generatedId}-listbox`

  const selected = useMemo(
    () => agents.find((agent) => agent.id === value) || null,
    [agents, value]
  )

  const matchingAgents = useMemo(() => rankAgents(agents, query), [agents, query])

  const duplicateNames = useMemo(() => {
    const counts = new Map()
    for (const agent of agents) {
      const key = (agent?.name || '').trim().toLowerCase()
      if (key) counts.set(key, (counts.get(key) || 0) + 1)
    }
    const dupes = new Set()
    for (const [key, count] of counts.entries()) {
      if (count > 1) dupes.add(key)
    }
    return dupes
  }, [agents])

  const {
    visibleItems: visibleAgents,
    hasMore,
    remaining,
    showMore,
    total: matchingCount,
  } = useProgressiveList(matchingAgents, {
    pageSize,
    resetKey: query,
  })

  const clampedIndex =
    highlightedIndex >= 0 && highlightedIndex < visibleAgents.length ? highlightedIndex : -1
  const activeOptionId = isOpen && clampedIndex >= 0 ? `${id}-option-${clampedIndex}` : undefined

  const closeDropdown = () => {
    setIsOpen(false)
    setHighlightedIndex(-1)
  }

  const openDropdown = () => {
    if (visibleAgents.length === 0) {
      setHighlightedIndex(-1)
    } else {
      const selectedIdx = visibleAgents.findIndex((agent) => agent.id === value)
      setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0)
    }
    setIsOpen(true)
  }

  const selectAgent = (agent) => {
    if (!agent) return
    onChange?.(agent.id)
    setQuery('')
    closeDropdown()
    inputRef.current?.focus()
  }

  const clearSelection = () => {
    onChange?.('')
    inputRef.current?.focus()
  }

  const clearQuery = () => {
    setQuery('')
    setHighlightedIndex(agents.length > 0 ? 0 : -1)
    inputRef.current?.focus()
  }

  // Close dropdown on outside mousedown
  useEffect(() => {
    if (!isOpen) return undefined
    const handleMouseDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        closeDropdown()
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [isOpen])

  // Intercept Escape in capture phase before useDialogFocus's window bubble listener
  useEffect(() => {
    if (!isOpen) return undefined
    const handleWindowKeyDown = (event) => {
      if (event.key !== 'Escape') return
      if (containerRef.current?.contains(event.target)) {
        event.preventDefault()
        event.stopImmediatePropagation()
        closeDropdown()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleWindowKeyDown, true)
    return () => window.removeEventListener('keydown', handleWindowKeyDown, true)
  }, [isOpen])

  // Keep highlighted option visible inside scrollable listbox
  useEffect(() => {
    if (!isOpen || !activeOptionId || !listboxRef.current) return
    const activeEl = document.getElementById(activeOptionId)
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' })
    }
  }, [isOpen, activeOptionId])

  const handleInputKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!isOpen) {
        openDropdown()
      } else if (visibleAgents.length > 0) {
        setHighlightedIndex((prev) => (prev < 0 ? 0 : (prev + 1) % visibleAgents.length))
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!isOpen) {
        if (visibleAgents.length > 0) {
          const selectedIdx = visibleAgents.findIndex((agent) => agent.id === value)
          setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : visibleAgents.length - 1)
        } else {
          setHighlightedIndex(-1)
        }
        setIsOpen(true)
      } else if (visibleAgents.length > 0) {
        setHighlightedIndex((prev) =>
          prev < 0
            ? visibleAgents.length - 1
            : (prev - 1 + visibleAgents.length) % visibleAgents.length
        )
      }
    } else if (event.key === 'Home' && isOpen && visibleAgents.length > 0) {
      event.preventDefault()
      setHighlightedIndex(0)
    } else if (event.key === 'End' && isOpen && visibleAgents.length > 0) {
      event.preventDefault()
      setHighlightedIndex(visibleAgents.length - 1)
    } else if (event.key === 'Enter' && isOpen && !event.nativeEvent.isComposing) {
      if (clampedIndex >= 0 && visibleAgents[clampedIndex]) {
        event.preventDefault()
        selectAgent(visibleAgents[clampedIndex])
      }
    }
  }

  const handleBlur = (event) => {
    if (!containerRef.current?.contains(event.relatedTarget)) {
      closeDropdown()
    }
  }

  const inputClass = `w-full h-9 pl-8 pr-14 border text-sm transition-all
    dark:bg-surface-card dark:border-border dark:text-text-primary dark:placeholder-text-muted
    bg-white border-gray-200 text-gray-900 placeholder-gray-400
    focus:outline-none focus:ring-2 focus:ring-zinc-500/40 focus:border-zinc-500`

  return (
    <div ref={containerRef} className="relative" onBlur={handleBlur}>
      <div className="relative flex items-center">
        <Search
          size={14}
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 text-gray-400 dark:text-text-muted"
        />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          data-autofocus={autoFocus ? '' : undefined}
          value={query}
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={isOpen ? listboxId : undefined}
          aria-activedescendant={activeOptionId}
          aria-required={required || undefined}
          required={required && !value}
          placeholder={placeholder}
          autoComplete="off"
          onClick={() => {
            if (!isOpen) openDropdown()
          }}
          onChange={(event) => {
            setQuery(event.target.value)
            setHighlightedIndex(0)
            if (!isOpen) setIsOpen(true)
          }}
          onKeyDown={handleInputKeyDown}
          className={inputClass}
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {query && (
            <button
              type="button"
              onClick={clearQuery}
              aria-label="Clear agent search"
              className="p-1 text-gray-400 transition-colors hover:text-gray-700 dark:text-text-muted dark:hover:text-text-primary"
            >
              <X size={13} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label={isOpen ? 'Close agent options' : 'Open agent options'}
            onClick={() => {
              if (isOpen) closeDropdown()
              else {
                openDropdown()
                inputRef.current?.focus()
              }
            }}
            className="p-1 text-gray-400 transition-colors hover:text-gray-700 dark:text-text-muted dark:hover:text-text-primary"
          >
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="absolute left-0 right-0 z-30 mt-1 border shadow-pop dark:bg-surface-card dark:border-border bg-white border-gray-200">
          <div
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            aria-label={label}
            className="max-h-60 overflow-y-auto p-1 space-y-0.5"
          >
            {visibleAgents.length === 0 ? (
              <div className="px-3 py-5 text-center">
                <p className="text-xs font-medium dark:text-text-secondary text-gray-600">
                  No matching agents
                </p>
                <p className="mt-1 text-[11px] dark:text-text-muted text-gray-400">
                  Try a different name, category, description, or ID.
                </p>
                {query && (
                  <button
                    type="button"
                    onClick={clearQuery}
                    className="mt-2 px-2.5 py-1 text-[11px] font-medium border border-gray-200 text-gray-700 hover:bg-gray-50 dark:border-border dark:text-text-secondary dark:hover:bg-surface-hover"
                  >
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              visibleAgents.map((agent, index) => {
                const isSelected = agent.id === value
                const isActive = index === clampedIndex
                const hasNameCollision = duplicateNames.has((agent.name || '').trim().toLowerCase())

                return (
                  <div
                    key={agent.id}
                    id={`${id}-option-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    data-active={isActive ? 'true' : undefined}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    onClick={() => selectAgent(agent)}
                    className={`flex cursor-pointer items-start justify-between gap-2 px-2.5 py-2 text-left transition-colors ${
                      isActive
                        ? 'bg-zinc-100 dark:bg-surface-hover'
                        : isSelected
                          ? 'bg-zinc-50 dark:bg-white/5'
                          : 'hover:bg-gray-50 dark:hover:bg-surface-hover'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          title={agent.name}
                          className="truncate text-sm font-medium dark:text-text-primary text-gray-900"
                        >
                          {agent.name}
                        </span>
                        {agent.category && (
                          <span className="inline-flex shrink-0 border border-gray-200 px-1.5 py-0.5 text-[10px] font-medium text-gray-500 dark:border-border dark:text-text-muted">
                            {agent.category}
                          </span>
                        )}
                      </div>
                      {agent.description && (
                        <p className="mt-0.5 truncate text-[11px] dark:text-text-secondary text-gray-500">
                          {agent.description}
                        </p>
                      )}
                      {hasNameCollision && (
                        <p className="mt-0.5 truncate font-mono text-[10px] dark:text-text-muted text-gray-400">
                          ID: {agent.id}
                        </p>
                      )}
                    </div>
                    {isSelected && (
                      <Check
                        size={14}
                        aria-hidden="true"
                        className="mt-0.5 shrink-0 text-zinc-900 dark:text-white"
                      />
                    )}
                  </div>
                )
              })
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-gray-100 px-2.5 py-1.5 text-[10px] dark:border-border dark:text-text-muted text-gray-400">
            <span aria-live="polite" aria-atomic="true">
              {matchingCount === 0
                ? 'No matching agents'
                : `${visibleAgents.length} of ${matchingCount} shown`}
            </span>
            {hasMore && (
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={showMore}
                className="font-medium text-zinc-600 transition-colors hover:text-black dark:text-text-secondary dark:hover:text-white"
              >
                Show {Math.min(pageSize, remaining)} more
              </button>
            )}
          </div>
        </div>
      )}

      {selected && (
        <div
          data-selected-agent={selected.id}
          className="mt-1.5 flex items-start justify-between gap-2 border border-zinc-200 bg-zinc-50 px-2.5 py-2 dark:border-zinc-700 dark:bg-surface-input"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Check
                size={13}
                aria-hidden="true"
                className="shrink-0 text-zinc-900 dark:text-white"
              />
              <span className="truncate text-xs font-semibold dark:text-text-primary text-gray-900">
                {selected.name}
              </span>
              {selected.category && (
                <span className="inline-flex shrink-0 border border-gray-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-gray-600 dark:border-border dark:bg-surface-card dark:text-text-muted">
                  {selected.category}
                </span>
              )}
            </div>
            {selected.description && (
              <p className="mt-0.5 truncate text-[11px] dark:text-text-secondary text-gray-500">
                {selected.description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={clearSelection}
            aria-label={`Clear selected agent ${selected.name}`}
            className="shrink-0 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 transition-colors hover:text-black dark:text-text-secondary dark:hover:text-white"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  )
}
