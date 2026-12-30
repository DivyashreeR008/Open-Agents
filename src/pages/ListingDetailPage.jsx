import { Suspense, lazy, useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  Flag,
  ShieldAlert,
  Star,
  Tag,
} from 'lucide-react'
import EmptyState from '../components/layout/EmptyState'
import PageHeader from '../components/layout/PageHeader'
import ReportListingModal from '../components/ReportListingModal'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useFlashNotice } from '../lib/useFlashNotice'
import { stripCredentialFields } from '../lib/secretPolicy'
import {
  formatPublishedDate,
  getAverageRating,
  getImportNotice,
  getImportedListingIds,
  getListing,
  importAgent,
} from '../lib/marketplace'
import {
  getListingReport,
  getReportReasonLabel,
  submitListingReport,
} from '../lib/marketplaceReports'

const OutputMarkdown = lazy(() => import('../components/OutputMarkdown'))

const PROVIDER_LABELS = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
  any: 'Any',
}

const INPUT_TYPE_LABELS = {
  text: 'Text',
  textarea: 'Textarea',
  code: 'Code',
  select: 'Select',
  multiselect: 'Multi-select',
}

const README_HEADING_COMPONENTS = {
  h1: ({ children }) => <h2>{children}</h2>,
  h2: ({ children }) => <h3>{children}</h3>,
  h3: ({ children }) => <h4>{children}</h4>,
  h4: ({ children }) => <h5>{children}</h5>,
  h5: ({ children }) => <h6>{children}</h6>,
}

function getSafeMetadata(listing) {
  const config =
    listing?.config && typeof listing.config === 'object' && !Array.isArray(listing.config)
      ? listing.config
      : {}
  const snapshot =
    config.agentSnapshot &&
    typeof config.agentSnapshot === 'object' &&
    !Array.isArray(config.agentSnapshot)
      ? config.agentSnapshot
      : {}

  const pickString = (...values) => {
    for (const value of values) {
      if (typeof value === 'string' && value.trim()) return value.trim()
    }
    return ''
  }

  const baseAgentId = pickString(config.baseAgentId, snapshot.id)
  const provider = pickString(config.provider, snapshot.provider)
  const defaultProvider = pickString(snapshot.defaultProvider)
  const model = pickString(snapshot.model, config.model)
  const outputType = pickString(config.outputType, snapshot.outputType)
  const rawSystemPrompt = pickString(config.systemPrompt, snapshot.systemPrompt)
  const systemPrompt = rawSystemPrompt ? stripCredentialFields(rawSystemPrompt) : ''

  const inputs = Array.isArray(snapshot.inputs)
    ? snapshot.inputs
        .filter((input) => input && typeof input === 'object' && !Array.isArray(input))
        .map((input, index) => ({
          id: pickString(input.id) || `input_${index}`,
          label: pickString(input.label) || 'Untitled field',
          type: pickString(input.type),
          required: Boolean(input.required),
        }))
    : []

  const items = [
    provider && { label: 'Provider', value: PROVIDER_LABELS[provider] || provider },
    defaultProvider &&
      defaultProvider !== provider && {
        label: 'Default provider',
        value: PROVIDER_LABELS[defaultProvider] || defaultProvider,
      },
    model && { label: 'Model', value: model },
    outputType && { label: 'Output type', value: outputType },
    baseAgentId && { label: 'Base agent ID', value: baseAgentId },
  ].filter(Boolean)

  return { items, inputs, systemPrompt }
}

