import { useState, useCallback, useEffect, useMemo } from 'react'
import {
  clearPersistedStore,
  getRecordPrefix,
  hasIndexedDB,
  hydrateStore,
  loadRecordsSync,
  persistBatch,
} from './recordStore'
import { readCostProvenance, summarizeSpend } from './spendProvenance'

const STORAGE_KEY = 'oa_analytics'
const RECORD_PREFIX = getRecordPrefix('analytics')
const SEED_FLAG = 'oa_analytics_seeded'
const MAX_EVENTS = 500

function knownAttribute(value, placeholders) {
  if (typeof value !== 'string') return null
  const name = value.trim()
  return name && !placeholders.includes(name.toLowerCase()) ? name : null
}

function eventOrigin(event) {
  return ['history-import', 'recorded'].includes(event.origin) ? event.origin : 'unknown'
}

// ── Persistence helpers ─────────────────────────────────────────────────────

function sanitizeEvents(value) {
  if (!Array.isArray(value)) return []
  return value.filter((event) => event && typeof event === 'object' && !Array.isArray(event))
}

function sortAndBoundEvents(events) {
  return [...events]
    .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0))
    .slice(0, MAX_EVENTS)
}

function loadEvents() {
  try {
    const records = loadRecordsSync('analytics', {
      getId: (event, index) => event.id || `event_${index}`,
    })
    const valid = sanitizeEvents(records.map((entry) => entry.value))
    return sortAndBoundEvents(valid)
  } catch {
    return []
  }
}

// ── Seed from existing history (one-time) ───────────────────────────────────

function seedFromHistory() {
  try {
    if (localStorage.getItem(SEED_FLAG)) return
  } catch {
    // Storage is unavailable; seeding is best-effort.
    return
  }

  try {
    const historyRecords = loadRecordsSync('history', {
      getId: (run, index) => run.id || `legacy_${index}`,
    })
    const history = historyRecords.map((entry) => entry.value)

    if (!Array.isArray(history) || history.length === 0) {
      localStorage.setItem(SEED_FLAG, '1')
      return
    }

    const existing = loadEvents()
    const existingIds = new Set(existing.map((e) => e.id))

    const seeded = history
      .filter((run) => run && typeof run === 'object' && !existingIds.has(run.id))
      .map((run) => ({
        id: run.id,
        agentId: run.agentId,
        agentName: run.agentName,
        origin: 'history-import',
        provider: run.provider || 'unknown',
        category: typeof run.category === 'string' ? run.category : '',
        model: typeof run.model === 'string' ? run.model : '',
        duration: Number.isFinite(run.duration) && run.duration >= 0 ? run.duration : null,
        timestamp: run.timestamp || Date.now(),
      }))

    if (seeded.length > 0) {
      const merged = sortAndBoundEvents([...seeded, ...existing])
      const keptIds = new Set(merged.map((e) => e.id))
      const puts = merged.filter((e) => !existingIds.has(e.id)).map((e) => [e.id, e])
      const deletes = existing.filter((e) => !keptIds.has(e.id)).map((e) => e.id)

      persistBatch('analytics', { puts, deletes })
      window.dispatchEvent(new Event('oa_analytics_update'))
    }

    localStorage.setItem(SEED_FLAG, '1')
  } catch {
    // Storage is unavailable or full; seeding is best-effort.
  }
}

// ── Plain function (for use outside React components) ───────────────────────

export function clearAnalyticsEvents() {
  try {
    const result = clearPersistedStore('analytics')
    if (!result.ok) return false
    // Clearing is explicit. Do not repopulate the dashboard from run history
    // the next time it opens.
    localStorage.setItem(SEED_FLAG, '1')
    window.dispatchEvent(new Event('oa_analytics_update'))
    return true
  } catch {
    return false
  }
}

