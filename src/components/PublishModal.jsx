import { useEffect, useRef, useState } from 'react'
import { ShieldCheck, UploadCloud, X } from 'lucide-react'
import { useDialogFocus } from '../hooks/useDialogFocus'
import { MARKETPLACE_CATEGORIES, createAgentSnapshot, publishAgent } from '../lib/marketplace'
import SearchableAgentSelect from './SearchableAgentSelect'

function formatRequirementList(items) {
  if (items.length < 2) return items[0] ?? ''
  if (items.length === 2) return `${items[0]} and ${items[1]}`
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
}

export default function PublishModal({ agents, onClose, onPublished }) {
  const [agentId, setAgentId] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [tags, setTags] = useState('')
  const [category, setCategory] = useState(MARKETPLACE_CATEGORIES[0])
  const [readme, setReadme] = useState('')
  const [author, setAuthor] = useState('')
  const [anonymous, setAnonymous] = useState(false)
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
            <SearchableAgentSelect
              agents={agents}
              value={agentId}
              onChange={setAgentId}
              id="publish-agent"
              label="Agent to publish"
              required
              autoFocus
            />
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
