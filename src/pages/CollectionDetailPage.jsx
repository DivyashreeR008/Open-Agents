import { buildAgentNameContext } from '../lib/agentNameContext'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, FolderPlus, Trash2, X } from 'lucide-react'
import AgentCard from '../components/AgentCard'
import CollectionAgentPicker from '../components/collections/CollectionAgentPicker'
import ConfirmDialog from '../components/ConfirmDialog'
import { useAgents } from '../lib/useAgents'
import { getCollectionSize } from '../lib/collectionSize'
import { MAX_AGENTS_PER_COLLECTION, useCollections } from '../lib/useCollections'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useTimedState } from '../lib/useTimedState'
import PageHeader from '../components/layout/PageHeader'
import SectionHeader from '../components/layout/SectionHeader'
import EmptyState from '../components/layout/EmptyState'

export default function CollectionDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  const { getCollectionById, deleteCollection, addAgentToCollection, removeAgentFromCollection } =
    useCollections()
  const { agents, loading, error } = useAgents()
  const nameContexts = useMemo(() => buildAgentNameContext(agents), [agents])

  const collection = getCollectionById(id)
  const [removalNotice, setRemovalNotice] = useTimedState(null)

  useDocumentTitle(collection ? `${collection.name} Collection` : 'Collection not found')

  const agentById = useMemo(() => new Map(agents.map((agent) => [agent.id, agent])), [agents])
  const collectionSize = useMemo(
    () => getCollectionSize(collection, agentById),
    [agentById, collection]
  )

  if (!collection) {
    return (
      <EmptyState
        title="Collection not found"
        description="This collection may have been deleted."
        action={
          <Link to="/collections" className="btn-primary">
            Back to collections
          </Link>
        }
      />
    )
  }

  if (loading) {
    return (
      <EmptyState
        title="Loading agents"
        description="Preparing the agent list for this collection."
      />
    )
  }

  if (error) {
    return (
      <EmptyState
        title="Unable to load agents"
        description="Refresh the page and try opening this collection again."
      />
    )
  }

  const {
    storedCount,
    runnableCount,
    unavailableCount,
    runnableAgents: collectionAgents,
    unavailableIds,
  } = collectionSize

  const handleDelete = () => {
    const result = deleteCollection(collection.id)

    if (result?.ok === false) {
      setConfirmingDelete(false)
      setDeleteError(result.error || `Unable to delete "${collection.name}".`)
      return
    }

    setDeleteError('')
    setConfirmingDelete(false)
    navigate('/collections')
  }

  const deleteDescription =
    storedCount === 0
      ? `"${collection.name}" will be removed. The agents themselves stay available in All Agents. This cannot be undone.`
      : `"${collection.name}" will be removed. Its ${storedCount} saved ${
          storedCount === 1 ? 'agent stays' : 'agents stay'
        } available in All Agents. This cannot be undone.`

  const handleAddAgent = (agentId) => {
    return addAgentToCollection(collection.id, agentId)
  }

  const handleRemoveAgent = (agentId) => {
    return removeAgentFromCollection(collection.id, agentId)
  }

  const handleRemoveFromCard = (agent) => {
    const result = removeAgentFromCollection(collection.id, agent.id)

    if (!result?.ok) {
      setRemovalNotice(
        {
          tone: 'error',
          message: result?.error || `Unable to remove ${agent.name} from this collection.`,
        },
        10000
      )
      return
    }

    setRemovalNotice(
      {
        tone: 'success',
        message: `Removed ${agent.name} from ${collection.name}.`,
        removedAgentId: agent.id,
        removedAgentName: agent.name,
      },
      10000
    )
  }

  const handleUndoRemove = () => {
    if (!removalNotice?.removedAgentId) return

    const result = addAgentToCollection(collection.id, removalNotice.removedAgentId)

    if (!result?.ok) {
      setRemovalNotice(
        {
          tone: 'error',
          message: result?.error || `Could not restore ${removalNotice.removedAgentName}.`,
        },
        10000
      )
      return
    }

    setRemovalNotice(
      {
        tone: 'success',
        message: `Restored ${removalNotice.removedAgentName} to ${collection.name}.`,
      },
      4000
    )
  }

  return (
    <div className="animate-fade-in">
      <Link
        to="/collections"
        className="mb-2 inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-400 transition-colors hover:text-black dark:hover:text-white dark:text-text-muted"
      >
        <ArrowLeft size={12} aria-hidden="true" />
        Collections
      </Link>

      <PageHeader
        eyebrow="Agent collection"
        title={collection.name}
        meta={`${storedCount} / ${MAX_AGENTS_PER_COLLECTION}`}
        description={
          unavailableCount > 0
            ? `${runnableCount} runnable · ${unavailableCount} unavailable`
            : 'runnable agents (stored IDs count toward capacity)'
        }
        actions={
          <button
            onClick={() => {
              setDeleteError('')
              setConfirmingDelete(true)
            }}
            className="btn-ghost hover:text-black dark:hover:text-white"
            aria-haspopup="dialog"
          >
            <Trash2 size={14} aria-hidden="true" />
            Delete
          </button>
        }
      />

      {unavailableCount > 0 && (
        <section
          aria-labelledby="collection-unavailable-heading"
          className="mb-4 border border-zinc-300 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-800 dark:border-border dark:bg-surface-input dark:text-text-secondary"
        >
          <h2
            id="collection-unavailable-heading"
            className="text-[13px] font-semibold text-zinc-900 dark:text-text-primary"
          >
            {unavailableCount} unavailable saved {unavailableCount === 1 ? 'ID' : 'IDs'} still{' '}
            {unavailableCount === 1 ? 'counts' : 'count'} toward capacity
          </h2>
          <p className="mt-1 text-xs leading-relaxed">
            {unavailableCount === 1 ? 'This ID no longer matches' : 'These IDs no longer match'} an
            agent in the catalogue, so {unavailableCount === 1 ? 'it cannot' : 'they cannot'} run.
            Saved IDs count toward the {MAX_AGENTS_PER_COLLECTION}-agent capacity, so {storedCount}{' '}
            / {MAX_AGENTS_PER_COLLECTION} slots are used and {runnableCount}{' '}
            {runnableCount === 1 ? 'agent is' : 'agents are'} runnable.
          </p>
          <ul aria-label="Unavailable saved agent IDs" className="mt-2 flex flex-wrap gap-1.5">
            {unavailableIds.map((agentId) => (
              <li
                key={agentId}
                className="border border-zinc-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-zinc-700 dark:border-border dark:bg-surface-card dark:text-text-secondary"
              >
                {agentId}
              </li>
            ))}
          </ul>
        </section>
      )}

      {deleteError && (
        <div
          role="alert"
          className="mb-3 flex flex-wrap items-center justify-between gap-3 border border-zinc-400 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-500 dark:bg-surface-card dark:text-text-primary"
        >
          <span>{deleteError}</span>
          <button
            type="button"
            onClick={() => setDeleteError('')}
            className="shrink-0 border-b border-current font-semibold transition-colors hover:text-black dark:hover:text-zinc-200"
          >
            Dismiss
          </button>
        </div>
      )}

      {removalNotice && (
        <div
          className={`mb-3 flex flex-wrap items-center justify-between gap-3 border bg-white px-3 py-2 text-sm dark:bg-surface-card ${
            removalNotice.tone === 'error'
              ? 'border-zinc-400 text-zinc-900 dark:border-zinc-500 dark:text-text-primary'
              : 'border-zinc-200 text-zinc-700 dark:border-border dark:text-text-secondary'
          }`}
        >
          <span role="status" aria-live="polite" aria-atomic="true">
            {removalNotice.message}
          </span>
          {removalNotice.removedAgentId && (
            <button
              type="button"
              onClick={handleUndoRemove}
              aria-label={`Undo removal of ${removalNotice.removedAgentName}`}
              className="shrink-0 border-b border-current font-semibold text-zinc-900 transition-colors hover:text-black dark:text-white dark:hover:text-zinc-200"
            >
              Undo
            </button>
          )}
        </div>
      )}

      <section>
        <SectionHeader
          title="Agents in this collection"
          count={`${storedCount} / ${MAX_AGENTS_PER_COLLECTION}`}
        />

        {runnableCount === 0 ? (
          <EmptyState
            icon={FolderPlus}
            title={
              unavailableCount > 0
                ? 'No runnable agents in this collection'
                : 'No agents in this collection yet'
            }
            description={
              unavailableCount > 0
                ? 'The saved IDs above no longer match catalogue agents. Use the checklist below to add agents to this collection.'
                : 'Use the checklist below to add agents to this collection.'
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-2.5 pt-1.5 sm:grid-cols-2 xl:grid-cols-3">
            {collectionAgents.map((agent) => (
              <div key={agent.id} className="relative">
                <AgentCard agent={agent} nameContext={nameContexts.get(agent.id)} />

                <button
                  onClick={() => handleRemoveFromCard(agent)}
                  aria-label={`Remove ${agent.name} from collection`}
                  title="Remove from collection"
                  className="absolute -right-1 -top-1 z-10 inline-flex h-5 w-5 items-center justify-center border border-zinc-200 bg-white text-zinc-400 transition-colors hover:border-zinc-400 hover:text-black dark:hover:text-white dark:border-border dark:bg-surface-card"
                >
                  <X size={11} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <CollectionAgentPicker
        collection={collection}
        agents={agents}
        onAddAgent={handleAddAgent}
        onRemoveAgent={handleRemoveAgent}
        maxAgents={MAX_AGENTS_PER_COLLECTION}
      />

      {confirmingDelete && (
        <ConfirmDialog
          title="Delete collection?"
          description={deleteDescription}
          confirmLabel="Delete collection"
          onConfirm={handleDelete}
          onClose={() => setConfirmingDelete(false)}
        />
      )}
    </div>
  )
}
