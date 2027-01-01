import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, X, ArrowRight, Copy, Check } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import EmptyState from '../components/layout/EmptyState'
import { useAgents } from '../lib/useAgents'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useTimedState } from '../lib/useTimedState'
import {
  MAX_COMPARE,
  compareUrl,
  describeAgent,
  parseCompareIds,
  resolveCompareAgents,
} from '../lib/agentCompare'

const PICKER_LIMIT = 50

function Cell({ children }) {
  return (
    <td className="min-w-[14rem] border-t border-zinc-200 p-3 align-top text-xs leading-relaxed text-zinc-700 dark:border-border dark:text-text-secondary">
      {children}
    </td>
  )
}

function RowHeader({ children }) {
  return (
    <th
      scope="row"
      className="w-28 border-t border-zinc-200 p-3 text-left align-top font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-zinc-500 dark:border-border dark:text-text-muted"
    >
      {children}
    </th>
  )
}

const NOT_PROVIDED = <span className="text-zinc-400 dark:text-text-muted">Not provided</span>

async function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fall through to execCommand fallback.
    }
  }

  if (typeof document.execCommand !== 'function') {
    return false
  }

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  try {
    textarea.select()
    textarea.setSelectionRange?.(0, text.length)
    return document.execCommand('copy') === true
  } catch {
    return false
  } finally {
    textarea.remove()
  }
}