export function recordAnalyticsRun({
  runId,
  agentId,
  agentName,
  category,
  provider,
  model,
  duration,
  inputTokens,
  outputTokens,
  inputCost,
  outputCost,
  totalCost,
  costProvenance,
  usageSource,
}) {
  const event = {
    id: runId || `${agentId}_${Date.now()}`,
    agentId,
    agentName,
    origin: 'recorded',
    category: category || '',
    provider: provider || 'unknown',
    model: model || '',
    duration: duration ?? null,
    timestamp: Date.now(),
    ...(inputTokens !== undefined ? { inputTokens } : {}),
    ...(outputTokens !== undefined ? { outputTokens } : {}),
    ...(inputCost !== undefined ? { inputCost } : {}),
    ...(outputCost !== undefined ? { outputCost } : {}),
    ...(totalCost !== undefined ? { totalCost } : {}),
    ...(costProvenance !== undefined ? { costProvenance } : {}),
    ...(usageSource !== undefined ? { usageSource } : {}),
  }

  const prev = loadEvents().filter((e) => e.id !== event.id)
  const evictedIds = prev.slice(MAX_EVENTS - 1).map((e) => e.id)
  persistBatch('analytics', {
    puts: [[event.id, event]],
    deletes: evictedIds,
  })

  // Notify any mounted useAnalytics hooks
  window.dispatchEvent(new Event('oa_analytics_update'))
}

// ── Stats computation ───────────────────────────────────────────────────────

const DAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/**
 * Allocate whole-number percentages with the largest-remainder method.
 * The returned percentages always total 100 for a non-empty, positive set,
 * while every item stays within one point of its exact share.
 */
export function allocateRoundedPercentages(items) {
  const total = items.reduce((sum, item) => sum + item.count, 0)
  if (items.length === 0 || total <= 0) {
    return items.map((item) => ({ ...item, pct: 0 }))
  }

  const allocated = items.map((item, index) => {
    const exact = (item.count / total) * 100
    return { ...item, pct: Math.floor(exact), remainder: exact % 1, index }
  })
  const pointsLeft = 100 - allocated.reduce((sum, item) => sum + item.pct, 0)

  allocated
    .slice()
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index)
    .slice(0, pointsLeft)
    .forEach((item) => {
      allocated[item.index].pct += 1
    })

  return allocated.map(({ remainder: _remainder, index: _index, ...item }) => item)
}

