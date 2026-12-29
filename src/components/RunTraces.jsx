import { useEffect, useState } from 'react'
import { clearTraces, formatDuration, loadTraces } from '../lib/executionTrace'
import { formatExactTime, formatRelativeTime, useNow } from '../lib/formatting'
import ConfirmDialog from './ConfirmDialog'
import TraceViewer from './TraceViewer'

const STATUS_LABELS = { done: 'Completed', failed: 'Failed', stopped: 'Stopped' }

function RunTrace({ trace, now }) {
  const [open, setOpen] = useState(false)

  return (
    <details
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="border dark:bg-surface-card dark:border-border bg-white border-gray-200"
    >
      <summary className="cursor-pointer p-3 text-xs dark:text-text-secondary text-gray-600">
        <time dateTime={trace.startedAt} title={formatExactTime(trace.startedAt)}>
          {formatRelativeTime(trace.startedAt, now)}
        </time>
        {' · '}
        <span className="font-medium">{STATUS_LABELS[trace.status] ?? 'Unknown'}</span>
        {' · '}
        {formatDuration(Date.parse(trace.endedAt) - Date.parse(trace.startedAt))}
      </summary>
      {open && (
        <div className="border-t dark:border-border border-gray-100 p-3">
          <TraceViewer trace={trace} />
        </div>
      )}
    </details>
  )
}

/**
 * Stored execution traces of one workflow, newest first. `version` changes
 * whenever a run has been stored.
 */
export default function RunTraces({ workflowId, workflowTitle, version }) {
  const [traces, setTraces] = useState(loadTraces)
  const [confirming, setConfirming] = useState(false)
  const [cleared, setCleared] = useState(false)
  const now = useNow()

  useEffect(() => {
    setTraces(loadTraces())
  }, [version])

  // Unsaved workflows all have a null id, so only the title tells them apart.
  const own = traces.filter(
    (trace) =>
      trace.workflowId === workflowId && (workflowId || trace.workflowTitle === workflowTitle)
  )
  if (own.length === 0) {
    return cleared ? (
      <p role="status" className="mt-8 text-xs dark:text-text-secondary text-gray-600">
        Run traces cleared.
      </p>
    ) : null
  }

  const handleClear = () => {
    clearTraces()
    // Re-read: storage may have refused, and then the traces are still there.
    setTraces(loadTraces())
    setCleared(true)
    setConfirming(false)
  }

  return (
    <section aria-labelledby="run-traces-heading" className="mt-8">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h2
          id="run-traces-heading"
          className="text-sm font-semibold dark:text-text-primary text-gray-900"
        >
          Run traces
        </h2>
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="h-8 px-3 text-sm font-medium transition-colors dark:bg-surface-card dark:border-border dark:text-text-secondary dark:hover:text-text-primary bg-white border border-gray-200 text-gray-600 hover:text-gray-900"
        >
          Clear traces
        </button>
      </div>
      <p className="mb-3 text-[11px] dark:text-text-secondary text-gray-600">
        Traces hold step inputs and outputs and are saved in this browser. Only the latest 20 runs
        across all workflows are kept.
      </p>
      <div className="space-y-2">
        {own.map((trace) => (
          <RunTrace key={trace.runId} trace={trace} now={now} />
        ))}
      </div>
      {confirming && (
        <ConfirmDialog
          title="Clear traces?"
          description="This removes the traces of all workflows, not only this one, and cannot be undone."
          confirmLabel="Clear traces"
          onConfirm={handleClear}
          onClose={() => setConfirming(false)}
        />
      )}
    </section>
  )
}
