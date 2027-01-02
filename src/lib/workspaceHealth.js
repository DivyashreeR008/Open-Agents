import {
  BACKUP_META_KEY,
  WORKSPACE_SECTIONS,
  buildWorkspaceSnapshot,
  collectWorkspaceExport,
} from './workspaceExport'

export const BACKUP_PREFS_KEY = 'oa_workspace_backup_prefs'
export const STALE_BACKUP_DAYS = 14

function getStorage() {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function readJson(storage, key) {
  if (!storage) return { ok: false, value: null }
  try {
    const raw = storage.getItem(key)
    if (!raw) return { ok: true, value: null }
    return { ok: true, value: JSON.parse(raw) }
  } catch {
    return { ok: false, value: null }
  }
}

/** Read metadata saved by the most recent workspace JSON export. */
export function readWorkspaceBackupMeta(storage = getStorage()) {
  const { ok, value } = readJson(storage, BACKUP_META_KEY)
  if (!ok || !value || typeof value !== 'object') return null
  if (typeof value.exportedAt !== 'string') return null
  return {
    exportedAt: value.exportedAt,
    totalEntries: typeof value.totalEntries === 'number' ? value.totalEntries : 0,
    sections: value.sections && typeof value.sections === 'object' ? value.sections : {},
  }
}

/** Read whether backup reminders have been silenced by the user. */
export function readWorkspaceBackupPrefs(storage = getStorage()) {
  const { ok, value } = readJson(storage, BACKUP_PREFS_KEY)
  if (!ok || !value || typeof value !== 'object') {
    return { silenced: false, silencedAt: null }
  }
  return {
    silenced: Boolean(value.silenced),
    silencedAt: typeof value.silencedAt === 'string' ? value.silencedAt : null,
  }
}

/** Persist the user's preference for silencing or resuming backup reminders. */
export function setWorkspaceBackupSilenced(
  silenced,
  { storage = getStorage(), now = new Date() } = {}
) {
  const prefs = {
    silenced: Boolean(silenced),
    silencedAt: silenced ? now.toISOString() : null,
  }
  if (!storage) return { ok: false, prefs }
  try {
    storage.setItem(BACKUP_PREFS_KEY, JSON.stringify(prefs))
    return { ok: true, prefs }
  } catch {
    return { ok: false, prefs }
  }
}

/**
 * Inspect the local workspace and compare it with the most recent export
 * snapshot so Settings can surface backup status and changes cleanly.
 */
export function getWorkspaceHealth({ storage = getStorage(), now = new Date() } = {}) {
  const doc = collectWorkspaceExport({ storage, now })
  const currentSections = buildWorkspaceSnapshot(doc)
  const meta = readWorkspaceBackupMeta(storage)
  const prefs = readWorkspaceBackupPrefs(storage)

  if (!meta) {
    const status = doc.totalEntries > 0 ? 'needs-backup' : 'empty'
    return {
      status,
      totalEntries: doc.totalEntries,
      sectionCount: doc.summary.length,
      lastExportedAt: null,
      daysSinceExport: null,
      entryDelta: doc.totalEntries,
      changedSections: doc.summary.map((section) => ({
        id: section.id,
        label: section.label,
        previousEntries: 0,
        currentEntries: section.entries,
        delta: section.entries,
      })),
      silenced: prefs.silenced,
      silencedAt: prefs.silencedAt,
      showReminder: !prefs.silenced && doc.totalEntries > 0,
    }
  }

  const changedSections = []
  for (const section of WORKSPACE_SECTIONS) {
    const prev = meta.sections[section.id] || null
    const curr = currentSections[section.id] || null
    if (!prev && !curr) continue
    const prevEntries = prev?.entries ?? 0
    const currEntries = curr?.entries ?? 0
    if (!prev || !curr || prev.entries !== curr.entries || prev.hash !== curr.hash) {
      changedSections.push({
        id: section.id,
        label: section.label,
        previousEntries: prevEntries,
        currentEntries: currEntries,
        delta: currEntries - prevEntries,
      })
    }
  }

  const exportedMs = Date.parse(meta.exportedAt)
  const daysSinceExport = Number.isFinite(exportedMs)
    ? Math.max(0, Math.floor((now.getTime() - exportedMs) / (1000 * 60 * 60 * 24)))
    : null
  const entryDelta = doc.totalEntries - meta.totalEntries
  const hasChanges = changedSections.length > 0
  const isStale = hasChanges && daysSinceExport !== null && daysSinceExport >= STALE_BACKUP_DAYS
  const status = !hasChanges ? 'healthy' : isStale ? 'needs-backup' : 'changes'

  return {
    status,
    totalEntries: doc.totalEntries,
    sectionCount: doc.summary.length,
    lastExportedAt: meta.exportedAt,
    daysSinceExport,
    entryDelta,
    changedSections,
    silenced: prefs.silenced,
    silencedAt: prefs.silencedAt,
    showReminder: !prefs.silenced && hasChanges,
  }
}

/** Format an ISO export timestamp concisely for UI display. */
export function formatLastExportLabel(isoString) {
  if (!isoString) return 'Never exported'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