function isValidCost(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function validNonNegative(value) {
  return isValidCost(value) ? value : 0
}

function emptySpendStats() {
  return {
    totalCost: 0,
    reported: 0,
    estimated: 0,
    unattributed: 0,
    reportedComponents: 0,
    estimatedComponents: 0,
    unknownComponents: 0,
    totalTokens: 0,
    runsWithCost: 0,
    runsWithoutCost: 0,
    byAgent: [],
    byProvider: [],
    byModel: [],
  }
}

function normalizeSpendEvent(event) {
  const validInput = isValidCost(event.inputCost)
  const validOutput = isValidCost(event.outputCost)
  const componentTotal = (validInput ? event.inputCost : 0) + (validOutput ? event.outputCost : 0)
  const rawTotal = validNonNegative(event.totalCost)
  // Preserve invalid/missing inputCost and outputCost verbatim so
  // readCostProvenance() marks them 'unknown' instead of coercing them to 0.
  return {
    ...event,
    totalCost: componentTotal > 0 ? componentTotal : rawTotal,
  }
}

function addToSpendGroup(map, key, meta, runMetrics) {
  if (!map.has(key)) {
    map.set(key, {
      ...meta,
      runCount: 0,
      knownRuns: 0,
      totalCost: 0,
      reported: 0,
      estimated: 0,
      unattributed: 0,
      unknownComponents: 0,
    })
  }
  const bucket = map.get(key)
  bucket.runCount += 1
  if (runMetrics.hasKnownCost) bucket.knownRuns += 1
  bucket.totalCost += runMetrics.totalCost
  bucket.reported += runMetrics.reported
  bucket.estimated += runMetrics.estimated
  bucket.unattributed += runMetrics.unattributed
  bucket.unknownComponents += runMetrics.unknownComponents
}

function sortSpendGroups(map, labelKey) {
  return [...map.values()].sort(
    (a, b) =>
      b.totalCost - a.totalCost ||
      b.knownRuns - a.knownRuns ||
      b.runCount - a.runCount ||
      String(a[labelKey] || '').localeCompare(String(b[labelKey] || ''))
  )
}

function computeSpendStats(events) {
  if (!events.length) return emptySpendStats()

  const normalized = events.map(normalizeSpendEvent)
  const summary = summarizeSpend(normalized)
  const byAgent = new Map()
  const byProvider = new Map()
  const byModel = new Map()
  let totalTokens = 0
  let runsWithCost = 0
  let runsWithoutCost = 0

  for (const event of normalized) {
    totalTokens += validNonNegative(event.inputTokens) + validNonNegative(event.outputTokens)
    const sources = readCostProvenance(event)
    const runSummary = summarizeSpend([event])
    const runTotal = runSummary.reported + runSummary.estimated + runSummary.unattributed
    const hasKnownCost =
      sources.input !== 'unknown' || sources.output !== 'unknown' || event.totalCost > 0

    if (hasKnownCost) runsWithCost += 1
    else runsWithoutCost += 1

    const runMetrics = {
      hasKnownCost,
      totalCost: runTotal,
      reported: runSummary.reported,
      estimated: runSummary.estimated,
      unattributed: runSummary.unattributed,
      unknownComponents: runSummary.unknownComponents,
    }

    const agentId = typeof event.agentId === 'string' && event.agentId ? event.agentId : 'unknown'
    const agentName =
      typeof event.agentName === 'string' && event.agentName.trim()
        ? event.agentName.trim()
        : agentId
    addToSpendGroup(byAgent, agentId, { agentId, agentName }, runMetrics)

    const provider = knownAttribute(event.provider, ['unknown', 'any']) || 'unknown'
    addToSpendGroup(byProvider, provider, { name: provider }, runMetrics)

    const model =
      typeof event.model === 'string' && event.model.trim() ? event.model.trim() : 'Unknown model'
    addToSpendGroup(byModel, model, { model }, runMetrics)
  }

  return {
    totalCost: summary.reported + summary.estimated + summary.unattributed,
    reported: summary.reported,
    estimated: summary.estimated,
    unattributed: summary.unattributed,
    reportedComponents: summary.reportedComponents,
    estimatedComponents: summary.estimatedComponents,
    unknownComponents: summary.unknownComponents,
    totalTokens,
    runsWithCost,
    runsWithoutCost,
    byAgent: sortSpendGroups(byAgent, 'agentName'),
    byProvider: sortSpendGroups(byProvider, 'name'),
    byModel: sortSpendGroups(byModel, 'model'),
  }
}

/**
 * Derive every analytics figure from a stored event list.
 *
 * Exported for direct testing and for callers that already have an event
 * snapshot. `now` is injectable so rolling windows and streaks can be checked
 * against fixed dates instead of the wall clock.
 *
 * @param {Array<object>} events
 * @param {'all'|'7d'|'30d'|'90d'} [timeRange]
 * @param {Date} [now]
 * @returns {object}
 */
export function computeStats(events, timeRange = 'all', now = new Date()) {
  const sourceEvents = sanitizeEvents(events)
  let filteredEvents = sourceEvents

  if (timeRange !== 'all') {
    const daysMap = { '7d': 7, '30d': 30, '90d': 90 }
    const days = daysMap[timeRange] || Infinity
    const cutoff = now.getTime() - days * 86400000
    filteredEvents = sourceEvents.filter((e) => Number(e.timestamp) >= cutoff)
  }

  if (filteredEvents.length === 0) {
    return {
      totalRuns: 0,
      uniqueAgents: 0,
      favoriteProvider: null,
      currentStreak: 0,
      longestStreak: 0,
      avgRunsPerDay: 0,
      mostProductiveDay: null,
      topAgents: [],
      providerDistribution: [],
      categoryDistribution: [],
      dailyRuns: [],
      heatmapData: [],
      recentRuns: [],
      metadataCoverage: {
        provider: { known: 0, unknown: 0 },
        category: { known: 0, unknown: 0 },
      },
      provenance: { imported: 0, recorded: 0, unknown: 0 },
      spend: emptySpendStats(),
    }
  }

  // ── Basic counts
  const totalRuns = filteredEvents.length
  const agentSet = new Set(filteredEvents.map((e) => e.agentId))
  const uniqueAgents = agentSet.size

  // ── Provider distribution
  const providerCounts = Object.create(null)
  filteredEvents.forEach((e) => {
    const p = knownAttribute(e.provider, ['unknown', 'any'])
    if (p) providerCounts[p] = (providerCounts[p] || 0) + 1
  })
  const providerDistribution = allocateRoundedPercentages(
    Object.entries(providerCounts).map(([name, count]) => ({ name, count }))
  ).sort((a, b) => b.count - a.count)
  const favoriteProvider = providerDistribution[0]?.name || null

  // ── Top agents (top 8)
  const agentCounts = {}
  filteredEvents.forEach((e) => {
    if (!agentCounts[e.agentId]) {
      agentCounts[e.agentId] = { agentId: e.agentId, agentName: e.agentName, count: 0 }
    }
    agentCounts[e.agentId].count++
  })
  const topAgents = Object.values(agentCounts)
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)

  // ── Category distribution
  const categoryCounts = Object.create(null)
  filteredEvents.forEach((e) => {
    const cat = knownAttribute(e.category, ['unknown', 'uncategorized'])
    if (cat) categoryCounts[cat] = (categoryCounts[cat] || 0) + 1
  })
  const categoryDistribution = allocateRoundedPercentages(
    Object.entries(categoryCounts).map(([name, count]) => ({ name, count }))
  ).sort((a, b) => b.count - a.count)

  const knownProviders = providerDistribution.reduce((sum, item) => sum + item.count, 0)
  const knownCategories = categoryDistribution.reduce((sum, item) => sum + item.count, 0)
  const metadataCoverage = {
    provider: { known: knownProviders, unknown: totalRuns - knownProviders },
    category: { known: knownCategories, unknown: totalRuns - knownCategories },
  }
  const provenance = { imported: 0, recorded: 0, unknown: 0 }
  filteredEvents.forEach((event) => {
    const origin = eventOrigin(event)
    provenance[origin === 'history-import' ? 'imported' : origin] += 1
  })

  // ── Daily runs (last 30 days) for sparkline
  const dailyRuns = []
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const key = toDateKey(d)
    dailyRuns.push({ date: key, count: 0 })
  }
  const dailyMap = Object.fromEntries(dailyRuns.map((d) => [d.date, d]))
  filteredEvents.forEach((e) => {
    const key = toDateKey(new Date(e.timestamp))
    if (dailyMap[key]) dailyMap[key].count++
  })

  // ── Heatmap data (last 12 weeks = 84 days)
  const heatmapData = []
  for (let i = 83; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const key = toDateKey(d)
    heatmapData.push({ date: key, dayOfWeek: d.getDay(), count: 0 })
  }
  const heatmapMap = Object.fromEntries(heatmapData.map((d) => [d.date, d]))
  filteredEvents.forEach((e) => {
    const key = toDateKey(new Date(e.timestamp))
    if (heatmapMap[key]) heatmapMap[key].count++
  })

  // ── Streak calculations (current + longest)
  const allDayKeys = new Set(filteredEvents.map((e) => toDateKey(new Date(e.timestamp))))
  let currentStreak = 0
  const today = toDateKey(now)
  const yesterday = toDateKey(new Date(now.getTime() - 86400000))

  let startDate = allDayKeys.has(today)
    ? now
    : allDayKeys.has(yesterday)
      ? new Date(now.getTime() - 86400000)
      : null

  if (startDate) {
    let cursor = new Date(startDate)
    while (true) {
      const key = toDateKey(cursor)
      if (allDayKeys.has(key)) {
        currentStreak++
        cursor.setDate(cursor.getDate() - 1)
      } else {
        break
      }
    }
  }

  // Longest streak ever
  const sortedDays = [...allDayKeys].sort()
  let longestStreak = 0
  let tempStreak = 1
  for (let i = 1; i < sortedDays.length; i++) {
    const prev = new Date(sortedDays[i - 1])
    const curr = new Date(sortedDays[i])
    const diffDays = Math.round((curr - prev) / 86400000)
    if (diffDays === 1) {
      tempStreak++
    } else {
      longestStreak = Math.max(longestStreak, tempStreak)
      tempStreak = 1
    }
  }
  longestStreak = Math.max(longestStreak, tempStreak, currentStreak)
  if (sortedDays.length === 0) longestStreak = 0

  // ── Average runs per day (over days with at least 1 run)
  const activeDays = allDayKeys.size
  const avgRunsPerDay = activeDays > 0 ? +(totalRuns / activeDays).toFixed(1) : 0

  // ── Most productive day of the week
  const dayOfWeekCounts = [0, 0, 0, 0, 0, 0, 0]
  filteredEvents.forEach((e) => {
    const d = new Date(e.timestamp)
    dayOfWeekCounts[d.getDay()]++
  })
  const maxDayCount = Math.max(...dayOfWeekCounts)
  const mostProductiveDay =
    maxDayCount > 0 ? DAY_LABELS[dayOfWeekCounts.indexOf(maxDayCount)] : null

  // ── Recent runs (last 10)
  const recentRuns = filteredEvents.slice(0, 10).map((e) => ({
    id: e.id,
    agentName: e.agentName,
    provider: e.provider,
    category: e.category,
    model: e.model,
    duration: e.duration,
    timestamp: e.timestamp,
    origin: eventOrigin(e),
  }))

  return {
    totalRuns,
    uniqueAgents,
    favoriteProvider,
    currentStreak,
    longestStreak,
    avgRunsPerDay,
    mostProductiveDay,
    topAgents,
    providerDistribution,
    categoryDistribution,
    dailyRuns,
    heatmapData,
    recentRuns,
    metadataCoverage,
    provenance,
    spend: computeSpendStats(filteredEvents),
  }
}

function toDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ── React hook ──────────────────────────────────────────────────────────────

export function useAnalytics(timeRange = 'all') {
  const [events, setEvents] = useState(loadEvents)

  // Seed on first ever mount, hydrate from IndexedDB if available, and sync state
  useEffect(() => {
    let active = true
    seedFromHistory()
    if (hasIndexedDB()) {
      hydrateStore('analytics', {
        getId: (event, index) => event.id || `event_${index}`,
      }).then((records) => {
        if (!active) return
        setEvents(sortAndBoundEvents(sanitizeEvents(records.map((entry) => entry.value))))
      })
    } else {
      setEvents(loadEvents())
    }
    return () => {
      active = false
    }
  }, [])

  // Listen to updates from recordAnalyticsRun (possibly same or other component)
  useEffect(() => {
    const sync = () => setEvents(loadEvents())
    const handleStorage = (e) => {
      if (e.key === STORAGE_KEY || e.key === null || (e.key && e.key.startsWith(RECORD_PREFIX))) {
        sync()
      }
    }
    window.addEventListener('oa_analytics_update', sync)
    window.addEventListener('storage', handleStorage)
    return () => {
      window.removeEventListener('oa_analytics_update', sync)
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  const stats = useMemo(() => computeStats(events, timeRange), [events, timeRange])

  const clearAnalytics = useCallback(() => {
    if (!events.length) {
      alert('No analytics data to clear.')
      return false
    }
    const cleared = clearAnalyticsEvents()
    if (cleared) setEvents([])
    return cleared
  }, [events])

  return { events, stats, clearAnalytics }
}
