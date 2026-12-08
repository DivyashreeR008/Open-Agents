import { useId, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { formatCost } from '../lib/formatting'
import { MAX_SPEND_LIMIT } from '../lib/spendLimit'

/**
 * Loud notice shown wherever spend is displayed once the total reaches the limit the user set.
 * Renders nothing while there is no limit or the total is still below it.
 */
export function SpendLimitWarning({ totalSpend, limit, className = '' }) {
  if (limit == null || !(totalSpend >= limit)) return null
  return (
    <div
      role="alert"
      className={`flex items-start gap-2 border border-red-500/60 bg-red-500/10 p-2.5 text-xs font-semibold text-red-700 dark:text-red-300 ${className}`}
    >
      <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden="true" />
      <span>
        {totalSpend > limit ? 'Over your spending limit' : 'Spending limit reached'}:{' '}
        {formatCost(totalSpend)} spent of {formatCost(limit)}.
      </span>
    </div>
  )
}

/** Set, change or remove the session spending limit (in dollars). */
export function SpendLimitControl({ limit, onSetLimit, onRemoveLimit, compact = false }) {
  const inputId = useId()
  const errorId = useId()
  const [draft, setDraft] = useState(limit == null ? '' : String(limit))
  const [error, setError] = useState('')

  const submit = (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (draft.trim() === '') {
      setError('Enter an amount above zero, or use Remove limit.')
      return
    }
    const result = onSetLimit(draft)
    if (!result.ok) {
      setError(`Enter an amount above zero and up to ${MAX_SPEND_LIMIT.toLocaleString()}.`)
      return
    }
    setError('')
    setDraft(String(result.limit))
  }

  const remove = () => {
    onRemoveLimit()
    setDraft('')
    setError('')
  }

  return (
    <form onSubmit={submit} noValidate className={compact ? 'mt-2' : ''}>
      <label
        htmlFor={inputId}
        className="mb-1 block font-mono text-[10px] text-zinc-500 dark:text-text-muted"
      >
        Session spend limit (USD)
      </label>
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          id={inputId}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            setError('')
          }}
          placeholder="No limit"
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : undefined}
          className="h-7 w-24 border border-zinc-300 bg-white px-2 font-mono text-[11px] text-zinc-900 outline-none focus:ring-1 focus:ring-zinc-500/40 dark:border-border dark:bg-surface-input dark:text-text-primary"
        />
        <button
          type="submit"
          className="h-7 border border-zinc-300 px-2 font-mono text-[10px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-border dark:text-text-primary dark:hover:bg-surface-hover"
        >
          {limit == null ? 'Set limit' : 'Update limit'}
        </button>
        {limit != null && (
          <button
            type="button"
            onClick={remove}
            className="h-7 px-1.5 font-mono text-[10px] text-zinc-500 underline hover:text-black dark:text-text-muted dark:hover:text-white"
          >
            Remove limit
          </button>
        )}
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-1 font-mono text-[10px] text-red-600">
          {error}
        </p>
      )}
    </form>
  )
}
