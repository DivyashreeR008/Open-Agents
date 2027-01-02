import { useState, useCallback, useEffect } from 'react'
import { readCostProvenance, resolveCostComponent, summarizeSpend } from './spendProvenance'

const STORAGE_KEY = 'oa_session_spend'
export const SESSION_SPEND_UPDATE_EVENT = 'oa_session_spend_update'
const MAX_RUNS = 200
const CUMULATIVE_TOTAL_VERSION = 2

function toNonNegativeNumber(value) {
  const numeric = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : 0
}

function normalizeRun(run) {
  if (!run || typeof run !== 'object' || Array.isArray(run)) return null

  const inputTokens = toNonNegativeNumber(run.inputTokens)
  const outputTokens = toNonNegativeNumber(run.outputTokens)
  const inputCost = toNonNegativeNumber(run.inputCost)
  const outputCost = toNonNegativeNumber(run.outputCost)
  const storedTotal = toNonNegativeNumber(run.totalCost)
  const componentTotal = inputCost + outputCost

  return {
    ...run,
    inputTokens,
    outputTokens,
    inputCost,
    outputCost,
    totalCost: componentTotal > 0 ? componentTotal : storedTotal,
    costProvenance: readCostProvenance(run),
  }
}

function loadSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const data = JSON.parse(raw)
      if (data && typeof data === 'object' && Array.isArray(data.runs)) {
        const runs = data.runs.map(normalizeRun).filter(Boolean).slice(0, MAX_RUNS)
        // Older builds rebuilt the total from the capped run list, which made it
        // shrink as runs fell out of history. Keep the stored cumulative total
        // when it is larger, and only fall back to the visible sum for records
        // that predate cumulative totals.
        const visibleTotal = runs.reduce((sum, run) => sum + run.totalCost, 0)
        const storedTotal = toNonNegativeNumber(data.totalSpend)
        const totalSpend =
          data.version === CUMULATIVE_TOTAL_VERSION
            ? Math.max(storedTotal, visibleTotal)
            : visibleTotal
        const startedAt = toNonNegativeNumber(data.startedAt) || null
        return { runs, totalSpend, startedAt }
      }
    }
  } catch {}
  return { runs: [], totalSpend: 0, startedAt: null }
}

function saveSession(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

export function useSessionSpend() {
  const [sessionData, setSessionData] = useState(() => loadSession())

  useEffect(() => {
    const sync = (event) => setSessionData(event?.detail ?? loadSession())
    const handleStorage = (e) => {
      if (e.key === STORAGE_KEY || e.key === null) {
        setSessionData(loadSession())
      }
    }
    window.addEventListener('storage', handleStorage)
    window.addEventListener(SESSION_SPEND_UPDATE_EVENT, sync)
    return () => {
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener(SESSION_SPEND_UPDATE_EVENT, sync)
    }
  }, [])

  const addRun = useCallback((entry) => {
    // `usageSource` is 'reported' when the token counts came from the provider
    // and 'estimated' when they were derived from text length.
    const {
      runId,
      agentId,
      agentName,
      provider,
      model,
      inputTokens,
      outputTokens,
      inputCost,
      outputCost,
      usageSource,
    } = entry
    const safeInputTokens = toNonNegativeNumber(inputTokens)
    const safeOutputTokens = toNonNegativeNumber(outputTokens)
    const input = resolveCostComponent(model, inputTokens, inputCost, 'input')
    const output = resolveCostComponent(model, outputTokens, outputCost, 'output')
    const runCost = input.cost + output.cost
    const run = {
      model,
      inputTokens: safeInputTokens,
      outputTokens: safeOutputTokens,
      inputCost: input.cost,
      outputCost: output.cost,
      totalCost: runCost,
      costProvenance: { version: 1, input: input.source, output: output.source },
      timestamp: Date.now(),
      ...(usageSource ? { usageSource } : {}),
      ...(typeof runId === 'string' && runId ? { runId } : {}),
      ...(typeof agentId === 'string' && agentId ? { agentId } : {}),
      ...(typeof agentName === 'string' && agentName ? { agentName } : {}),
      ...(typeof provider === 'string' && provider ? { provider } : {}),
    }

    // Merge against the current on-disk value, not stale in-memory state,
    // so a concurrent write (another tab, or two runs completing close
    // together) isn't silently discarded by the last write winning.
    const prev = loadSession()
    const runs = [run, ...prev.runs].slice(0, MAX_RUNS)
    // The run list is capped for storage and rendering, but the total must keep
    // counting every run in the tracking window or a long session appears to
    // spend less money over time.
    const totalSpend = prev.totalSpend + runCost
    const newData = {
      runs,
      totalSpend,
      startedAt: prev.startedAt || run.timestamp,
      version: CUMULATIVE_TOTAL_VERSION,
    }
    saveSession(newData)
    setSessionData(newData)
    window.dispatchEvent(new CustomEvent(SESSION_SPEND_UPDATE_EVENT, { detail: newData }))
    return run
  }, [])

  const clearSession = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {}
    const empty = { runs: [], totalSpend: 0, startedAt: null }
    setSessionData(empty)
    window.dispatchEvent(new CustomEvent(SESSION_SPEND_UPDATE_EVENT, { detail: empty }))
  }, [])

  return {
    runs: sessionData.runs,
    totalSpend: sessionData.totalSpend,
    retainedSpend: sessionData.runs.reduce((total, run) => total + run.totalCost, 0),
    costSummary: summarizeSpend(sessionData.runs),
    startedAt: sessionData.startedAt,
    addRun,
    clearSession,
  }
}
