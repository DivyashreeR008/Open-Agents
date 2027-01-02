import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Store,
  Search,
  Star,
  Download,
  UploadCloud,
  Check,
  Tag,
  PackageOpen,
  Flag,
} from 'lucide-react'
import { useAgents } from '../lib/useAgents'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { useFlashNotice } from '../lib/useFlashNotice'
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_SORTS,
  loadListings,
  importAgent,
  loadDrafts,
  getImportedListingIds,
  rateAgent,
  loadUserVotes,
  getAverageRating,
  filterListings,
  sortListings,
} from '../lib/marketplace'
import ReportListingModal from '../components/ReportListingModal'
import { getReportReasonLabel, loadReports, submitListingReport } from '../lib/marketplaceReports'

const PublishModal = lazy(() => import('../components/PublishModal'))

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

function ListingCard({ listing, onImport, onRate, onReport, imported, userVote, userReport }) {
  return (
    <div className="min-w-0 border p-4 flex flex-col gap-2.5 transition-colors dark:bg-surface-card dark:border-border dark:hover:border-zinc-400 bg-white border-gray-200 hover:border-zinc-400">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3
            title={listing.name}
            className="text-sm font-semibold dark:text-text-primary text-gray-900 truncate"
          >
            {listing.name}
          </h3>
          <p
            title={listing.author}
            className="truncate text-[11px] dark:text-text-muted text-gray-400"
          >
            by {listing.author}
          </p>
          <p className="text-[10px] dark:text-text-muted text-gray-400">
            Published {formatPublishedDate(listing.publishedAt) || 'date unknown'}
          </p>
        </div>
        <span
          title={listing.category}
          className="max-w-full truncate flex-shrink-0 px-2 py-0.5 text-[10px] font-medium bg-zinc-500/10 text-zinc-900 dark:text-white"
        >
          {listing.category}
        </span>
      </div>

      <p className="text-xs dark:text-text-secondary text-gray-600 line-clamp-2 [overflow-wrap:anywhere]">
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

      {(listing.reportCount ?? 0) > 0 && (
        <p className="flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
          <Flag size={10} aria-hidden="true" />
          <span>
            {listing.reportCount} report{listing.reportCount === 1 ? '' : 's'}
          </span>
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 mt-auto pt-1">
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
            onClick={() => onReport(listing)}
            aria-label={
              userReport
                ? `Reported ${listing.name}: ${getReportReasonLabel(userReport.reason)}`
                : `Report ${listing.name}`
            }
            title={
              userReport
                ? `Reported: ${getReportReasonLabel(userReport.reason)}`
                : `Report a concern about ${listing.name}`
            }
            className={`flex items-center gap-1 px-2 py-1 text-[11px] font-semibold transition-colors ${
              userReport
                ? 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200 dark:hover:bg-amber-900/40'
                : 'text-zinc-600 hover:bg-zinc-500/10 hover:text-zinc-900 dark:text-text-secondary dark:hover:text-white'
            }`}
          >
            <Flag size={11} aria-hidden="true" />
            {userReport ? 'Reported' : 'Report'}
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
  const [userReports, setUserReports] = useState(loadReports)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [sortOrder, setSortOrder] = useState('newest')
  const [showPublish, setShowPublish] = useState(false)
  const [reportingListing, setReportingListing] = useState(null)
  const [importedIds, setImportedIds] = useState(getImportedListingIds)
  const [draftCount, setDraftCount] = useState(() => loadDrafts().length)
  const { notice, flash } = useFlashNotice()

  useEffect(() => {
    setListings(loadListings())
    setUserVotes(loadUserVotes())
    setUserReports(loadReports())
  }, [])

  const searchMatchedListings = useMemo(
    () => filterListings(listings, { search, category: '' }),
    [listings, search]
  )

  const marketplaceCategoryCounts = useMemo(() => {
    const counts = {}
    searchMatchedListings.forEach((listing) => {
      if (listing.category) {
        counts[listing.category] = (counts[listing.category] || 0) + 1
      }
    })
    return counts
  }, [searchMatchedListings])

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

  const handleSubmitReport = (payload) => {
    if (!reportingListing) return { ok: false, error: 'A listing is required.' }
    const target = reportingListing
    const result = submitListingReport(target.id, payload)
    setListings(loadListings())
    setUserReports(loadReports())

    if (!result.ok) {
      return result
    }

    setReportingListing(null)
    if (result.alreadyReported) {
      flash(`You already reported "${target.name}". Repeat reports are not counted again.`)
    } else {
      flash(
        `Report submitted for "${target.name}" (${getReportReasonLabel(result.report.reason)}). Thank you for flagging this listing.`
      )
    }
    return result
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
          <option value="">All categories ({searchMatchedListings.length})</option>
          {MARKETPLACE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c} ({marketplaceCategoryCounts[c] || 0})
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
        <p>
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
              onReport={setReportingListing}
              imported={importedIds.has(listing.id)}
              userVote={userVotes[listing.id] ?? null}
              userReport={userReports[listing.id] ?? null}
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

      {showPublish && (
        <Suspense fallback={null}>
          <PublishModal
            agents={agents}
            onClose={() => setShowPublish(false)}
            onPublished={handlePublished}
          />
        </Suspense>
      )}

      {reportingListing && (
        <ReportListingModal
          listing={reportingListing}
          existingReport={userReports[reportingListing.id] ?? null}
          onClose={() => setReportingListing(null)}
          onSubmit={handleSubmitReport}
        />
      )}
    </div>
  )
}
