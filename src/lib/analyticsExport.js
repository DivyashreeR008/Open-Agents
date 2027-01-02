import { csvEscape } from './exportBatch'

const ALLOWED_EXTENSIONS = new Set(['json', 'csv'])
const ALLOWED_TIME_RANGES = new Set(['all', '7d', '30d', '90d'])

function safeString(value, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function safeNullableString(value) {
  return typeof value === 'string' ? value : null
}

function safeNumber(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function safeNullableNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function safeDateIso(value) {
  const date = value instanceof Date && !Number.isNaN(value.getTime()) ? value : new Date()
  return date.toISOString()
}

export function buildAnalyticsExportFilename(extension = 'json', now = new Date()) {
  const ext = ALLOWED_EXTENSIONS.has(extension) ? extension : 'json'
  const datePart = safeDateIso(now).slice(0, 10)
  return `dashboard-export-${datePart}.${ext}`
}

/**
 * Build an explicit allowlist JSON payload containing only aggregate analytics
 * metrics and safe run metadata. Secrets, API keys, prompts, and outputs are
 * never copied into the export.
 */
export function buildAnalyticsExportPayload(
  stats,
  { timeRange = 'all', timeRangeLabel = 'All Time', now = new Date() } = {}
) {
  const source = stats && typeof stats === 'object' ? stats : {}
  const safeRange = ALLOWED_TIME_RANGES.has(timeRange) ? timeRange : 'all'
  const safeLabel =
    typeof timeRangeLabel === 'string' && timeRangeLabel.trim() ? timeRangeLabel.trim() : 'All Time'

  const topAgents = (Array.isArray(source.topAgents) ? source.topAgents : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      agentId: safeString(item.agentId),
      agentName: safeString(item.agentName),
      count: safeNumber(item.count),
    }))

  const providerDistribution = (
    Array.isArray(source.providerDistribution) ? source.providerDistribution : []
  )
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      name: safeString(item.name),
      count: safeNumber(item.count),
      pct: safeNumber(item.pct),
    }))

  const categoryDistribution = (
    Array.isArray(source.categoryDistribution) ? source.categoryDistribution : []
  )
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      name: safeString(item.name),
      count: safeNumber(item.count),
      pct: safeNumber(item.pct),
    }))

  const dailyRuns = (Array.isArray(source.dailyRuns) ? source.dailyRuns : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      date: safeString(item.date),
      count: safeNumber(item.count),
    }))

  const recentRuns = (Array.isArray(source.recentRuns) ? source.recentRuns : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      id: safeString(item.id),
      agentName: safeString(item.agentName),
      provider: safeString(item.provider),
      category: safeString(item.category),
      model: safeString(item.model),
      duration: safeNullableNumber(item.duration),
      timestamp: safeNullableNumber(item.timestamp),
      origin: safeString(item.origin, 'unknown'),
    }))

  const coverage =
    source.metadataCoverage && typeof source.metadataCoverage === 'object'
      ? source.metadataCoverage
      : {}
  const provCoverage =
    coverage.provider && typeof coverage.provider === 'object' ? coverage.provider : {}
  const catCoverage =
    coverage.category && typeof coverage.category === 'object' ? coverage.category : {}
  const provenance =
    source.provenance && typeof source.provenance === 'object' ? source.provenance : {}

  return {
    exportedAt: safeDateIso(now),
    timeRange: safeRange,
    timeRangeLabel: safeLabel,
    summary: {
      totalRuns: safeNumber(source.totalRuns),
      uniqueAgents: safeNumber(source.uniqueAgents),
      favoriteProvider: safeNullableString(source.favoriteProvider),
      currentStreak: safeNumber(source.currentStreak),
      longestStreak: safeNumber(source.longestStreak),
      avgRunsPerDay: safeNumber(source.avgRunsPerDay),
      mostProductiveDay: safeNullableString(source.mostProductiveDay),
    },
    topAgents,
    providerDistribution,
    categoryDistribution,
    metadataCoverage: {
      provider: {
        known: safeNumber(provCoverage.known),
        unknown: safeNumber(provCoverage.unknown),
      },
      category: {
        known: safeNumber(catCoverage.known),
        unknown: safeNumber(catCoverage.unknown),
      },
    },
    provenance: {
      imported: safeNumber(provenance.imported),
      recorded: safeNumber(provenance.recorded),
      unknown: safeNumber(provenance.unknown),
    },
    recentRuns,
    dailyRuns,
  }
}

/**
 * Format allowlisted analytics metrics as spreadsheet-safe CSV, reusing
 * exportBatch.js's csvEscape() to neutralise formula injection.
 */
