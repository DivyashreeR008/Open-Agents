import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  WORKSPACE_EXPORT_APP,
  WORKSPACE_EXPORT_NOTES,
  WORKSPACE_EXPORT_VERSION,
  WORKSPACE_EXCLUDED_STORES,
  collectWorkspaceExport,
  downloadWorkspaceExport,
  serializeWorkspaceExport,
  workspaceExportFilename,
} from './workspaceExport'
import { saveBattle } from './battleResults'
import { submitListingReport } from './marketplaceReports'

const EXPORTED_AT = new Date('2026-12-16T09:00:00.000Z')

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  delete URL.createObjectURL
  delete URL.revokeObjectURL
})

describe('workspace export document', () => {
  it('groups the datasets that exist and omits the ones that do not', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['alpha', 'beta']))
    localStorage.setItem('OpenAgents_history', JSON.stringify([{ id: 'run-1', prompt: 'hi' }]))
    localStorage.setItem('oa_theme', 'dark')

    const doc = collectWorkspaceExport({ now: EXPORTED_AT })

    expect(doc.app).toBe(WORKSPACE_EXPORT_APP)
    expect(doc.schemaVersion).toBe(WORKSPACE_EXPORT_VERSION)
    expect(doc.exportedAt).toBe('2026-12-16T09:00:00.000Z')
    expect(doc.data.favorites).toEqual({ oa_favorites: ['alpha', 'beta'] })
    expect(doc.data.runHistory).toEqual({ OpenAgents_history: [{ id: 'run-1', prompt: 'hi' }] })
    // A value that is not JSON is kept verbatim instead of being dropped.
    expect(doc.data.preferences).toEqual({ oa_theme: 'dark' })
    expect(doc.data.marketplace).toBeUndefined()
    expect(doc.summary.map((section) => section.id)).toEqual([
      'favorites',
      'runHistory',
      'preferences',
    ])
    expect(doc.summary.find((section) => section.id === 'favorites')).toEqual({
      id: 'favorites',
      label: 'Favorite agents',
      entries: 2,
    })
    expect(doc.totalEntries).toBe(3)
  })

  it('exports the missed-runs banner dismissal preference under its live key', () => {
    localStorage.setItem('oa_missed_runs_banner_dismissed_at', '1765866000000')

    const doc = collectWorkspaceExport({ now: EXPORTED_AT })

    expect(doc.data.preferences).toEqual({
      oa_missed_runs_banner_dismissed_at: 1765866000000,
    })
  })

  it('includes oa_marketplace_reports in marketplace when stored directly or per record', () => {
    localStorage.setItem('oa_marketplace_listings', JSON.stringify([{ id: 'mkt-1' }]))
    localStorage.setItem(
      'oa_marketplace_reports',
      JSON.stringify({
        'mkt-1': { listingId: 'mkt-1', reason: 'spam', details: 'Duplicate listing' },
      })
    )

    const monolithicDoc = collectWorkspaceExport({ now: EXPORTED_AT })
    expect(monolithicDoc.data.marketplace.oa_marketplace_reports).toEqual({
      'mkt-1': { listingId: 'mkt-1', reason: 'spam', details: 'Duplicate listing' },
    })
    expect(monolithicDoc.summary.find((section) => section.id === 'marketplace')).toEqual({
      id: 'marketplace',
      label: 'Marketplace activity',
      entries: 2,
    })
    expect(monolithicDoc.totalEntries).toBe(2)

    localStorage.clear()
    const reportResult = submitListingReport(
      'mkt_saved_1',
      { reason: 'broken', details: 'Import fails' },
      { requireListing: false }
    )
    expect(reportResult.ok).toBe(true)

    const perRecordDoc = collectWorkspaceExport({ now: EXPORTED_AT })
    expect(perRecordDoc.data.marketplace.oa_marketplace_reports).toEqual({
      mkt_saved_1: expect.objectContaining({
        listingId: 'mkt_saved_1',
        reason: 'broken',
        details: 'Import fails',
      }),
    })
    expect(perRecordDoc.summary.find((section) => section.id === 'marketplace')).toEqual({
      id: 'marketplace',
      label: 'Marketplace activity',
      entries: 1,
    })
    expect(perRecordDoc.totalEntries).toBe(1)
  })

  it('includes oa_battle_results in the Saved battles section and keeps secrets excluded', () => {
    saveBattle({
      id: 'battle-1',
      agent: { id: 'writer', name: 'Writer', outputType: 'markdown' },
      results: { openai: { status: 'done', content: 'Draft 1', error: null, duration: 120 } },
      firstFinisher: 'openai',
      apiKeys: { openai: 'sk-battle-secret' },
      inputs: { topic: 'Private prompt' },
    })
    saveBattle({
      id: 'battle-2',
      agent: { id: 'coder', name: 'Coder', outputType: 'text' },
      results: { gemini: { status: 'done', content: 'Snippet', error: null, duration: 95 } },
      firstFinisher: 'gemini',
    })

    const doc = collectWorkspaceExport({ now: EXPORTED_AT })
    const text = serializeWorkspaceExport(doc)

    expect(doc.data.battles.oa_battle_results).toHaveLength(2)
    expect(doc.data.battles.oa_battle_results.map((entry) => entry.id)).toEqual([
      'battle-2',
      'battle-1',
    ])
    expect(doc.summary.find((section) => section.id === 'battles')).toEqual({
      id: 'battles',
      label: 'Saved battles',
      entries: 2,
    })
    expect(doc.totalEntries).toBe(2)
    expect(doc.excluded).toEqual(WORKSPACE_EXCLUDED_STORES)
    expect(doc.notes).toEqual(WORKSPACE_EXPORT_NOTES)
    expect(text).not.toContain('sk-battle-secret')
    expect(text).not.toContain('Private prompt')
  })

  it('omits missing report and battle keys instead of writing null', () => {
    localStorage.setItem('oa_marketplace_listings', JSON.stringify([{ id: 'mkt-1' }]))

    const doc = collectWorkspaceExport({ now: EXPORTED_AT })

    expect(doc.data.marketplace).toEqual({ oa_marketplace_listings: [{ id: 'mkt-1' }] })
    expect(Object.hasOwn(doc.data.marketplace, 'oa_marketplace_reports')).toBe(false)
    expect(doc.data.battles).toBeUndefined()
    expect(doc.summary.find((section) => section.id === 'battles')).toBeUndefined()
  })

  it('returns an empty workspace without inventing sections', () => {
    const doc = collectWorkspaceExport({ now: EXPORTED_AT })

    expect(doc.data).toEqual({})
    expect(doc.summary).toEqual([])
    expect(doc.totalEntries).toBe(0)
    expect(doc.notes.length).toBeGreaterThan(0)
  })

  it('never includes provider keys or the encrypted vault', () => {
    localStorage.setItem('oa_encrypted_vault_v2', JSON.stringify({ wrapped: 'secret' }))
    localStorage.setItem('OpenAgents_openai_key', JSON.stringify({ key: 'sk-live-secret' }))
    localStorage.setItem('oa_favorites', JSON.stringify(['alpha']))

    const doc = collectWorkspaceExport({ now: EXPORTED_AT })
    const text = serializeWorkspaceExport(doc)

    expect(text).not.toContain('sk-live-secret')
    expect(text).not.toContain('wrapped')
    expect(doc.excluded).toEqual(WORKSPACE_EXCLUDED_STORES)
    expect(Object.keys(doc.data)).toEqual(['favorites'])
  })

  it('survives storage that refuses to be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    const doc = collectWorkspaceExport({ now: EXPORTED_AT })
    expect(doc.data).toEqual({})
    expect(doc.totalEntries).toBe(0)
  })

  it('serializes indented JSON ending with a newline', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['alpha']))

    const text = serializeWorkspaceExport(collectWorkspaceExport({ now: EXPORTED_AT }))

    expect(text.endsWith('\n')).toBe(true)
    expect(text).toContain('\n  "app": "open-agents"')
    expect(JSON.parse(text).data.favorites.oa_favorites).toEqual(['alpha'])
  })
})

describe('workspace export file', () => {
  it('names the file by UTC date', () => {
    expect(workspaceExportFilename(new Date('2026-12-16T23:30:00.000Z'))).toBe(
      'open-agents-workspace-2026-12-16.json'
    )
    expect(workspaceExportFilename(new Date('not a date'))).toMatch(
      /^open-agents-workspace-\d{4}-\d{2}-\d{2}\.json$/
    )
  })

  it('downloads one JSON file and revokes the object URL', async () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['alpha', 'beta']))
    let blob
    URL.createObjectURL = vi.fn((created) => {
      blob = created
      return 'blob:workspace'
    })
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    const { filename, document } = downloadWorkspaceExport({ now: EXPORTED_AT })

    expect(filename).toBe('open-agents-workspace-2026-12-16.json')
    expect(blob.type).toBe('application/json')
    expect(click).toHaveBeenCalledTimes(1)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:workspace')
    const written = JSON.parse(await blob.text())
    expect(written.data.favorites.oa_favorites).toEqual(['alpha', 'beta'])
    expect(written).toEqual(document)
  })
})
