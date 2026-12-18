/**
 * Bounded retention policy for automation run history stored in localStorage.
 *
 * Every save and load keeps only the newest runs overall and per automation,
 * and shortens very large output/error strings so the history cannot grow
 * without limit. These limits are exported so the UI and tests describe the
 * same policy the service enforces.
 */
export const AUTOMATION_RUN_HISTORY_LIMITS = Object.freeze({
  totalRuns: 100,
  runsPerAutomation: 25,
  outputCharacters: 12000,
})

export const AUTOMATION_RUN_TRUNCATION_SUFFIX =
  '\n\n[Output truncated to keep automation history within the local storage limit.]'

export const AUTOMATION_STORAGE_ERROR_EVENT = 'oa_automation_storage_error'

export const AUTOMATION_HISTORY_STORAGE_FULL_MESSAGE =
  'Automation history could not be saved because browser storage is full. Download an archive or clear old history to free space, then try again.'

export const AUTOMATION_HISTORY_STORAGE_UNAVAILABLE_MESSAGE =
  'Automation history could not be saved because browser storage is unavailable. Free space or leave private browsing, then try again.'

export function isQuotaExceededError(error) {
  if (!error) return false
  return (
    error.name === 'QuotaExceededError' ||
    error.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    error.code === 22 ||
    error.code === 1014
  )
}

function truncateText(value) {
  if (typeof value !== 'string' || value.length <= AUTOMATION_RUN_HISTORY_LIMITS.outputCharacters) {
    return value
  }
  return `${value.slice(0, AUTOMATION_RUN_HISTORY_LIMITS.outputCharacters)}${AUTOMATION_RUN_TRUNCATION_SUFFIX}`
}

/**
 * Apply the retention policy to a newest-first run list.
 * @param {Array<object>} runs
 * @returns {{ runs: Array<object>, pruned: boolean, truncated: boolean }}
 */
export function boundAutomationRuns(runs) {
  const source = Array.isArray(runs) ? runs : []
  const bounded = []
  const perAutomation = new Map()
  let pruned = false
  let truncated = false

  for (const run of source) {
    if (!run || typeof run !== 'object' || Array.isArray(run)) {
      pruned = true
      continue
    }
    if (bounded.length >= AUTOMATION_RUN_HISTORY_LIMITS.totalRuns) {
      pruned = true
      break
    }

    const automationKey =
      typeof run.automationId === 'string' && run.automationId ? run.automationId : '__unknown__'
    const count = perAutomation.get(automationKey) || 0
    if (count >= AUTOMATION_RUN_HISTORY_LIMITS.runsPerAutomation) {
      pruned = true
      continue
    }
    perAutomation.set(automationKey, count + 1)

    let nextRun = run
    const output = truncateText(run.output)
    if (output !== run.output) {
      truncated = true
      nextRun = { ...nextRun, output }
    }
    const error = truncateText(run.error)
    if (error !== run.error) {
      truncated = true
      nextRun = { ...nextRun, error }
    }
    bounded.push(nextRun)
  }

  return { runs: bounded, pruned, truncated }
}

export function buildAutomationRunsArchive({
  runs,
  automationId = null,
  automationName = '',
  exportedAt = Date.now(),
}) {
  const safeRuns = Array.isArray(runs)
    ? runs.filter((run) => run && typeof run === 'object' && !Array.isArray(run))
    : []
  return {
    format: 'open-agents-automation-history',
    version: 1,
    exportedAt: new Date(exportedAt).toISOString(),
    automationId: automationId || null,
    automationName: automationName || (automationId ? 'Automation' : 'All automations'),
    retentionLimits: { ...AUTOMATION_RUN_HISTORY_LIMITS },
    runCount: safeRuns.length,
    runs: safeRuns,
  }
}
