import { useState, useCallback, useEffect } from 'react'
import { estimateInputCost, estimateOutputCost, getPricing } from './modelPricing'
import { normalizeSpendLimit } from './spendLimit'

export { MAX_SPEND_LIMIT, normalizeSpendLimit } from './spendLimit'

const STORAGE_KEY = 'oa_session_spend'
// The limit is kept apart from the spend record so resetting the session never erases it.
const LIMIT_STORAGE_KEY = 'oa_session_spend_limit'
// Same-tab change notice. The `storage` event only reaches other tabs, so without this the
// navbar, the analytics page and the runner would each show their own stale copy.
const SPEND_CHANGE_EVENT = 'oa:session-spend-change'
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
  }
}

function loadLimit() {
  try {
    return normalizeSpendLimit(JSON.parse(localStorage.getItem(LIMIT_STORAGE_KEY)))
  } catch {
    return null
  }
}

function announce(detail) {
  try {
    window.dispatchEvent(new CustomEvent(SPEND_CHANGE_EVENT, { detail }))
  } catch {}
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
  } catch {}
}

export function useSessionSpend() {
  const [sessionData, setSessionData] = useState(() => loadSession())
  const [limit, setLimitState] = useState(() => loadLimit())

  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === STORAGE_KEY) {
        setSessionData(loadSession())
      } else if (e.key === LIMIT_STORAGE_KEY) {
        setLimitState(loadLimit())
      } else if (e.key === null) {
        // localStorage.clear() in another tab
        setSessionData(loadSession())
        setLimitState(loadLimit())
      }
    }
    const handleChange = (e) => {
      const detail = e.detail || {}
      if (detail.session) setSessionData(detail.session)
      if ('limit' in detail) setLimitState(detail.limit)
    }
    window.addEventListener('storage', handleStorage)
    window.addEventListener(SPEND_CHANGE_EVENT, handleChange)
    return () => {
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener(SPEND_CHANGE_EVENT, handleChange)
    }
  }, [])

  const addRun = useCallback(({ model, inputTokens, outputTokens, inputCost, outputCost }) => {
    const safeInputTokens = toNonNegativeNumber(inputTokens)
    const safeOutputTokens = toNonNegativeNumber(outputTokens)
    const explicitInput = Number.isFinite(inputCost) && inputCost >= 0 ? inputCost : null
    const explicitOutput = Number.isFinite(outputCost) && outputCost >= 0 ? outputCost : null

    let inputC = explicitInput
    let outputC = explicitOutput

    if (inputC == null && safeInputTokens > 0 && model) {
      inputC = estimateInputCost(model, safeInputTokens) || 0
    }
    if (outputC == null && safeOutputTokens > 0 && model) {
      outputC = estimateOutputCost(model, safeOutputTokens) || 0
    }

    const runCost = (inputC || 0) + (outputC || 0)
    const run = {
      model,
      inputTokens: safeInputTokens,
      outputTokens: safeOutputTokens,
      inputCost: inputC || 0,
      outputCost: outputC || 0,
      totalCost: runCost,
      timestamp: Date.now(),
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
    announce({ session: newData })
  }, [])

  const clearSession = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {}
    const empty = { runs: [], totalSpend: 0, startedAt: null }
    setSessionData(empty)
    announce({ session: empty })
  }, [])

  /**
   * Sets the spending limit in dollars, or removes it when given an empty value.
   * Rejects anything that is not a finite amount above zero (and below MAX_SPEND_LIMIT),
   * leaving the current limit unchanged.
   *
   * @returns {{ ok: true, limit: number|null } | { ok: false }}
   */
  const setLimit = useCallback((value) => {
    const removing = value == null || (typeof value === 'string' && value.trim() === '')
    const next = removing ? null : normalizeSpendLimit(value)
    if (!removing && next === null) return { ok: false }
    try {
      if (next === null) localStorage.removeItem(LIMIT_STORAGE_KEY)
      else localStorage.setItem(LIMIT_STORAGE_KEY, JSON.stringify(next))
    } catch {}
    setLimitState(next)
    announce({ limit: next })
    return { ok: true, limit: next }
  }, [])

  const removeLimit = useCallback(() => setLimit(null), [setLimit])

  return {
    runs: sessionData.runs,
    totalSpend: sessionData.totalSpend,
    startedAt: sessionData.startedAt,
    limit,
    overLimit: limit !== null && sessionData.totalSpend >= limit,
    setLimit,
    removeLimit,
    addRun,
    clearSession,
  }
}
