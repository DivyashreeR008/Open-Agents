import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Store,
  Search,
  Star,
  Download,
  UploadCloud,
  X,
  Check,
  ShieldCheck,
  Tag,
  PackageOpen,
  Trash2,
} from 'lucide-react'
import { useAgents } from '../lib/useAgents'
import { useProgressiveList } from '../lib/useProgressiveList'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useFlashNotice } from '../lib/useFlashNotice'
import { useDialogFocus } from '../hooks/useDialogFocus'
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_SORTS,
  createAgentSnapshot,
  loadListings,
  publishAgent,
  importAgent,
  withdrawListing,
  loadDrafts,
  getImportedListingIds,
  rateAgent,
  loadUserVotes,
  getAverageRating,
  filterListings,
  sortListings,
} from '../lib/marketplace'

const publishedDateFormatter = new Intl.DateTimeFormat('en', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

function formatPublishedDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : publishedDateFormatter.format(date)
}

function StarRating({ listing, userVote, onRate }) {
  const [preview, setPreview] = useState(0)
  const average = getAverageRating(listing)
  const ratingCount = listing.ratingCount ?? 0
  const displayValue = preview || average
  const hasUserVote = userVote !== null && userVote !== undefined
  const checkedStar = userVote ?? 1
  const ratingLabel = `Rate ${listing.name}. Average ${average > 0 ? average.toFixed(1) : 'not rated yet'} from ${ratingCount} rating${ratingCount === 1 ? '' : 's'}.`
  const averageText =
    average > 0
      ? `Average ${average.toFixed(1)} from ${ratingCount} rating${ratingCount === 1 ? '' : 's'}`
      : 'No ratings yet'

  const selectStar = (event, nextStar) => {
    const group = event.currentTarget
    group.querySelector(`[data-star="${nextStar}"]`)?.focus()
    onRate(listing.id, nextStar)
  }

  const handleStarKeyDown = (event) => {
    const keys = {
      ArrowRight: Math.min(5, checkedStar + 1),
      ArrowUp: Math.min(5, checkedStar + 1),
      ArrowLeft: Math.max(1, checkedStar - 1),
      ArrowDown: Math.max(1, checkedStar - 1),
      Home: 1,
      End: 5,
    }
    const nextStar = keys[event.key]
    if (!nextStar) return
    event.preventDefault()
    selectStar(event, nextStar)
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div
        className="flex"
        role="radiogroup"
        aria-label={ratingLabel}
        onKeyDown={handleStarKeyDown}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const fill = Math.max(0, Math.min(1, displayValue - (star - 1)))
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={userVote === star}
              aria-label={`${star} star${star > 1 ? 's' : ''}`}
              data-star={star}
              tabIndex={checkedStar === star ? 0 : -1}
              title={
                userVote === star
                  ? `Remove your ${star}-star rating`
                  : `Rate ${star} star${star > 1 ? 's' : ''}`
              }
              onClick={() => onRate(listing.id, userVote === star ? null : star)}
              onFocus={() => setPreview(star)}
              onBlur={() => setPreview(0)}
              onMouseEnter={() => setPreview(star)}
              onMouseLeave={() => setPreview(0)}
              className="p-0.5"
            >
              <span className="relative block h-[13px] w-[13px]" aria-hidden="true">
                <Star size={13} className="absolute inset-0 dark:text-text-muted text-gray-300" />
                <span
                  className="absolute inset-y-0 left-0 overflow-hidden"
                  style={{ width: `${Math.round(fill * 10000) / 100}%` }}
                >
                  <Star size={13} className="absolute left-0 top-0 text-zinc-400 fill-zinc-400" />
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <span aria-hidden="true" className="text-[11px] dark:text-text-muted text-gray-400">
        {average > 0 ? `${average.toFixed(1)} (${ratingCount})` : 'No ratings'}
      </span>
      <span className="sr-only">{averageText}</span>
      {hasUserVote && (
        <>
          <span aria-hidden="true" className="text-[10px] font-medium text-zinc-500">
            You: {userVote}
          </span>
          <span className="sr-only">
            Your vote: {userVote} star{userVote === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onClick={() => onRate(listing.id, null)}
            aria-label={`Remove your rating for ${listing.name}`}
            className="text-[10px] underline text-zinc-500 transition-colors hover:text-black dark:hover:text-white"
          >
            Clear
          </button>
        </>
      )}
    </div>
  )
}

function formatRequirementList(items) {
  if (items.length < 2) return items[0] ?? ''
  if (items.length === 2) return `${items[0]} and ${items[1]}`
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
}

function PublishModal({ agents, onClose, onPublished }) {
  const [agentId, setAgentId] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [tags, setTags] = useState('')
  const [category, setCategory] = useState(MARKETPLACE_CATEGORIES[0])
  const [readme, setReadme] = useState('')
  const [author, setAuthor] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [agentSearch, setAgentSearch] = useState('')
  const [discardPending, setDiscardPending] = useState(false)
  const panelRef = useRef(null)
  const keepEditingRef = useRef(null)
  const lastDraftFocusRef = useRef(null)

  const selected = agents.find((a) => a.id === agentId)
  const trimmedAuthor = author.trim()
  const hasAuthor = trimmedAuthor.length > 0
  const missingRequirements = []

  if (!agentId) missingRequirements.push('choose an agent')
  if (!name.trim()) missingRequirements.push('enter a display name')
  if (!description.trim()) missingRequirements.push('add a description')
  if (!hasAuthor && !anonymous) {
    missingRequirements.push('enter an author or confirm anonymous publishing')
  }

  const canPublish = missingRequirements.length === 0
  const hasDraft = Boolean(
    agentId ||
    name.trim() ||
    description.trim() ||
    tags.trim() ||
    readme.trim() ||
    hasAuthor ||
    anonymous ||
    category !== MARKETPLACE_CATEGORIES[0]
  )
  const requirementsMessage = canPublish
    ? 'All required details are complete.'
    : `To publish, ${formatRequirementList(missingRequirements)}.`
  const attributionMessage = hasAuthor
    ? `Attribution: ${trimmedAuthor}. This cannot be changed after publishing.`
    : anonymous
      ? 'Attribution: Anonymous. This cannot be changed after publishing.'
      : 'Enter an author name or select anonymous publishing. Attribution cannot be changed later.'

  const cancelDiscard = () => {
    setDiscardPending(false)
    const target = lastDraftFocusRef.current
    if (target instanceof HTMLElement && target.isConnected) {
      target.focus()
      return
    }
    panelRef.current?.querySelector('[data-autofocus]')?.focus()
  }

  const requestClose = () => {
    if (discardPending) {
      cancelDiscard()
      return
    }
    if (!hasDraft) {
      onClose()
      return
    }
    lastDraftFocusRef.current = document.activeElement
    setDiscardPending(true)
  }

  useDialogFocus(panelRef, { onClose: requestClose })

  useEffect(() => {
    if (discardPending) keepEditingRef.current?.focus()
  }, [discardPending])

  const matchingAgents = useMemo(() => {
    const q = agentSearch.trim().toLowerCase()
    if (!q) return agents

    return agents.filter((agent) =>
      [agent.name, agent.description, agent.category, agent.id]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    )
  }, [agentSearch, agents])

  const {
    visibleItems: visibleAgentOptions,
    hasMore: hasMoreAgentOptions,
    remaining: remainingAgentOptions,
    showMore: showMoreAgentOptions,
    total: matchingAgentCount,
  } = useProgressiveList(matchingAgents, {
    pageSize: 24,
    resetKey: agentSearch,
  })

  // Keep the chosen agent visible if a later search would otherwise hide it.
  const agentOptions =
    selected && !visibleAgentOptions.some((agent) => agent.id === selected.id)
      ? [selected, ...visibleAgentOptions]
      : visibleAgentOptions

  const handlePublish = () => {
    if (!canPublish) return
    const listing = publishAgent({
      name,
      description,
      tags: tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      category,
      readme,
      author: hasAuthor ? trimmedAuthor : 'Anonymous',
      config: {
        baseAgentId: selected.id,
        provider: selected.provider,
        systemPrompt: selected.systemPrompt,
        outputType: selected.outputType ?? 'text',
        agentSnapshot: createAgentSnapshot(selected),
      },
    })
    onPublished(listing)
  }

  const inputClass = `w-full h-8 px-3 border text-sm transition-all
    dark:bg-surface-card dark:border-border dark:text-text-primary dark:placeholder-text-muted
    bg-white border-gray-200 text-gray-900 placeholder-gray-400
    focus:outline-none focus:ring-2 focus:ring-zinc-500/40 focus:border-zinc-500`

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={requestClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Publish agent to marketplace"
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto border p-5 dark:bg-surface dark:border-border bg-white border-gray-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold dark:text-text-primary text-gray-900">
            Publish to Marketplace
          </h2>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="p-1 dark:hover:bg-surface-hover hover:bg-gray-100"
          >
            <X size={15} className="dark:text-text-secondary text-gray-500" />
          </button>
        </div>

        {discardPending && (
          <div
            role="alert"
            className="mb-4 border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
          >
            <p className="text-xs font-semibold">Discard this draft?</p>
            <p className="mt-1 text-[11px]">Your agent selection and form text will be lost.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                ref={keepEditingRef}
                type="button"
                onClick={cancelDiscard}
                className="px-2.5 py-1 text-[11px] font-semibold transition-colors bg-black text-white hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-500/40 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-2.5 py-1 text-[11px] font-semibold transition-colors border border-amber-300 hover:bg-amber-100 focus:outline-none focus:ring-2 focus:ring-zinc-500/40 dark:border-amber-800 dark:hover:bg-amber-900/40"
              >
                Discard draft
              </button>
            </div>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label
              htmlFor="publish-agent"
              className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1"
            >
              Agent <span className="text-zinc-400">*</span>
            </label>
            <input
              type="search"
              data-autofocus
              value={agentSearch}
              onChange={(e) => setAgentSearch(e.target.value)}
              placeholder="Filter agents by name, description, or category..."
              aria-label="Filter agents to publish"
              className={inputClass}
            />
            <select
              id="publish-agent"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              aria-label="Agent to publish"
              required
              aria-required="true"
              className={`${inputClass} mt-1.5`}
            >
              <option value="">Select an agent to publish...</option>
              {agentOptions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <div className="mt-1 flex items-center justify-between gap-2 text-[10px] dark:text-text-muted text-gray-400">
              <span>
                {matchingAgentCount === 0
                  ? 'No matching agents'
                  : `${visibleAgentOptions.length} of ${matchingAgentCount} shown`}
              </span>
              {hasMoreAgentOptions && (
                <button
                  type="button"
                  onClick={showMoreAgentOptions}
                  className="font-medium text-zinc-600 transition-colors hover:text-black dark:text-text-secondary dark:hover:text-white"
                >
                  Show {Math.min(24, remainingAgentOptions)} more
                </button>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="publish-name"
              className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1"
            >
              Display Name <span className="text-zinc-400">*</span>
            </label>
            <input
              id="publish-name"
              aria-label="Display name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Agent Pack"
              required
              aria-required="true"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="publish-description"
              className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1"
            >
              Description <span className="text-zinc-400">*</span>
            </label>
            <textarea
              id="publish-description"
              aria-label="Description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="What does this agent do?"
              required
              aria-required="true"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1">
                Category
              </label>
              <select
                aria-label="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
              >
                {MARKETPLACE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="publish-author"
                className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1"
              >
                Author
              </label>
              <input
                id="publish-author"
                aria-label="Author"
                aria-describedby="publish-attribution"
                value={author}
                onChange={(e) => {
                  const value = e.target.value
                  setAuthor(value)
                  if (value.trim()) setAnonymous(false)
                }}
                placeholder="Your name"
                className={inputClass}
              />
            </div>
          </div>

          {!hasAuthor && (
            <label
              htmlFor="publish-anonymous"
              className="flex items-start gap-2 text-[11px] dark:text-text-secondary text-gray-600"
            >
              <input
                id="publish-anonymous"
                type="checkbox"
                checked={anonymous}
                onChange={(e) => setAnonymous(e.target.checked)}
                aria-describedby="publish-attribution"
                className="mt-0.5"
              />
              <span>Publish anonymously. This attribution cannot be changed later.</span>
            </label>
          )}
          <p id="publish-attribution" className="text-[11px] dark:text-text-muted text-gray-500">
            {attributionMessage}
          </p>

          <div>
            <label className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1">
              Tags{' '}
              <span className="dark:text-text-muted text-gray-400 font-normal">
                (comma separated)
              </span>
            </label>
            <input
              aria-label="Tags, comma separated"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="summarizer, research, markdown"
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-xs font-medium dark:text-text-secondary text-gray-600 mb-1">
              README{' '}
              <span className="dark:text-text-muted text-gray-400 font-normal">(optional)</span>
            </label>
            <textarea
              aria-label="README, optional"
              value={readme}
              onChange={(e) => setReadme(e.target.value)}
              rows={3}
              placeholder="Usage notes, examples, tips..."
              className={inputClass}
            />
          </div>

          <div className="flex items-start gap-2 p-2.5 bg-zinc-500/10 border border-zinc-500/20">
            <ShieldCheck size={14} className="text-zinc-400 flex-shrink-0 mt-0.5" />
            <p className="text-[11px] text-zinc-400/90">
              Credential fields (API keys, tokens, secrets) are replaced with placeholders before
              publishing. The rest of the agent definition, including its inputs, model, and output
              settings, travels with the listing so importers get the same behavior. Importers must
              supply their own credentials.
            </p>
          </div>

          <p
            id="publish-requirements"
            role="status"
            className="text-[11px] dark:text-text-secondary text-gray-600"
          >
            {requirementsMessage}
          </p>

          <button
            type="button"
            onClick={handlePublish}
            disabled={!canPublish}
            aria-describedby="publish-requirements"
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            <UploadCloud size={15} />
            Publish
          </button>
        </div>
      </div>
    </div>
  )
}

function WithdrawDialog({ listing, draftCount, onCancel, onConfirm }) {
  const panelRef = useRef(null)
  useDialogFocus(panelRef, { onClose: onCancel })
  const titleId = 'withdraw-title'
  const bodyId = 'withdraw-body'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={onCancel}
    >
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className="w-full max-w-md border p-5 dark:bg-surface dark:border-border bg-white border-gray-200"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="text-sm font-bold dark:text-text-primary text-gray-900">
          Withdraw "{listing.name}"?
        </h2>
        <div
          id={bodyId}
          className="mt-2 space-y-1.5 text-xs dark:text-text-secondary text-gray-600"
        >
          <p>
            The listing is removed from the marketplace right away, along with its ratings and
            import count.
          </p>
          <p>
            {draftCount > 0
              ? `${draftCount} draft${draftCount === 1 ? '' : 's'} you already imported from it keep${draftCount === 1 ? 's' : ''} working and will be marked as coming from a withdrawn listing.`
              : 'No drafts were imported from it.'}
          </p>
          <p>This cannot be undone. To list it again you would publish it again.</p>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            data-autofocus
            onClick={onCancel}
            className="px-3 py-1.5 text-xs font-semibold border border-gray-300 hover:bg-gray-100 dark:border-border dark:text-text-primary dark:hover:bg-surface-hover focus:outline-none focus:ring-2 focus:ring-zinc-500/40"
          >
            Keep listing
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-3 py-1.5 text-xs font-semibold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 focus:outline-none focus:ring-2 focus:ring-zinc-500/40"
          >
            Withdraw listing
          </button>
        </div>
      </div>
    </div>
  )
}

function ListingCard({ listing, onImport, onRate, onWithdraw, imported, userVote }) {
  return (
    <div className=" border p-4 flex flex-col gap-2.5 transition-colors dark:bg-surface-card dark:border-border dark:hover:border-zinc-400 bg-white border-gray-200 hover:border-zinc-400">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold dark:text-text-primary text-gray-900 truncate">
            {listing.name}
          </h3>
          <p className="text-[11px] dark:text-text-muted text-gray-400">by {listing.author}</p>
          <p className="text-[10px] dark:text-text-muted text-gray-400">
            Published {formatPublishedDate(listing.publishedAt) || 'date unknown'}
          </p>
        </div>
        <span className="flex-shrink-0 px-2 py-0.5 text-[10px] font-medium bg-zinc-500/10 text-zinc-900 dark:text-white">
          {listing.category}
        </span>
      </div>

      <p className="text-xs dark:text-text-secondary text-gray-600 line-clamp-2">
        {listing.description}
      </p>

      {(listing.tags || []).length > 0 && (
        <div className="flex flex-wrap gap-1">
          {(listing.tags || []).map((tag) => (
            <span
              key={tag}
              className="flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] dark:bg-surface-hover dark:text-text-secondary bg-gray-100 text-gray-600"
            >
              <Tag size={9} />
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between mt-auto pt-1">
        <StarRating listing={listing} userVote={userVote} onRate={onRate} />
        <div className="flex items-center gap-2">
          <span className="text-[11px] dark:text-text-muted text-gray-400">
            {listing.importCount} import{listing.importCount === 1 ? '' : 's'}
          </span>
          <button
            onClick={() => onImport(listing.id)}
            disabled={imported}
            className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold transition-colors bg-zinc-500/10 text-zinc-900 hover:bg-zinc-900 hover:text-white dark:text-white dark:hover:bg-white dark:hover:text-black disabled:cursor-default disabled:hover:bg-zinc-500/10 disabled:hover:text-zinc-900 dark:disabled:hover:bg-zinc-500/10 dark:disabled:hover:text-white"
          >
            {imported ? <Check size={11} /> : <Download size={11} />}
            {imported ? 'Imported' : 'Import'}
          </button>
          {imported && (
            <Link
              to="/marketplace/drafts"
              className="text-[11px] font-medium text-zinc-600 underline hover:text-black dark:text-text-secondary dark:hover:text-white"
            >
              View draft
            </Link>
          )}
          <button
            type="button"
            onClick={(event) => onWithdraw(listing, event.currentTarget)}
            aria-label={`Withdraw ${listing.name} from the marketplace`}
            title="Withdraw listing"
            className="p-1 text-zinc-500 transition-colors hover:text-black dark:text-text-secondary dark:hover:text-white"
          >
            <Trash2 size={13} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}

export default function MarketplacePage() {
  useDocumentTitle('Agent Marketplace')

  const { agents } = useAgents()
  const [listings, setListings] = useState([])
  const [userVotes, setUserVotes] = useState(loadUserVotes)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [sortOrder, setSortOrder] = useState('newest')
  const [showPublish, setShowPublish] = useState(false)
  const [withdrawTarget, setWithdrawTarget] = useState(null)
  const countRef = useRef(null)
  const [importedIds, setImportedIds] = useState(getImportedListingIds)
  const [draftCount, setDraftCount] = useState(() => loadDrafts().length)
  const { notice, flash } = useFlashNotice()

  useEffect(() => {
    setListings(loadListings())
    setUserVotes(loadUserVotes())
  }, [])

  const visible = useMemo(
    () => sortListings(filterListings(listings, { search, category }), sortOrder),
    [listings, search, category, sortOrder]
  )
  const activeSort =
    MARKETPLACE_SORTS.find((option) => option.value === sortOrder) || MARKETPLACE_SORTS[0]

  const handleImport = (listingId) => {
    try {
      const draft = importAgent(listingId)
      setListings(loadListings())
      setUserVotes(loadUserVotes())
      setImportedIds(getImportedListingIds())
      setDraftCount(loadDrafts().length)

      if (!draft) {
        flash(
          'Import failed because the listing is no longer available. Refresh the marketplace and try again.'
        )
        return
      }
      if (draft.persisted === false) {
        flash(
          'Import could not be saved because browser storage is unavailable or full. Free space or leave private mode, then try again.'
        )
        return
      }
      if (draft.alreadyImported) {
        flash(`"${draft.name}" is already in My drafts. Open it from My drafts to continue.`)
        return
      }
      flash(
        draft.pendingCredentialFields.length > 0
          ? `Imported "${draft.name}". Complete ${draft.pendingCredentialFields.length} credential field(s) in My drafts before running it.`
          : `Imported "${draft.name}". Open it from My drafts to run it.`
      )
    } catch {
      setListings(loadListings())
      setUserVotes(loadUserVotes())
      setImportedIds(getImportedListingIds())
      setDraftCount(loadDrafts().length)
      flash(
        'Import failed because the stored listing could not be read. Refresh the marketplace and try again.'
      )
    }
  }

  const handleRate = (listingId, stars) => {
    const previous = userVotes[listingId] ?? null
    const outcome = rateAgent(listingId, stars)
    setListings(loadListings())
    setUserVotes(loadUserVotes())
    if (!outcome) {
      flash(
        'Rating was not saved because browser storage is unavailable or full. Free space or leave private mode, then try again.'
      )
      return
    }

    if (stars === null) {
      flash('Your rating was removed.')
    } else if (previous && previous !== stars) {
      flash(`Your rating changed from ${previous} to ${outcome.vote} stars.`)
    } else {
      flash(`Your ${outcome.vote}-star rating was saved.`)
    }
  }

  const requestWithdraw = (listing) => {
    const draftCount = loadDrafts().filter((draft) => draft.sourceListingId === listing.id).length
    setWithdrawTarget({ listing, draftCount })
  }

  const confirmWithdraw = () => {
    const { listing } = withdrawTarget
    setWithdrawTarget(null)
    const result = (() => {
      try {
        return withdrawListing(listing.id)
      } catch {
        return { persisted: false }
      }
    })()
    setListings(loadListings())
    setUserVotes(loadUserVotes())
    setImportedIds(getImportedListingIds())

    if (result && result.persisted === false) {
      flash(
        'Withdrawing failed because browser storage is unavailable or full. The listing is still there. Free space or leave private mode, then try again.'
      )
      return
    }
    // The card that held focus is gone, so land on the result count.
    countRef.current?.focus()
    if (!result) {
      flash(`"${listing.name}" was already gone from the marketplace.`)
      return
    }
    flash(
      result.draftCount > 0
        ? `Withdrew "${listing.name}". ${result.draftCount} imported draft${result.draftCount === 1 ? ' keeps' : 's keep'} working.`
        : `Withdrew "${listing.name}" from the marketplace.`
    )
  }

  const handlePublished = (listing) => {
    if (!listing || listing.persisted === false) {
      flash(
        'Publishing failed because browser storage is unavailable or full. Free space or leave private mode, then try again.'
      )
      return
    }
    setShowPublish(false)
    setListings(loadListings())
    setUserVotes(loadUserVotes())
    flash(`Published "${listing.name}" to the marketplace.`)
  }

  const inputClass = `h-8 px-3 border text-sm transition-all
    dark:bg-surface-card dark:border-border dark:text-text-primary dark:placeholder-text-muted
    bg-white border-gray-200 text-gray-900 placeholder-gray-400
    focus:outline-none focus:ring-2 focus:ring-zinc-500/40 focus:border-zinc-500`

  return (
    <div className="max-w-5xl mx-auto animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-zinc-500/10 flex items-center justify-center">
            <Store size={16} className="text-zinc-600 dark:text-zinc-300" />
          </div>
          <div>
            <h1 className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary">
              Agent Marketplace
            </h1>
            <p className="text-[11px] dark:text-text-muted text-gray-400">
              Publish your agents and import ones built by the community
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/marketplace/drafts"
            className="flex items-center gap-1.5 h-8 px-3 text-sm font-semibold border border-gray-200 text-gray-700 hover:bg-gray-100 dark:border-border dark:text-text-primary dark:hover:bg-surface-hover transition-all"
          >
            <PackageOpen size={14} aria-hidden="true" />
            My drafts ({draftCount})
          </Link>
          <button
            onClick={() => setShowPublish(true)}
            className="flex items-center gap-1.5 h-8 px-3 text-sm font-semibold bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 transition-all active:scale-[0.98]"
          >
            <UploadCloud size={14} />
            Publish to Marketplace
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 mb-5 flex-wrap">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 dark:text-text-muted text-gray-400"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, author, description, or tag..."
            aria-label="Search marketplace"
            aria-describedby="marketplace-search-help"
            className={`${inputClass} w-full pl-9`}
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
          className={inputClass}
        >
          <option value="">All categories</option>
          {MARKETPLACE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value)}
          aria-label="Sort listings"
          className={inputClass}
        >
          {MARKETPLACE_SORTS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <p
        id="marketplace-search-help"
        className="mb-4 text-[11px] dark:text-text-muted text-gray-400"
      >
        Search covers listing names, authors, descriptions, and tags.
      </p>

      {/* Notice */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="mb-4 p-3 border bg-zinc-500/10 border-zinc-500/20 animate-fade-in"
        >
          <p className="text-xs font-medium text-zinc-400">{notice}</p>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 mb-2 text-[11px] dark:text-text-muted text-gray-400">
        <p ref={countRef} tabIndex={-1} className="outline-none">
          {visible.length} of {listings.length} listing{listings.length === 1 ? '' : 's'}
        </p>
        <p aria-live="polite">Sorted by {activeSort.label.toLowerCase()}.</p>
      </div>

      {/* Grid */}
      {visible.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {visible.map((listing) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              onImport={handleImport}
              onRate={handleRate}
              onWithdraw={requestWithdraw}
              imported={importedIds.has(listing.id)}
              userVote={userVotes[listing.id] ?? null}
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-16">
          <Store size={28} className="mx-auto mb-3 dark:text-text-muted text-gray-300" />
          <p className="text-sm dark:text-text-secondary text-gray-500 mb-1">
            {listings.length === 0 ? 'The marketplace is empty.' : 'No agents match your filters.'}
          </p>
          <p className="text-xs dark:text-text-muted text-gray-400">
            {listings.length === 0
              ? 'Be the first to publish an agent for the community.'
              : 'Try a different search term or category.'}
          </p>
        </div>
      )}

      {withdrawTarget && (
        <WithdrawDialog
          listing={withdrawTarget.listing}
          draftCount={withdrawTarget.draftCount}
          onCancel={() => setWithdrawTarget(null)}
          onConfirm={confirmWithdraw}
        />
      )}

      {showPublish && (
        <PublishModal
          agents={agents}
          onClose={() => setShowPublish(false)}
          onPublished={handlePublished}
        />
      )}
    </div>
  )
}
