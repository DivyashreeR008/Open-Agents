import { useId, useRef, useState } from 'react'
import { CheckCircle2, Flag, X } from 'lucide-react'
import { useDialogFocus } from '../hooks/useDialogFocus'
import {
  MARKETPLACE_REPORT_REASONS,
  MAX_REPORT_DETAILS_LENGTH,
  getReportReasonLabel,
} from '../lib/marketplaceReports'

const reportedDateFormatter = new Intl.DateTimeFormat('en', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

function formatReportedDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : reportedDateFormatter.format(date)
}

export default function ReportListingModal({ listing, existingReport = null, onClose, onSubmit }) {
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [error, setError] = useState('')
  const panelRef = useRef(null)
  const titleId = useId()
  const descriptionId = useId()
  const detailsId = useId()
  const reasonGroupId = useId()

  useDialogFocus(panelRef, { onClose })

  const isOther = reason === 'other'
  const canSubmit = Boolean(reason) && (!isOther || details.trim().length > 0)

  const handleSubmit = (event) => {
    event.preventDefault()
    if (!reason) {
      setError('Choose a reason for your report.')
      return
    }
    if (isOther && !details.trim()) {
      setError('Please add a short note describing your concern.')
      return
    }

    const result = onSubmit({ reason, details })
    if (!result?.ok) {
      setError(result?.error || 'Could not submit report. Please try again.')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto border border-gray-200 bg-white p-5 dark:border-border dark:bg-surface"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-text-primary"
            >
              {existingReport ? (
                <CheckCircle2
                  size={15}
                  className="shrink-0 text-zinc-600 dark:text-zinc-300"
                  aria-hidden="true"
                />
              ) : (
                <Flag
                  size={15}
                  className="shrink-0 text-zinc-600 dark:text-zinc-300"
                  aria-hidden="true"
                />
              )}
              <span>{existingReport ? 'Report recorded' : 'Report listing'}</span>
            </h2>
            <p
              id={descriptionId}
              className="mt-1 text-xs text-gray-500 dark:text-text-secondary [overflow-wrap:anywhere]"
            >
              {existingReport
                ? `You have already reported "${listing.name}".`
                : `Flag "${listing.name}" for review. Reports track broken, misleading, or misattributed listings separately from star ratings.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 hover:bg-gray-100 dark:hover:bg-surface-hover"
          >
            <X size={15} className="text-gray-500 dark:text-text-secondary" />
          </button>
        </div>

        {existingReport ? (
          <div className="space-y-4">
            <div className="border border-gray-200 bg-gray-50 p-3.5 text-xs dark:border-border dark:bg-surface-card">
              <p className="font-semibold text-gray-900 dark:text-text-primary">
                Reason: {getReportReasonLabel(existingReport.reason)}
              </p>
              {formatReportedDate(existingReport.reportedAt) && (
                <p className="mt-1 text-[11px] text-gray-500 dark:text-text-muted">
                  Reported on {formatReportedDate(existingReport.reportedAt)}
                </p>
              )}
              {existingReport.details && (
                <p className="mt-2 whitespace-pre-wrap text-gray-700 dark:text-text-secondary [overflow-wrap:anywhere]">
                  {existingReport.details}
                </p>
              )}
              <p className="mt-2.5 border-t border-gray-200 pt-2.5 text-[11px] text-gray-600 dark:border-border dark:text-text-secondary">
                Repeat reports from the same browser are not counted again.
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                data-autofocus
                onClick={onClose}
                className="h-8 bg-black px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <fieldset>
              <legend className="mb-2 block text-xs font-medium text-gray-700 dark:text-text-secondary">
                Reason for report <span className="text-zinc-400">*</span>
              </legend>
              <div className="space-y-1.5">
                {MARKETPLACE_REPORT_REASONS.map((item, index) => {
                  const radioId = `${reasonGroupId}-${item.id}`
                  const selected = reason === item.id
                  return (
                    <label
                      key={item.id}
                      htmlFor={radioId}
                      className={`flex cursor-pointer items-start gap-2.5 border p-2.5 text-xs transition-colors ${
                        selected
                          ? 'border-zinc-900 bg-zinc-50 dark:border-zinc-300 dark:bg-surface-hover'
                          : 'border-gray-200 bg-white hover:border-zinc-400 dark:border-border dark:bg-surface-card dark:hover:border-zinc-500'
                      }`}
                    >
                      <input
                        id={radioId}
                        type="radio"
                        name="report-reason"
                        value={item.id}
                        checked={selected}
                        data-autofocus={index === 0 ? true : undefined}
                        onChange={() => {
                          setReason(item.id)
                          if (error) setError('')
                        }}
                        className="mt-0.5 shrink-0"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-gray-900 dark:text-text-primary">
                          {item.label}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-gray-500 dark:text-text-muted">
                          {item.description}
                        </span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <div>
              <label
                htmlFor={detailsId}
                className="mb-1 block text-xs font-medium text-gray-700 dark:text-text-secondary"
              >
                Additional details{' '}
                <span className="font-normal text-gray-400 dark:text-text-muted">
                  {isOther ? '(required)' : '(optional)'}
                </span>
              </label>
              <textarea
                id={detailsId}
                value={details}
                onChange={(event) => {
                  setDetails(event.target.value)
                  if (error) setError('')
                }}
                rows={3}
                maxLength={MAX_REPORT_DETAILS_LENGTH}
                required={isOther}
                aria-required={isOther}
                placeholder="Share what happened (e.g. mismatched config, import error, or attribution concern)..."
                className="w-full border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 placeholder-gray-400 transition-all focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-500/40 dark:border-border dark:bg-surface-card dark:text-text-primary dark:placeholder-text-muted"
              />
              <div className="mt-1 flex items-center justify-between text-[10px] text-gray-400 dark:text-text-muted">
                <span>
                  {isOther
                    ? 'A short explanation is required when selecting Other concern.'
                    : 'Only saved with your local report.'}
                </span>
                <span className="tabular-nums">
                  {details.length}/{MAX_REPORT_DETAILS_LENGTH}
                </span>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="border border-red-300 bg-red-50 p-2.5 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
              >
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="h-8 border border-gray-200 px-3 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-100 dark:border-border dark:text-text-primary dark:hover:bg-surface-hover"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="h-8 bg-black px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
              >
                Submit report
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
