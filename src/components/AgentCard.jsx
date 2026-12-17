/**
 * AgentCard renders a single agent in the library.
 *
 * Two variants:
 *  - "grid": a bordered tile with the provider and actions along its foot.
 *  - "row" (catalogue default): name over description, with category and
 *    provider in their own columns. The red edge marks the live row.
 *
 * The actions sit beside the link, not inside it, so each is its own control.
 * Both are draggable so agents can be dropped onto a sidebar collection.
 */

import { Link, useNavigate } from 'react-router-dom'
import { Columns2, FolderPlus, Star, Copy, Check } from 'lucide-react'
import { useFavorites } from '../lib/useFavorites'
import { useId, useState } from 'react'
import { useTimedState } from '../lib/useTimedState'
import CollectionPicker from './CollectionPicker'
import HighlightedText from './HighlightedText'
import { resolveAgentIcon } from '../lib/agentIcons'
import { compareUrl } from '../lib/agentCompare'

const providerMeta = {
  openai: { label: 'OpenAI' },
  anthropic: { label: 'Anthropic' },
  gemini: { label: 'Gemini' },
  openrouter: { label: 'OpenRouter' },
  any: { label: 'Any provider' },
}

function isWithinLast7Days(dateStr) {
  if (!dateStr) return false
  const created = new Date(dateStr)
  if (Number.isNaN(created.getTime())) return false
  const diffMs = Date.now() - created
  return diffMs >= 0 && diffMs <= 7 * 24 * 60 * 60 * 1000
}

function formatMatchList(fields) {
  if (fields.length < 2) return fields[0] ?? ''
  if (fields.length === 2) return `${fields[0]} and ${fields[1]}`
  return `${fields.slice(0, -1).join(', ')}, and ${fields[fields.length - 1]}`
}

