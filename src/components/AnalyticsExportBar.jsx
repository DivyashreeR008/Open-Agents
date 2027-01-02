import { Check, Copy, Download, Share2 } from 'lucide-react'
import { useTimedState } from '../lib/useTimedState'
import {
  buildAnalyticsExportFilename,
  buildAnalyticsExportPayload,
  copyAnalyticsSummary,
  downloadAnalyticsFile,
  formatAnalyticsCsv,
  formatAnalyticsSummaryText,
  shareAnalyticsSummary,
} from '../lib/analyticsExport'

const BUTTON_CLASS =
  'flex items-center gap-2 h-8 px-3 text-xs font-semibold dark:text-text-secondary text-gray-500 border dark:border-border border-gray-200 hover:border-zinc-400 dark:hover:border-zinc-400 hover:text-black dark:hover:text-white transition-all duration-200 active:scale-[0.97]'

export default function AnalyticsExportBar({
  stats,
  timeRange = 'all',
  timeRangeLabel = 'All Time',
}) {
  const [feedback, setFeedback] = useTimedState(null)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const handleExportJson = () => {
    const payload = buildAnalyticsExportPayload(stats, { timeRange, timeRangeLabel })
    const result = downloadAnalyticsFile(
      JSON.stringify(payload, null, 2),
      'application/json',
      buildAnalyticsExportFilename('json')
    )
    setFeedback(
      result.ok
        ? { type: 'exported-json', message: 'Dashboard JSON downloaded.' }
        : { type: 'error', message: 'Could not export JSON. Please try again.' },
      2500
    )
  }

  const handleExportCsv = () => {
    const csv = formatAnalyticsCsv(stats, { timeRange, timeRangeLabel })
    const result = downloadAnalyticsFile(
      csv,
      'text/csv;charset=utf-8',
      buildAnalyticsExportFilename('csv')
    )
    setFeedback(
      result.ok
        ? { type: 'exported-csv', message: 'Dashboard CSV downloaded.' }
        : { type: 'error', message: 'Could not export CSV. Please try again.' },
      2500
    )
  }

  const handleCopySummary = async () => {
    const text = formatAnalyticsSummaryText(stats, { timeRangeLabel })
    const result = await copyAnalyticsSummary(text)
    setFeedback(
      result.ok
        ? { type: 'copied', message: 'Summary copied to clipboard.' }
        : { type: 'error', message: 'Copy failed. Your browser blocked clipboard access.' },
      result.ok ? 2500 : undefined
    )
  }

  const handleShare = async () => {
    const text = formatAnalyticsSummaryText(stats, { timeRangeLabel })
    const result = await shareAnalyticsSummary({
      title: `Open-Agents Dashboard Summary (${timeRangeLabel})`,
      text,
    })
    if (result.cancelled) return
    setFeedback(
      result.ok
        ? { type: 'shared', message: 'Summary shared.' }
        : { type: 'error', message: 'Could not share summary.' },
      2500
    )
  }

  const isCopied = feedback?.type === 'copied'

  return (
    <div
      className="flex flex-col items-center gap-2 mb-8 animate-fade-in"
      style={{ animationDelay: '760ms' }}
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={handleExportJson} className={BUTTON_CLASS}>
          <Download size={14} aria-hidden="true" />
          Export Dashboard Data
        </button>
        <button type="button" onClick={handleExportCsv} className={BUTTON_CLASS}>
          <Download size={14} aria-hidden="true" />
          Export CSV
        </button>
        <button type="button" onClick={handleCopySummary} className={BUTTON_CLASS}>
          {isCopied ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <Copy size={14} aria-hidden="true" />
          )}
          {isCopied ? 'Copied' : 'Copy Summary'}
        </button>
        {canShare && (
          <button type="button" onClick={handleShare} className={BUTTON_CLASS}>
            <Share2 size={14} aria-hidden="true" />
            Share
          </button>
        )}
      </div>
      <p
        role="status"
        aria-live="polite"
        className="min-h-[1rem] text-[11px] dark:text-text-secondary text-gray-600"
      >
        {feedback?.message || ''}
      </p>
    </div>
  )
}
