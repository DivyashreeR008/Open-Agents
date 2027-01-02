import { DollarSign } from 'lucide-react'
import { formatCost } from '../lib/formatting'

const PROVIDER_LABELS = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
  unknown: 'Unknown',
}

function formatProviderLabel(name) {
  if (!name) return 'Unknown'
  return PROVIDER_LABELS[name] || name
}

function formatGroupCost(group) {
  return group.knownRuns > 0 ? formatCost(group.totalCost) : 'Unknown'
}

function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`
}

function SpendGroupList({ title, ariaLabel, rows, getKey, getLabel, onSelect, emptyText }) {
  if (!rows || rows.length === 0) {
    return (
      <div>
        <h3 className="text-[11px] font-semibold uppercase tracking-wider dark:text-text-muted text-gray-500 mb-2">
          {title}
        </h3>
        <p className="text-xs dark:text-text-muted text-gray-400">{emptyText}</p>
      </div>
    )
  }

  const maxCost = Math.max(...rows.map((row) => (row.knownRuns > 0 ? row.totalCost : 0)), 0)

  return (
    <div>
      <h3 className="text-[11px] font-semibold uppercase tracking-wider dark:text-text-muted text-gray-500 mb-2">
        {title}
      </h3>
      <div
        role="region"
        aria-label={ariaLabel}
        tabIndex={0}
        className="max-h-56 overflow-y-auto pr-1 custom-scrollbar"
      >
        <ul className="space-y-2 list-none">
          {rows.map((row) => {
            const label = getLabel(row)
            const costText = formatGroupCost(row)
            const widthPct =
              row.knownRuns > 0 && maxCost > 0 ? Math.max(5, (row.totalCost / maxCost) * 100) : 0
            const coverageText =
              row.knownRuns === row.runCount
                ? pluralize(row.runCount, 'run')
                : `${row.knownRuns}/${row.runCount} priced`

            const content = (
              <>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    title={label}
                    className="text-xs font-medium dark:text-text-primary text-gray-700 truncate"
                  >
                    {label}
                  </span>
                  <span className="flex items-center gap-2 shrink-0 text-[11px] tabular-nums">
                    <span className="dark:text-text-muted text-gray-400 text-[10px]">
                      {coverageText}
                    </span>
                    <span className="font-semibold dark:text-text-primary text-gray-900">
                      {costText}
                    </span>
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="h-1.5 bg-gray-100 dark:bg-white/5 overflow-hidden"
                >
                  {widthPct > 0 && (
                    <div
                      className="h-full bg-zinc-400 transition-[width] duration-500 ease-out"
                      style={{ width: `${widthPct}%` }}
                    />
                  )}
                </div>
              </>
            )

            return (
              <li key={getKey(row)}>
                {onSelect && row.agentId && row.agentId !== 'unknown' ? (
                  <button
                    type="button"
                    onClick={() => onSelect(row)}
                    className="w-full text-left hover:opacity-85 transition-opacity"
                  >
                    {content}
                  </button>
                ) : (
                  content
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

export default function AnalyticsSpendSection({
  spend,
  totalRuns = 0,
  timeRange = 'all',
  timeRangeLabel = 'All Time',
  sessionTotal = 0,
  sessionRunCount = 0,
  sessionCostSummary = null,
  navigate,
}) {
  if (!spend) return null

  const hasKnownTotal = spend.runsWithCost > 0 || spend.totalCost > 0
  const allUnknown = !hasKnownTotal && spend.unknownComponents > 0
  const displayTotal = hasKnownTotal ? formatCost(spend.totalCost) : 'Unknown'
  const reportedDisplay = allUnknown ? '—' : formatCost(spend.reported)
  const estimatedDisplay = allUnknown ? '—' : formatCost(spend.estimated)
  const showSessionComparison = sessionTotal > 0 || sessionRunCount > 0
  const sessionHasOnlyUnknown =
    sessionTotal === 0 &&
    sessionCostSummary &&
    sessionCostSummary.unknownComponents > 0 &&
    sessionCostSummary.reportedComponents === 0 &&
    sessionCostSummary.estimatedComponents === 0
  const sessionDisplay = sessionHasOnlyUnknown ? 'Unknown' : formatCost(sessionTotal)
  const totalsMatch =
    hasKnownTotal && !sessionHasOnlyUnknown && Math.abs(spend.totalCost - sessionTotal) < 1e-9

  const reconciliationMessage = (() => {
    if (!showSessionComparison) return null
    if (timeRange === 'all' && totalsMatch) {
      return spend.runsWithoutCost > 0
        ? 'Matches the Navbar session counter for priced runs.'
        : 'Matches the current Navbar session counter.'
    }
    if (timeRange !== 'all') {
      return `Showing ${timeRangeLabel} usage spend. The Navbar session counter tracks cumulative spend across all runs in the current session.`
    }
    return 'Session total differs because it includes cumulative runs kept outside these analytics records (for example older runs without cost data, cleared analytics, or runs beyond the retained cap).'
  })()

  return (
    <section
      aria-label={`Spending breakdown (${timeRangeLabel})`}
      className="border p-4 mb-4 dark:bg-surface-card dark:border-border bg-white border-gray-200 animate-fade-in"
    >
      <div className="flex items-center gap-2 mb-4">
        <span aria-hidden="true" className="text-zinc-600 dark:text-zinc-300">
          <DollarSign size={16} />
        </span>
        <h2 className="eyebrow">Spending ({timeRangeLabel})</h2>
      </div>

      <p className="text-xs text-gray-600 dark:text-text-secondary mb-3">
        Cost known for {spend.runsWithCost} of {totalRuns} {totalRuns === 1 ? 'run' : 'runs'} ·{' '}
        {spend.runsWithoutCost} unknown. Missing costs are never repriced retroactively.
      </p>

      <ul
        aria-label={`Spending summary (${timeRangeLabel})`}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4 list-none"
      >
        <li className="p-3 dark:bg-surface-input bg-gray-50 border dark:border-border border-gray-200">
          <div className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary tabular-nums">
            {displayTotal}
          </div>
          <div className="text-[10px] dark:text-text-muted text-gray-400 font-medium">
            Recorded spend ({timeRangeLabel})
          </div>
        </li>
        <li className="p-3 dark:bg-surface-input bg-gray-50 border dark:border-border border-gray-200">
          <div className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary tabular-nums">
            {reportedDisplay}
          </div>
          <div className="text-[10px] dark:text-text-muted text-gray-400 font-medium">Reported</div>
        </li>
        <li className="p-3 dark:bg-surface-input bg-gray-50 border dark:border-border border-gray-200">
          <div className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary tabular-nums">
            {estimatedDisplay}
          </div>
          <div className="text-[10px] dark:text-text-muted text-gray-400 font-medium">
            Estimated
          </div>
        </li>
        <li className="p-3 dark:bg-surface-input bg-gray-50 border dark:border-border border-gray-200">
          <div className="font-display text-[17px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-text-primary tabular-nums">
            {spend.totalTokens.toLocaleString()}
          </div>
          <div className="text-[10px] dark:text-text-muted text-gray-400 font-medium">
            Tokens ({timeRangeLabel})
          </div>
        </li>
      </ul>

      {(spend.unattributed > 0 || spend.unknownComponents > 0) && (
        <p className="text-[11px] dark:text-text-muted text-gray-500 mb-3">
          {spend.unattributed > 0 && `Source unknown: ${formatCost(spend.unattributed)}. `}
          {spend.unknownComponents > 0 &&
            `${spend.unknownComponents} input/output cost ${spend.unknownComponents === 1 ? 'component' : 'components'} unknown and excluded from totals.`}
        </p>
      )}

      {showSessionComparison && (
        <div className="mb-4 p-2.5 border dark:border-border border-gray-200 dark:bg-surface-input bg-gray-50 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium dark:text-text-secondary text-gray-700">
              Session counter (Navbar)
            </span>
            <span className="font-semibold tabular-nums dark:text-text-primary text-gray-900">
              {sessionDisplay}
            </span>
          </div>
          <p className="mt-1 text-[11px] dark:text-text-muted text-gray-500">
            {reconciliationMessage}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <SpendGroupList
          title="By Agent"
          ariaLabel={`Spending by agent (${timeRangeLabel}), scrollable`}
          rows={spend.byAgent}
          getKey={(row) => row.agentId}
          getLabel={(row) => row.agentName}
          onSelect={navigate ? (row) => navigate(`/agent/${row.agentId}`) : undefined}
          emptyText="No agent spend data"
        />
        <SpendGroupList
          title="By Provider"
          ariaLabel={`Spending by provider (${timeRangeLabel}), scrollable`}
          rows={spend.byProvider}
          getKey={(row) => row.name}
          getLabel={(row) => formatProviderLabel(row.name)}
          emptyText="No provider spend data"
        />
        <SpendGroupList
          title="By Model"
          ariaLabel={`Spending by model (${timeRangeLabel}), scrollable`}
          rows={spend.byModel}
          getKey={(row) => row.model}
          getLabel={(row) => row.model}
          emptyText="No model spend data"
        />
      </div>
    </section>
  )
}
