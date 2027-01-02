import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  BACKUP_PREFS_KEY,
  getWorkspaceHealth,
  readWorkspaceBackupMeta,
  setWorkspaceBackupSilenced,
} from './workspaceHealth'
import { downloadWorkspaceExport } from './workspaceExport'

const EXPORTED_AT = new Date('2026-12-20T10:00:00.000Z')

describe('workspaceHealth', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete URL.createObjectURL
    delete URL.revokeObjectURL
  })

  it('reports an empty workspace without triggering a backup reminder', () => {
    const health = getWorkspaceHealth({ now: EXPORTED_AT })

    expect(health.status).toBe('empty')
    expect(health.lastExportedAt).toBeNull()
    expect(health.totalEntries).toBe(0)
    expect(health.showReminder).toBe(false)
  })

  it('flags unexported browser data and resets to healthy after an export', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['alpha', 'beta']))
    localStorage.setItem('oa_theme', 'dark')

    const beforeExport = getWorkspaceHealth({ now: EXPORTED_AT })
    expect(beforeExport.status).toBe('needs-backup')
    expect(beforeExport.totalEntries).toBe(2)
    expect(beforeExport.showReminder).toBe(true)

    URL.createObjectURL = vi.fn(() => 'blob:workspace')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    downloadWorkspaceExport({ now: EXPORTED_AT })

    const meta = readWorkspaceBackupMeta()
    expect(meta?.exportedAt).toBe(EXPORTED_AT.toISOString())

    const afterExport = getWorkspaceHealth({ now: EXPORTED_AT })
    expect(afterExport.status).toBe('healthy')
    expect(afterExport.changedSections).toEqual([])
    expect(afterExport.entryDelta).toBe(0)
    expect(afterExport.showReminder).toBe(false)
  })

  it('detects added items and in-place edits since the last export', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['alpha']))
    URL.createObjectURL = vi.fn(() => 'blob:workspace')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    downloadWorkspaceExport({ now: EXPORTED_AT })

    // In-place replacement with the same length must still count as changed.
    localStorage.setItem('oa_favorites', JSON.stringify(['beta']))
    localStorage.setItem('OpenAgents_history', JSON.stringify([{ id: 'r1' }]))

    const later = new Date('2027-01-05T10:00:00.000Z')
    const health = getWorkspaceHealth({ now: later })

    expect(health.status).toBe('needs-backup')
    expect(health.daysSinceExport).toBe(16)
    expect(health.entryDelta).toBe(1)
    expect(health.changedSections.map((s) => s.id)).toEqual(['favorites', 'runHistory'])
    expect(health.showReminder).toBe(true)
  })

  it('allows silencing and resuming backup reminders cleanly', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['alpha']))

    const { ok, prefs } = setWorkspaceBackupSilenced(true, { now: EXPORTED_AT })
    expect(ok).toBe(true)
    expect(prefs.silenced).toBe(true)
    expect(localStorage.getItem(BACKUP_PREFS_KEY)).toContain('"silenced":true')

    const silencedHealth = getWorkspaceHealth({ now: EXPORTED_AT })
    expect(silencedHealth.silenced).toBe(true)
    expect(silencedHealth.showReminder).toBe(false)

    setWorkspaceBackupSilenced(false, { now: EXPORTED_AT })
    expect(getWorkspaceHealth({ now: EXPORTED_AT }).showReminder).toBe(true)
  })

  it('handles storage read/write errors gracefully', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage blocked')
    })

    const result = setWorkspaceBackupSilenced(true, { now: EXPORTED_AT })
    expect(result.ok).toBe(false)
  })
})