export default function ListingDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const loadedId = useRef(id)

  const [listing, setListing] = useState(() => getListing(id))
  const [imported, setImported] = useState(() => Boolean(id && getImportedListingIds().has(id)))
  const [userReport, setUserReport] = useState(() => (id ? getListingReport(id) : null))
  const [showReportModal, setShowReportModal] = useState(false)
  const [promptOpen, setPromptOpen] = useState(false)
  const { notice, flash } = useFlashNotice()
  const promptButtonId = useId()
  const promptPanelId = useId()

  useEffect(() => {
    if (loadedId.current === id) return
    loadedId.current = id
    setListing(getListing(id))
    setImported(Boolean(id && getImportedListingIds().has(id)))
    setUserReport(id ? getListingReport(id) : null)
    setShowReportModal(false)
    setPromptOpen(false)
  }, [id])

  useDocumentTitle(listing ? listing.name : 'Listing not found')

  const fromMarketplace = location.state?.fromMarketplace === true

  const backControl = fromMarketplace ? (
    <button
      type="button"
      onClick={() => navigate(-1)}
      className="mb-3 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-black focus-visible:outline-none focus-visible:underline dark:text-text-secondary dark:hover:text-white"
    >
      <ArrowLeft size={13} aria-hidden="true" />
      Back to marketplace
    </button>
  ) : (
    <Link
      to="/marketplace"
      className="mb-3 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-black focus-visible:outline-none focus-visible:underline dark:text-text-secondary dark:hover:text-white"
    >
      <ArrowLeft size={13} aria-hidden="true" />
      Back to marketplace
    </Link>
  )

  if (!listing) {
    return (
      <EmptyState
        title="Listing not found"
        description="This listing may have been removed or is not stored in this browser."
        action={
          <Link to="/marketplace" className="btn-primary">
            Back to marketplace
          </Link>
        }
      />
    )
  }

  const average = getAverageRating(listing)
  const ratingCount = listing.ratingCount ?? 0
  const publishedDate = formatPublishedDate(listing.publishedAt) || 'date unknown'
  const hasReadme = typeof listing.readme === 'string' && listing.readme.trim().length > 0
  const sanitizedFields = Array.isArray(listing.sanitizedFields) ? listing.sanitizedFields : []
  const { items: metadataItems, inputs, systemPrompt } = getSafeMetadata(listing)

  const handleImport = () => {
    try {
      const draft = importAgent(listing.id)
      setListing(getListing(listing.id))
      setImported(getImportedListingIds().has(listing.id))
      flash(getImportNotice(draft))
    } catch {
      setListing(getListing(listing.id))
      setImported(getImportedListingIds().has(listing.id))
      flash(
        'Import failed because the stored listing could not be read. Refresh the marketplace and try again.'
      )
    }
  }

  const handleSubmitReport = (payload) => {
    const result = submitListingReport(listing.id, payload)
    setListing(getListing(listing.id))
    setUserReport(getListingReport(listing.id))

    if (!result.ok) {
      return result
    }

    setShowReportModal(false)
    if (result.alreadyReported) {
      flash(`You already reported "${listing.name}". Repeat reports are not counted again.`)
    } else {
      flash(
        `Report submitted for "${listing.name}" (${getReportReasonLabel(result.report.reason)}). Thank you for flagging this listing.`
      )
    }
    return result
  }

  return (
    <div className="max-w-4xl mx-auto animate-fade-in">
      {backControl}

      <PageHeader
        eyebrow={listing.category}
        title={listing.name}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleImport}
              disabled={imported}
              className="flex items-center gap-1.5 h-8 px-3 text-xs font-semibold transition-colors bg-black text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200 disabled:cursor-default disabled:opacity-60"
            >
              {imported ? (
                <Check size={13} aria-hidden="true" />
              ) : (
                <Download size={13} aria-hidden="true" />
              )}
              {imported ? 'Imported' : 'Import'}
            </button>
            {imported && (
              <Link
                to="/marketplace/drafts"
                className="flex items-center h-8 px-3 text-xs font-semibold border border-gray-200 text-gray-700 hover:bg-gray-100 dark:border-border dark:text-text-primary dark:hover:bg-surface-hover"
              >
                View draft
              </Link>
            )}
            <button
              type="button"
              onClick={() => setShowReportModal(true)}
              aria-label={
                userReport
                  ? `Reported ${listing.name}: ${getReportReasonLabel(userReport.reason)}`
                  : `Report ${listing.name}`
              }
              className={`flex items-center gap-1.5 h-8 px-3 text-xs font-semibold border transition-colors ${
                userReport
                  ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200 dark:hover:bg-amber-900/40'
                  : 'border-gray-200 text-gray-700 hover:bg-gray-100 dark:border-border dark:text-text-secondary dark:hover:bg-surface-hover dark:hover:text-white'
              }`}
            >
              <Flag size={13} aria-hidden="true" />
              {userReport ? 'Reported' : 'Report'}
            </button>
          </div>
        }
      >
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-text-secondary">
          <span className="[overflow-wrap:anywhere]">by {listing.author}</span>
          <span>Published {publishedDate}</span>
          <span className="inline-flex items-center gap-1">
            <Star size={12} aria-hidden="true" className="text-zinc-400" />
            {average > 0 ? `${average.toFixed(1)} (${ratingCount})` : 'No ratings'}
          </span>
          <span>
            {listing.importCount} import{listing.importCount === 1 ? '' : 's'}
          </span>
          {(listing.reportCount ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
              <Flag size={11} aria-hidden="true" />
              {listing.reportCount} report{listing.reportCount === 1 ? '' : 's'}
            </span>
          )}
        </div>
      </PageHeader>

      {notice && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="mb-5 p-3 border bg-zinc-500/10 border-zinc-500/20 animate-fade-in"
        >
          <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">{notice}</p>
        </div>
      )}

      {listing.description && (
        <p className="mb-5 text-sm leading-relaxed text-gray-700 dark:text-text-secondary whitespace-pre-wrap [overflow-wrap:anywhere]">
          {listing.description}
        </p>
      )}

      {(listing.tags || []).length > 0 && (
        <div className="mb-5 flex flex-wrap gap-1.5" aria-label="Listing tags">
          {listing.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] bg-gray-100 text-gray-700 dark:bg-surface-hover dark:text-text-secondary"
            >
              <Tag size={10} aria-hidden="true" />
              {tag}
            </span>
          ))}
        </div>
      )}

      {sanitizedFields.length > 0 && (
        <section
          aria-labelledby="listing-credentials-heading"
          className="mb-5 border border-amber-300 bg-amber-50/70 p-4 dark:border-amber-800 dark:bg-amber-950/20"
        >
          <h2
            id="listing-credentials-heading"
            className="flex items-center gap-1.5 text-xs font-semibold text-amber-950 dark:text-amber-200"
          >
            <ShieldAlert size={14} aria-hidden="true" />
            Credential fields required
          </h2>
          <p className="mt-1 text-xs text-amber-900 dark:text-amber-100/90">
            The publisher&apos;s values were removed before listing. Supply your own values in My
            drafts before running this agent.
          </p>
          <ul className="mt-2.5 flex flex-wrap gap-1.5">
            {sanitizedFields.map((field) => (
              <li
                key={field}
                className="border border-amber-300 bg-white px-2 py-0.5 font-mono text-[11px] text-amber-950 dark:border-amber-800 dark:bg-surface-card dark:text-amber-200"
              >
                {field}
              </li>
            ))}
          </ul>
        </section>
      )}

      {hasReadme && (
        <section
          aria-labelledby="listing-readme-heading"
          className="mb-5 border border-gray-200 bg-white p-4 dark:border-border dark:bg-surface-card"
        >
          <h2
            id="listing-readme-heading"
            className="eyebrow mb-3 text-gray-500 dark:text-text-muted"
          >
            README
          </h2>
          <div className="output-markdown text-sm text-gray-800 dark:text-text-primary [overflow-wrap:anywhere]">
            <Suspense
              fallback={
                <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
                  {listing.readme}
                </p>
              }
            >
              <OutputMarkdown components={README_HEADING_COMPONENTS}>
                {listing.readme}
              </OutputMarkdown>
            </Suspense>
          </div>
        </section>
      )}

      {(metadataItems.length > 0 || inputs.length > 0) && (
        <section
          aria-labelledby="listing-metadata-heading"
          className="mb-5 border border-gray-200 bg-white p-4 dark:border-border dark:bg-surface-card"
        >
          <h2
            id="listing-metadata-heading"
            className="eyebrow mb-3 text-gray-500 dark:text-text-muted"
          >
            Configuration summary
          </h2>
          {metadataItems.length > 0 && (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {metadataItems.map((item) => (
                <div key={item.label} className="min-w-0">
                  <dt className="text-[11px] text-gray-500 dark:text-text-muted">{item.label}</dt>
                  <dd className="mt-0.5 text-xs font-medium text-gray-900 dark:text-text-primary [overflow-wrap:anywhere]">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {inputs.length > 0 && (
            <div
              className={
                metadataItems.length > 0
                  ? 'mt-4 border-t border-gray-100 pt-3 dark:border-border'
                  : ''
              }
            >
              <p className="mb-2 text-[11px] font-medium text-gray-500 dark:text-text-muted">
                Input fields ({inputs.length})
              </p>
              <ul className="space-y-1.5">
                {inputs.map((input) => (
                  <li
                    key={input.id}
                    className="flex items-center justify-between gap-2 border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs dark:border-border dark:bg-surface-input"
                  >
                    <span className="min-w-0 flex-1 text-gray-800 dark:text-text-primary [overflow-wrap:anywhere]">
                      {input.label}
                      {input.required && (
                        <>
                          <span aria-hidden="true" className="ml-1 text-zinc-900 dark:text-white">
                            *
                          </span>
                          <span className="sr-only">Required</span>
                        </>
                      )}
                    </span>
                    {input.type && (
                      <span className="shrink-0 px-1.5 py-0.5 text-[10px] font-medium bg-gray-100 text-gray-600 dark:bg-surface-hover dark:text-text-secondary">
                        {INPUT_TYPE_LABELS[input.type] || input.type}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {systemPrompt && (
        <section className="mb-5 border border-gray-200 bg-white dark:border-border dark:bg-surface-card">
          <button
            type="button"
            id={promptButtonId}
            aria-expanded={promptOpen}
            aria-controls={promptPanelId}
            onClick={() => setPromptOpen((open) => !open)}
            className="flex w-full items-center justify-between px-4 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 focus-visible:ring-inset"
          >
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-text-primary">
              <FileCode2
                size={14}
                aria-hidden="true"
                className="text-zinc-500 dark:text-zinc-400"
              />
              System Prompt
            </span>
            {promptOpen ? (
              <ChevronDown
                size={14}
                aria-hidden="true"
                className="text-zinc-500 dark:text-zinc-400"
              />
            ) : (
              <ChevronRight
                size={14}
                aria-hidden="true"
                className="text-zinc-500 dark:text-zinc-400"
              />
            )}
          </button>
          {promptOpen && (
            <div
              id={promptPanelId}
              role="region"
              aria-labelledby={promptButtonId}
              className="border-t border-gray-200 px-4 py-3 dark:border-border"
            >
              <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-gray-700 dark:text-text-secondary [overflow-wrap:anywhere]">
                {systemPrompt}
              </pre>
            </div>
          )}
        </section>
      )}

      {showReportModal && (
        <ReportListingModal
          listing={listing}
          existingReport={userReport}
          onClose={() => setShowReportModal(false)}
          onSubmit={handleSubmitReport}
        />
      )}
    </div>
  )
}
