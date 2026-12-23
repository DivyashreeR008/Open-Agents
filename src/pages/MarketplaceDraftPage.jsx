import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Flag, Trash2 } from 'lucide-react'
import AgentRunner from '../components/AgentRunner'
import EmptyState from '../components/layout/EmptyState'
import PageHeader from '../components/layout/PageHeader'
import ReportListingModal from '../components/ReportListingModal'
import { useAgents } from '../lib/useAgents'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { buildDraftAgent, getDraft, getMissingDraftFields, removeDraft } from '../lib/marketplace'
import {
  getListingReport,
  getReportReasonLabel,
  submitListingReport,
} from '../lib/marketplaceReports'

const BLOCKED_PATH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype'])

function splitPath(path) {
  return path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean)
}

function setConfigValue(target, path, value) {
  const parts = splitPath(path)
  let cursor = target

  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i]
    if (BLOCKED_PATH_SEGMENTS.has(key)) return target
    if (!cursor[key] || typeof cursor[key] !== 'object') {
      cursor[key] = /^\d+$/.test(parts[i + 1]) ? [] : {}
    }
    cursor = cursor[key]
  }

  const last = parts[parts.length - 1]
  if (!BLOCKED_PATH_SEGMENTS.has(last)) cursor[last] = value
  return target
}

function applyFieldValues(draft, values) {
  const config = JSON.parse(JSON.stringify(draft.config ?? {}))

  for (const field of draft.pendingCredentialFields ?? []) {
    const value = values[field]
    if (typeof value === 'string' && value.trim()) {
      setConfigValue(config, field, value)
    }
  }

  return { ...draft, config }
}

export default function MarketplaceDraftPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { agents, loading } = useAgents()

  const [draft, setDraft] = useState(() => getDraft(id))
  const loadedId = useRef(id)
  // Credential values live in memory only. They are never written to storage,
  // so they have to be entered again after a reload.
  const [values, setValues] = useState({})
  const [removeError, setRemoveError] = useState('')
  const [existingReport, setExistingReport] = useState(() =>
    draft?.sourceListingId ? getListingReport(draft.sourceListingId) : null
  )
  const [showReportModal, setShowReportModal] = useState(false)
  const [reportNotice, setReportNotice] = useState('')

  useEffect(() => {
    if (loadedId.current === id) return
    loadedId.current = id
    const nextDraft = getDraft(id)
    setDraft(nextDraft)
    setValues({})
    setRemoveError('')
    setShowReportModal(false)
    setReportNotice('')
    setExistingReport(
      nextDraft?.sourceListingId ? getListingReport(nextDraft.sourceListingId) : null
    )
  }, [id])

  useDocumentTitle(draft ? draft.name : 'Draft not found')

  const draftAgent = useMemo(
    () => (draft ? buildDraftAgent(applyFieldValues(draft, values), agents) : null),
    [draft, agents, values]
  )
  const missing = draft ? getMissingDraftFields(draft, values) : []

  if (!draft) {
    return (
      <EmptyState
        title="Draft not found"
        description="This draft may have been removed."
        action={
          <Link to="/marketplace/drafts" className="btn-primary">
            Back to drafts
          </Link>
        }
      />
    )
  }

  const handleRemove = () => {
    try {
      if (removeDraft(draft.id) === false) {
        setRemoveError('The draft could not be removed. Reload the page and try again.')
        return
      }
    } catch {
      setRemoveError('The draft could not be removed. Reload the page and try again.')
      return
    }

    navigate('/marketplace/drafts')
  }

  const handleSubmitReport = (payload) => {
    if (!draft.sourceListingId) return { ok: false, error: 'Source listing is unavailable.' }
    const result = submitListingReport(draft.sourceListingId, payload, { requireListing: false })
    if (!result.ok) {
      return result
    }

    setExistingReport(result.report)
    setShowReportModal(false)
    setReportNotice(
      result.alreadyReported
        ? 'You already reported this listing. Repeat reports are not counted again.'
        : `Report submitted (${getReportReasonLabel(result.report.reason)}). Thank you for flagging this listing.`
    )
    return result
  }

  return (
    <div className="animate-fade-in">
      <Link
        to="/marketplace/drafts"
        className="mb-3 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-black dark:text-text-secondary dark:hover:text-white"
      >
        <ArrowLeft size={13} aria-hidden="true" />
        All drafts
      </Link>

      <PageHeader
        title={draft.name}
        description={draft.description || undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {draft.sourceListingId && (
              <button
                type="button"
                onClick={() => setShowReportModal(true)}
                className="btn-secondary"
              >
                <Flag size={14} aria-hidden="true" />
                {existingReport ? 'Reported' : 'Report listing'}
              </button>
            )}
            <button onClick={handleRemove} className="btn-secondary">
              <Trash2 size={14} aria-hidden="true" />
              Remove draft
            </button>
          </div>
        }
      />

      {reportNotice && (
        <div
          role="status"
          aria-live="polite"
          className="mb-5 border border-zinc-300 bg-zinc-50 p-3 text-sm text-zinc-700 dark:border-border dark:bg-surface-card dark:text-text-secondary"
        >
          {reportNotice}
        </div>
      )}

      {removeError && (
        <p
          role="alert"
          className="mb-5 border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          {removeError}
        </p>
      )}

      {draft.pendingCredentialFields.length > 0 && (
        <section
          aria-labelledby="draft-fields-heading"
          className="mb-5 border border-zinc-200 p-4 dark:border-border"
        >
          <h2
            id="draft-fields-heading"
            className="text-[13px] font-semibold text-zinc-900 dark:text-text-primary"
          >
            Fields to complete
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-text-secondary">
            The publisher's values were removed. Enter your own to run this agent. They are kept in
            this tab only and are not saved.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {draft.pendingCredentialFields.map((field) => (
              <label
                key={field}
                className="block text-xs font-medium text-zinc-700 dark:text-text-secondary"
              >
                {field}
                <input
                  type="password"
                  autoComplete="off"
                  value={values[field] ?? ''}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field]: e.target.value }))}
                  className="mt-1 h-8 w-full border border-zinc-200 bg-white px-3 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-border dark:bg-surface-card dark:text-text-primary"
                />
              </label>
            ))}
          </div>
        </section>
      )}

      {loading ? null : !draftAgent ? (
        <EmptyState
          title="This draft cannot run"
          description="The agent it was built from is no longer in the catalogue, and this listing does not include a runnable snapshot. You can still remove the draft."
        />
      ) : missing.length > 0 ? (
        <p
          role="status"
          className="border border-dashed border-zinc-300 p-4 text-xs text-zinc-500 dark:border-border-light dark:text-text-secondary"
        >
          Complete {missing.length} more field{missing.length === 1 ? '' : 's'} above to unlock the
          runner.
        </p>
      ) : (
        <AgentRunner key={draft.id} agent={draftAgent} />
      )}

      {showReportModal && draft.sourceListingId && (
        <ReportListingModal
          listing={{ id: draft.sourceListingId, name: draft.name }}
          existingReport={existingReport}
          onClose={() => setShowReportModal(false)}
          onSubmit={handleSubmitReport}
        />
      )}
    </div>
  )
}