export function formatAnalyticsCsv(
  stats,
  { timeRange = 'all', timeRangeLabel = 'All Time', now = new Date() } = {}
) {
  const payload = buildAnalyticsExportPayload(stats, { timeRange, timeRangeLabel, now })
  const rows = [
    [
      'Section',
      'Name',
      'ID',
      'Value',
      'Percentage',
      'Provider',
      'Category',
      'Model',
      'DurationMs',
      'Timestamp',
      'Origin',
    ],
    ['Summary', 'Exported At', '', payload.exportedAt, '', '', '', '', '', '', ''],
    [
      'Summary',
      'Time Range',
      payload.timeRange,
      payload.timeRangeLabel,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
    ['Summary', 'Total Runs', '', payload.summary.totalRuns, '', '', '', '', '', '', ''],
    ['Summary', 'Unique Agents', '', payload.summary.uniqueAgents, '', '', '', '', '', '', ''],
    [
      'Summary',
      'Favorite Provider',
      '',
      payload.summary.favoriteProvider ?? '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
    [
      'Summary',
      'Current Streak (days)',
      '',
      payload.summary.currentStreak,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
    [
      'Summary',
      'Longest Streak (days)',
      '',
      payload.summary.longestStreak,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
    [
      'Summary',
      'Average Runs per Active Day',
      '',
      payload.summary.avgRunsPerDay,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
    [
      'Summary',
      'Most Productive Day',
      '',
      payload.summary.mostProductiveDay ?? '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ],
  ]

  for (const agent of payload.topAgents) {
    rows.push([
      'Top Agents',
      agent.agentName,
      agent.agentId,
      agent.count,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ])
  }
  for (const provider of payload.providerDistribution) {
    rows.push([
      'Providers',
      provider.name,
      '',
      provider.count,
      `${provider.pct}%`,
      '',
      '',
      '',
      '',
      '',
      '',
    ])
  }
  for (const category of payload.categoryDistribution) {
    rows.push([
      'Categories',
      category.name,
      '',
      category.count,
      `${category.pct}%`,
      '',
      '',
      '',
      '',
      '',
      '',
    ])
  }
  for (const day of payload.dailyRuns) {
    rows.push(['Daily Runs', day.date, '', day.count, '', '', '', '', '', '', ''])
  }
  for (const run of payload.recentRuns) {
    rows.push([
      'Recent Runs',
      run.agentName,
      run.id,
      '',
      '',
      run.provider,
      run.category,
      run.model,
      run.duration ?? '',
      run.timestamp ?? '',
      run.origin,
    ])
  }

  return rows.map((row) => row.map(csvEscape).join(',')).join('\n')
}

/**
 * Generate a concise, safe plain-text summary suitable for clipboard or
 * browser-native Web Share API sharing.
 */
export function formatAnalyticsSummaryText(stats, { timeRangeLabel = 'All Time' } = {}) {
  const payload = buildAnalyticsExportPayload(stats, { timeRangeLabel })
  const { summary, topAgents, providerDistribution, categoryDistribution } = payload

  const lines = [
    `Open-Agents Dashboard Summary (${payload.timeRangeLabel})`,
    `- Total runs: ${summary.totalRuns}`,
    `- Unique agents: ${summary.uniqueAgents}`,
    `- Favorite provider: ${summary.favoriteProvider || 'None'}`,
    `- Current streak: ${summary.currentStreak} day${summary.currentStreak === 1 ? '' : 's'}`,
    `- Longest streak: ${summary.longestStreak} day${summary.longestStreak === 1 ? '' : 's'}`,
    `- Average runs/active day: ${summary.avgRunsPerDay}`,
    `- Most productive day: ${summary.mostProductiveDay || 'None'}`,
  ]

  if (topAgents.length > 0) {
    lines.push(
      `- Top agents: ${topAgents
        .slice(0, 5)
        .map((agent) => `${agent.agentName || agent.agentId} (${agent.count})`)
        .join(', ')}`
    )
  }
  if (providerDistribution.length > 0) {
    lines.push(
      `- Providers: ${providerDistribution
        .map((provider) => `${provider.name} (${provider.pct}%)`)
        .join(', ')}`
    )
  }
  if (categoryDistribution.length > 0) {
    lines.push(
      `- Categories: ${categoryDistribution
        .slice(0, 5)
        .map((category) => `${category.name} (${category.pct}%)`)
        .join(', ')}`
    )
  }

  return lines.join('\n')
}

export function downloadAnalyticsFile(content, mimeType, filename) {
  let url = null
  let anchor = null
  try {
    const blob = new Blob([content], { type: mimeType })
    url = URL.createObjectURL(blob)
    anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    return { ok: true }
  } catch (error) {
    return { ok: false, error }
  } finally {
    if (anchor?.isConnected) {
      document.body.removeChild(anchor)
    }
    if (url) {
      URL.revokeObjectURL(url)
    }
  }
}

export async function copyAnalyticsSummary(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return { ok: true, method: 'clipboard' }
    }
    throw new Error('Clipboard API unavailable')
  } catch {
    let textarea
    try {
      textarea = document.createElement('textarea')
      textarea.value = text
      textarea.setAttribute('readonly', '')
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      const copied = typeof document.execCommand === 'function' && document.execCommand('copy')
      if (copied) return { ok: true, method: 'fallback' }
    } catch {
      // Fall through and report failure honestly.
    } finally {
      textarea?.remove()
    }
    return { ok: false }
  }
}

export async function shareAnalyticsSummary({ title = 'Open-Agents Dashboard Summary', text }) {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return { ok: false, unsupported: true }
  }
  try {
    await navigator.share({ title, text })
    return { ok: true }
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { ok: false, cancelled: true }
    }
    return { ok: false, cancelled: false, error }
  }
}