export default function AgentCard({ agent, variant = 'grid', index = null, searchQuery = '' }) {
  const IconComponent = resolveAgentIcon(agent?.icon)
  const provider = providerMeta[agent?.provider] || providerMeta.any
  const { isFavorite, toggleFavorite } = useFavorites()
  const navigate = useNavigate()
  const [showCollectionPicker, setShowCollectionPicker] = useState(false)
  const favorited = isFavorite(agent.id)
  const [copied, setCopied] = useTimedState(false)

  const name = agent?.name || 'Unnamed agent'
  const description = agent?.description || 'No description provided.'
  const matchDescriptionId = useId()
  const query = String(searchQuery ?? '').trim()
  const normalizedQuery = query.toLowerCase()
  const hasQuery = query.length > 0
  const matchedFields = []

  if (hasQuery) {
    if (agent?.name && String(agent.name).toLowerCase().includes(normalizedQuery)) {
      matchedFields.push('name')
    }
    if (agent?.description && String(agent.description).toLowerCase().includes(normalizedQuery)) {
      matchedFields.push('description')
    }
    if (agent?.category && String(agent.category).toLowerCase().includes(normalizedQuery)) {
      matchedFields.push('category')
    }
    if (provider.label.toLowerCase().includes(normalizedQuery)) {
      matchedFields.push('provider')
    }
    if (agent?.id && String(agent.id).toLowerCase().includes(normalizedQuery)) {
      matchedFields.push('agent ID')
    }
    if (agent?.model && String(agent.model).toLowerCase().includes(normalizedQuery)) {
      matchedFields.push('model')
    }
  }

  const showMatchDescription = hasQuery && matchedFields.length > 0
  const matchDescription = showMatchDescription
    ? `Matches search "${query}" in ${formatMatchList(matchedFields)}.`
    : ''

  const handleDragStart = (event) => {
    event.dataTransfer.setData('text/plain', agent.id)
    event.dataTransfer.effectAllowed = 'move'
  }

  const handleFavorite = (e) => {
    e.preventDefault()
    e.stopPropagation()
    toggleFavorite(agent.id)
  }

  const handleCollectionPicker = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setShowCollectionPicker(true)
  }

  const handleCompare = (e) => {
    e.preventDefault()
    e.stopPropagation()
    navigate(compareUrl([agent.id]))
  }

  const handleCopyPrompt = async (e) => {
    e.preventDefault()
    e.stopPropagation()
    const text = agent?.systemPrompt || agent?.description || ''
    if (!text) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        const ta = document.createElement('textarea')
        ta.value = text
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setCopied(true, 1500)
    } catch {
      // Clipboard unavailable — stay silent rather than showing a broken toast.
    }
  }

  /**
   * Hidden until hover or focus so the list stays scannable, and always shown
   * on touch screens, where there is no hover. Narrow rows keep only the star.
   */
  const secondaryAction = `btn-icon h-8 w-8 ${variant === 'row' ? 'hidden sm:inline-flex' : ''}`
  const actions = (
    <span className="flex shrink-0 items-center opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
      <button
        type="button"
        onClick={handleCopyPrompt}
        className={secondaryAction}
        aria-label={copied ? 'Prompt copied' : 'Copy prompt'}
        title={copied ? 'Copied' : 'Copy prompt'}
      >
        {copied ? <Check size={15} /> : <Copy size={15} />}
      </button>
      <button
        type="button"
        onClick={handleCompare}
        className={secondaryAction}
        aria-label="Compare with other agents"
        title="Compare"
      >
        <Columns2 size={15} />
      </button>
      <button
        type="button"
        onClick={handleCollectionPicker}
        className={secondaryAction}
        aria-label="Add to collection"
        title="Add to collection"
      >
        <FolderPlus size={15} />
      </button>
      <button
        type="button"
        onClick={handleFavorite}
        className="btn-icon h-8 w-8"
        aria-label={favorited ? 'Remove from favorites' : 'Add to favorites'}
        title={favorited ? 'Remove from favorites' : 'Add to favorites'}
      >
        <Star
          size={15}
          className={
            favorited ? 'fill-accent text-accent dark:fill-accent-ink dark:text-accent-ink' : ''
          }
        />
      </button>
    </span>
  )

  const picker = showCollectionPicker && (
    <CollectionPicker agentId={agent.id} onClose={() => setShowCollectionPicker(false)} />
  )

  if (variant === 'row') {
    return (
      <>
        <div className="index-row group relative flex items-center pr-2">
          <Link
            to={`/agent/${agent.id}`}
            draggable
            onDragStart={handleDragStart}
            aria-describedby={showMatchDescription ? matchDescriptionId : undefined}
            className="flex min-w-0 flex-1 items-center gap-4 py-3 pl-4 pr-3 focus-visible:-outline-offset-2"
          >
            <span className="idx hidden sm:block" aria-hidden="true">
              {index == null ? '—' : String(index).padStart(3, '0')}
            </span>

            <IconComponent
              size={18}
              className="hidden shrink-0 text-zinc-500 sm:block dark:text-text-muted"
              aria-hidden="true"
            />

            <span className="min-w-0 flex-1">
              <span
                title={name}
                className="block truncate text-[15px] font-semibold leading-snug text-zinc-900 dark:text-text-primary"
              >
                <HighlightedText text={name} query={agent?.name ? query : ''} />
              </span>
              <span className="mt-0.5 line-clamp-2 text-[13px] leading-normal text-zinc-600 dark:text-text-secondary">
                <HighlightedText text={description} query={agent?.description ? query : ''} />
              </span>
            </span>

            <span className="hidden w-32 shrink-0 text-[13px] text-zinc-500 md:block dark:text-text-muted">
              <HighlightedText text={agent?.category} query={query} />
            </span>

            <span
              title={provider.label}
              className="hidden w-32 shrink-0 truncate text-[13px] text-zinc-500 transition-opacity duration-150 md:block [@media(hover:hover)]:group-focus-within:opacity-0 [@media(hover:hover)]:group-hover:opacity-0 dark:text-text-muted"
            >
              <HighlightedText text={provider.label} query={query} />
            </span>
          </Link>
          {/* With a mouse the actions take the provider's place on hover, so the
              row does not reserve an empty column for them. */}
          <span className="shrink-0 md:[@media(hover:hover)]:absolute md:[@media(hover:hover)]:right-4">
            {actions}
          </span>
        </div>
        {showMatchDescription && (
          <span id={matchDescriptionId} className="sr-only">
            {matchDescription}
          </span>
        )}
        {picker}
      </>
    )
  }

  return (
    <>
      <div className="group relative h-full min-w-0 border border-zinc-200 bg-white hover:border-accent focus-within:border-accent dark:border-border dark:bg-surface-card dark:hover:border-accent dark:focus-within:border-accent">
        <Link
          to={`/agent/${agent.id}`}
          draggable
          onDragStart={handleDragStart}
          aria-describedby={showMatchDescription ? matchDescriptionId : undefined}
          className="flex h-full min-w-0 cursor-grab flex-col p-4"
        >
          <span className="flex items-center gap-2 text-[13px] text-zinc-500 dark:text-text-muted">
            <IconComponent size={16} className="shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate">
              <HighlightedText text={agent?.category} query={query} />
            </span>
            {isWithinLast7Days(agent?.createdAt) && <span className="badge shrink-0">new</span>}
          </span>

          <h3
            title={name}
            className="mt-3 line-clamp-2 break-words text-base font-semibold leading-snug tracking-[-0.01em] text-zinc-900 dark:text-text-primary"
          >
            <HighlightedText text={name} query={agent?.name ? query : ''} />
          </h3>

          <p className="mt-1.5 line-clamp-3 break-words text-[13px] leading-relaxed text-zinc-600 dark:text-text-secondary">
            <HighlightedText text={description} query={agent?.description ? query : ''} />
          </p>

          <span
            title={provider.label}
            className="mt-auto flex min-h-10 items-end pt-4 text-[13px] text-zinc-500 dark:text-text-muted"
          >
            <HighlightedText text={provider.label} query={query} />
          </span>
        </Link>
        <div className="absolute bottom-2 right-2">{actions}</div>
      </div>
      {showMatchDescription && (
        <span id={matchDescriptionId} className="sr-only">
          {matchDescription}
        </span>
      )}
      {picker}
    </>
  )
}