export default function ComparePage() {
  useDocumentTitle('Compare agents')

  const { agents, loading, error } = useAgents()
  const [searchParams, setSearchParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const [fallbackUrl, setFallbackUrl] = useState('')
  const filterRef = useRef(null)

  const ids = useMemo(() => parseCompareIds(searchParams.get('ids')), [searchParams])
  const { selected, missing } = useMemo(() => resolveCompareAgents(ids, agents), [ids, agents])
  const rows = useMemo(() => selected.map((agent) => describeAgent(agent)), [selected])
  const canCopy = selected.length >= 2
  const [copied, setCopied] = useTimedState(false, canCopy)
  const selectionKey = selected.map((agent) => agent.id).join(',')
  const selectionKeyRef = useRef(selectionKey)
  selectionKeyRef.current = selectionKey

  useEffect(() => {
    setCopied(false)
    setFallbackUrl('')
  }, [selectionKey, setCopied])

  const candidates = useMemo(() => {
    const chosen = new Set(selected.map((agent) => agent.id))
    const q = query.trim().toLowerCase()
    return agents.filter(
      (agent) =>
        !chosen.has(agent.id) &&
        (!q ||
          [agent.name, agent.description, agent.category, agent.id]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(q))
    )
  }, [agents, selected, query])
  const shownCandidates = candidates.slice(0, PICKER_LIMIT)
  const full = selected.length >= MAX_COMPARE

  const setIds = (next) => {
    setSearchParams(next.length ? { ids: next.join(',') } : {}, { replace: true })
  }

  const handleAdd = (event) => {
    const id = event.target.value
    if (!id) return
    const agent = agents.find((item) => item.id === id)
    // Keep unresolved ids out of the URL once the user edits the comparison.
    const next = [...selected.map((item) => item.id), id].slice(0, MAX_COMPARE)
    setIds(next)
    setQuery('')
    setAnnouncement(
      `Added ${agent?.name ?? id}. Comparing ${next.length} agent${next.length === 1 ? '' : 's'}.`
    )
  }

  const handleClearFilter = () => {
    setQuery('')
    setAnnouncement('Filter cleared. Every agent is available to add again.')
    filterRef.current?.focus()
  }

  const handleRemove = (agent) => {
    const next = selected.filter((item) => item.id !== agent.id).map((item) => item.id)
    setIds(next)
    setAnnouncement(
      `Removed ${agent.name}. Comparing ${next.length} agent${next.length === 1 ? '' : 's'}.`
    )
  }

  const handleCopyLink = async () => {
    if (!canCopy) return
    const keyAtStart = selectionKeyRef.current
    const url = window.location.origin + compareUrl(selected.map((agent) => agent.id))
    const ok = await copyToClipboard(url)
    if (selectionKeyRef.current !== keyAtStart) return
    if (ok) {
      setFallbackUrl('')
      setAnnouncement('')
      setCopied(true, 2000)
    } else {
      setCopied(false)
      setFallbackUrl(url)
      setAnnouncement(
        'Could not copy automatically. Copy the comparison link from the field below.'
      )
    }
  }

  if (loading) {
    return (
      <p role="status" className="p-6 text-sm text-zinc-500 dark:text-text-secondary">
        Loading agents...
      </p>
    )
  }

  if (error) {
    return (
      <p role="alert" className="p-6 text-sm text-red-700 dark:text-red-300">
        Agents could not be loaded, so they cannot be compared right now.
      </p>
    )
  }

  const inputClass =
    'h-8 w-full border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-500/40 dark:border-border dark:bg-surface-card dark:text-text-primary'

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Compare agents"
        description={`Put two or three agents side by side before choosing. They appear in the order you add them.`}
        actions={
          <>
            {canCopy && (
              <button type="button" onClick={handleCopyLink} className="btn-secondary">
                {copied ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Copy size={14} aria-hidden="true" />
                )}
                Copy Comparison Link
              </button>
            )}
            <Link to="/agents" className="btn-secondary">
              Browse agents
            </Link>
          </>
        }
      />

      <p
        role="status"
        aria-live="polite"
        className={
          copied
            ? 'mb-4 border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-800 dark:border-border dark:bg-surface-card dark:text-text-primary'
            : 'sr-only'
        }
      >
        {copied ? 'Comparison link copied!' : announcement}
      </p>

      {fallbackUrl && (
        <div className="mb-4 border border-zinc-200 bg-zinc-50 p-3 dark:border-border dark:bg-surface-card">
          <label
            htmlFor="compare-fallback-link"
            className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-text-secondary"
          >
            Copy comparison link manually
          </label>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              id="compare-fallback-link"
              type="text"
              readOnly
              value={fallbackUrl}
              onFocus={(e) => e.target.select()}
              className={`${inputClass} sm:flex-1 font-mono text-xs`}
            />
            <button
              type="button"
              onClick={() => setFallbackUrl('')}
              className="btn-secondary self-start sm:self-auto"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {missing.length > 0 && (
        <p
          role="note"
          className="mb-4 border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
        >
          {missing.length === 1
            ? `One agent in this link (${missing[0]}) no longer exists and was skipped.`
            : `${missing.length} agents in this link no longer exist and were skipped: ${missing.join(', ')}.`}
        </p>
      )}

      <section
        aria-labelledby="compare-add-heading"
        className="mb-5 border border-zinc-200 p-4 dark:border-border"
      >
        <h2
          id="compare-add-heading"
          className="text-[13px] font-semibold text-zinc-900 dark:text-text-primary"
        >
          Choose agents ({selected.length} of {MAX_COMPARE})
        </h2>
        {full ? (
          <p className="mt-1 text-xs text-zinc-500 dark:text-text-secondary">
            You are comparing the maximum of {MAX_COMPARE}. Remove one to add another.
          </p>
        ) : (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <div>
              <label
                htmlFor="compare-filter"
                className="mb-1 block text-xs font-medium text-zinc-600 dark:text-text-secondary"
              >
                Filter agents
              </label>
              <div className="relative">
                <input
                  id="compare-filter"
                  ref={filterRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Name, description, or category..."
                  aria-describedby="compare-count"
                  className={`${inputClass} pr-9`}
                />
                {query && (
                  <button
                    type="button"
                    onClick={handleClearFilter}
                    aria-label="Clear agent filter"
                    title="Clear the filter"
                    className="absolute right-1 top-1/2 -translate-y-1/2 p-1 text-zinc-500 transition-colors hover:text-black dark:text-text-muted dark:hover:text-white"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <div>
              <label
                htmlFor="compare-add"
                className="mb-1 block text-xs font-medium text-zinc-600 dark:text-text-secondary"
              >
                Add an agent
              </label>
              <select
                id="compare-add"
                value=""
                onChange={handleAdd}
                aria-describedby="compare-count"
                className={inputClass}
              >
                <option value="">Select an agent...</option>
                {shownCandidates.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </div>
            <p
              id="compare-count"
              className="text-[11px] text-zinc-500 sm:col-span-2 dark:text-text-muted"
            >
              {candidates.length === 0
                ? 'No matching agents.'
                : candidates.length > PICKER_LIMIT
                  ? `Showing the first ${PICKER_LIMIT} of ${candidates.length} matching agents. Type to narrow the list.`
                  : `${candidates.length} matching agent${candidates.length === 1 ? '' : 's'}.`}
            </p>
          </div>
        )}
      </section>

      {selected.length === 0 ? (
        <EmptyState
          icon={Plus}
          title="No agents selected"
          description="Add two or three agents above, or use Compare on any agent in the catalogue."
        />
      ) : (
        <>
          {selected.length === 1 && (
            <p className="mb-3 text-xs text-zinc-500 dark:text-text-secondary">
              Add at least one more agent to compare them side by side.
            </p>
          )}
          <div
            role="region"
            aria-label="Agent comparison table"
            tabIndex={0}
            className="overflow-x-auto border border-zinc-200 dark:border-border"
          >
            <table className="w-full border-collapse">
              <caption className="sr-only">
                Comparison of {selected.map((agent) => agent.name).join(', ')}, listed in the order
                added
              </caption>
              <thead>
                <tr>
                  <td className="w-28 p-3" />
                  {selected.map((agent) => (
                    <th
                      key={agent.id}
                      scope="col"
                      className="min-w-[14rem] p-3 text-left align-top text-[13px] font-semibold text-zinc-900 dark:text-text-primary"
                    >
                      <span className="block">{agent.name}</span>
                      <span className="mt-2 flex flex-wrap items-center gap-2 font-normal">
                        <Link
                          to={`/agent/${agent.id}`}
                          aria-label={`Open ${agent.name}`}
                          className="inline-flex items-center gap-1 text-[11px] underline underline-offset-2"
                        >
                          Open
                          <ArrowRight size={11} aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleRemove(agent)}
                          aria-label={`Remove ${agent.name} from comparison`}
                          className="inline-flex items-center gap-1 text-[11px] text-zinc-600 underline underline-offset-2 dark:text-text-secondary"
                        >
                          <X size={11} aria-hidden="true" />
                          Remove
                        </button>
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <RowHeader>Description</RowHeader>
                  {rows.map((row, i) => (
                    <Cell key={selected[i].id}>{row.description || NOT_PROVIDED}</Cell>
                  ))}
                </tr>
                <tr>
                  <RowHeader>Category</RowHeader>
                  {rows.map((row, i) => (
                    <Cell key={selected[i].id}>{row.category || NOT_PROVIDED}</Cell>
                  ))}
                </tr>
                <tr>
                  <RowHeader>Provider</RowHeader>
                  {rows.map((row, i) => (
                    <Cell key={selected[i].id}>{row.provider}</Cell>
                  ))}
                </tr>
                <tr>
                  <RowHeader>Model</RowHeader>
                  {rows.map((row, i) => (
                    <Cell key={selected[i].id}>{row.model || NOT_PROVIDED}</Cell>
                  ))}
                </tr>
                <tr>
                  <RowHeader>Output type</RowHeader>
                  {rows.map((row, i) => (
                    <Cell key={selected[i].id}>{row.outputType}</Cell>
                  ))}
                </tr>
                <tr>
                  <RowHeader>Inputs</RowHeader>
                  {rows.map((row, i) => (
                    <Cell key={selected[i].id}>
                      {row.inputs.length === 0 ? (
                        NOT_PROVIDED
                      ) : (
                        <ul className="space-y-0.5">
                          {row.inputs.map((input) => (
                            <li key={input.label}>
                              {input.label}
                              <span className="text-zinc-400 dark:text-text-muted">
                                {input.required ? ' (required)' : ' (optional)'}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Cell>
                  ))}
                </tr>
                <tr>
                  <RowHeader>Example inputs</RowHeader>
                  {rows.map((row, i) => (
                    <Cell key={selected[i].id}>
                      {row.examples.length === 0 ? (
                        NOT_PROVIDED
                      ) : (
                        <dl className="space-y-1.5">
                          {row.examples.map((example) => (
                            <div key={example.label}>
                              <dt className="font-medium text-zinc-900 dark:text-text-primary">
                                {example.label}
                              </dt>
                              <dd className="whitespace-pre-wrap break-words">{example.value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                    </Cell>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
