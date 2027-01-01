import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  WORKSPACE_EXPORT_APP,
  WORKSPACE_EXPORT_VERSION,
  collectWorkspaceExport,
  serializeWorkspaceExport,
} from './workspaceExport'
import {
  MAX_WORKSPACE_IMPORT_BYTES,
  applyWorkspaceImport,
  parseWorkspaceImport,
} from './workspaceImport'

const makeExportText = (overrides = {}) =>
  JSON.stringify({
    app: WORKSPACE_EXPORT_APP,
    schemaVersion: WORKSPACE_EXPORT_VERSION,
    exportedAt: '2026-12-16T09:00:00.000Z',
    data: {
      favorites: { oa_favorites: ['alpha', 'beta'] },
    },
    ...overrides,
  })

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('parseWorkspaceImport', () => {
  it('round-trips a real export document', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['alpha', 'beta']))
    localStorage.setItem('oa_theme', 'dark')
    localStorage.setItem('OpenAgents_history', JSON.stringify([{ id: 'r1', prompt: 'hi' }]))

    const text = serializeWorkspaceExport(collectWorkspaceExport())
    localStorage.clear()

    const parsed = parseWorkspaceImport(text)
    expect(parsed.ok).toBe(true)
    expect(parsed.sections.map((s) => s.id)).toEqual(['favorites', 'runHistory', 'preferences'])
    expect(parsed.totalIncomingEntries).toBe(4)
    expect(parsed.totalExistingEntries).toBe(0)
    expect(parsed.skippedKeys).toEqual([])
  })

  it('rejects empty, malformed, oversized, and invalid documents', () => {
    expect(parseWorkspaceImport('').ok).toBe(false)
    expect(parseWorkspaceImport('{not json').ok).toBe(false)
    expect(parseWorkspaceImport('[]').ok).toBe(false)
    expect(parseWorkspaceImport(makeExportText({ app: 'other-app' })).ok).toBe(false)
    expect(parseWorkspaceImport(makeExportText({ schemaVersion: 99 })).ok).toBe(false)
    expect(parseWorkspaceImport(makeExportText({ data: null })).ok).toBe(false)
    expect(parseWorkspaceImport(makeExportText({ data: { favorites: 'bad' } })).ok).toBe(false)
    expect(parseWorkspaceImport(makeExportText({ data: {} })).ok).toBe(false)

    const huge = ' '.repeat(MAX_WORKSPACE_IMPORT_BYTES + 1)
    expect(parseWorkspaceImport(huge).ok).toBe(false)
  })

  it('ignores excluded secrets and unknown keys', () => {
    const text = makeExportText({
      data: {
        favorites: {
          oa_favorites: ['alpha'],
          OpenAgents_openai_key: 'sk-injected',
          unknown_key: 'nope',
        },
        unknownSection: { foo: 'bar' },
      },
    })

    const parsed = parseWorkspaceImport(text)
    expect(parsed.ok).toBe(true)
    expect(Object.keys(parsed.entries)).toEqual(['oa_favorites'])
    expect(parsed.skippedKeys).toContain('OpenAgents_openai_key')
    expect(parsed.skippedKeys).toContain('unknown_key')
    expect(parsed.skippedKeys).toContain('unknownSection')
  })
})

describe('applyWorkspaceImport', () => {
  it('restores onto a fresh profile and preserves raw string preferences', () => {
    const text = makeExportText({
      data: {
        favorites: { oa_favorites: ['alpha'] },
        preferences: { oa_theme: 'dark', OpenAgents_default_provider: 'openai' },
      },
    })

    const parsed = parseWorkspaceImport(text)
    const result = applyWorkspaceImport(parsed, { mode: 'merge' })

    expect(result.ok).toBe(true)
    expect(result.partial).toBe(false)
    expect(JSON.parse(localStorage.getItem('oa_favorites'))).toEqual(['alpha'])
    // Raw string preference must not be double-JSON-encoded.
    expect(localStorage.getItem('oa_theme')).toBe('dark')
    expect(localStorage.getItem('OpenAgents_default_provider')).toBe('openai')
  })

  it('merges ID arrays, record arrays by id, and object maps', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['beta', 'gamma']))
    localStorage.setItem(
      'OpenAgents_history',
      JSON.stringify([
        { id: 'r1', prompt: 'old' },
        { id: 'r2', prompt: 'keep' },
      ])
    )
    localStorage.setItem('oa_ratings', JSON.stringify({ a: 4, b: 3 }))

    const text = makeExportText({
      data: {
        favorites: { oa_favorites: ['alpha', 'beta'] },
        runHistory: { OpenAgents_history: [{ id: 'r1', prompt: 'new' }] },
        ratings: { oa_ratings: { b: 5, c: 4 } },
      },
    })

    const result = applyWorkspaceImport(parseWorkspaceImport(text), { mode: 'merge' })
    expect(result.ok).toBe(true)
    expect(JSON.parse(localStorage.getItem('oa_favorites'))).toEqual(['alpha', 'beta', 'gamma'])
    expect(JSON.parse(localStorage.getItem('OpenAgents_history'))).toEqual([
      { id: 'r1', prompt: 'new' },
      { id: 'r2', prompt: 'keep' },
    ])
    expect(JSON.parse(localStorage.getItem('oa_ratings'))).toEqual({ a: 4, b: 5, c: 4 })
  })

  it('replaces known workspace keys without touching excluded secrets', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['old']))
    localStorage.setItem('oa_theme', 'light')
    localStorage.setItem('oa_encrypted_vault_v2', JSON.stringify({ secret: true }))

    const text = makeExportText({
      data: {
        favorites: { oa_favorites: ['fresh'] },
      },
    })

    const result = applyWorkspaceImport(parseWorkspaceImport(text), { mode: 'replace' })
    expect(result.ok).toBe(true)
    expect(JSON.parse(localStorage.getItem('oa_favorites'))).toEqual(['fresh'])
    expect(localStorage.getItem('oa_theme')).toBeNull()
    expect(result.removedKeys).toContain('oa_theme')
    expect(localStorage.getItem('oa_encrypted_vault_v2')).toBe(JSON.stringify({ secret: true }))
  })

  it('reports partial failure when storage throws on one key', () => {
    const text = makeExportText({
      data: {
        favorites: { oa_favorites: ['alpha'] },
        preferences: { oa_theme: 'dark' },
      },
    })
    const parsed = parseWorkspaceImport(text)

    const originalSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === 'oa_theme') {
        const err = new Error('QuotaExceededError')
        err.name = 'QuotaExceededError'
        throw err
      }
      return originalSetItem.call(this, key, value)
    })

    const result = applyWorkspaceImport(parsed, { mode: 'merge' })
    expect(result.ok).toBe(true)
    expect(result.partial).toBe(true)
    expect(result.restoredKeys).toEqual(['oa_favorites'])
    expect(result.failedKeys).toEqual(['oa_theme'])
  })

  it('returns failure when storage is completely unavailable', () => {
    const parsed = parseWorkspaceImport(makeExportText())
    const result = applyWorkspaceImport(parsed, { mode: 'merge', storage: null })
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/unavailable/i)
  })

  it('rolls back original values when Replace fails mid-write', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['orig-fav']))
    localStorage.setItem('oa_theme', 'light')
    localStorage.setItem('oa_encrypted_vault_v2', JSON.stringify({ secret: true }))

    const text = makeExportText({
      data: {
        favorites: { oa_favorites: ['new-fav'] },
        preferences: { oa_theme: 'dark' },
      },
    })
    const parsed = parseWorkspaceImport(text)

    const originalSetItem = Storage.prototype.setItem
    let failedOnce = false
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === 'oa_theme' && !failedOnce) {
        failedOnce = true
        throw new Error('QuotaExceededError')
      }
      return originalSetItem.call(this, key, value)
    })

    const result = applyWorkspaceImport(parsed, { mode: 'replace' })
    expect(result.ok).toBe(false)
    expect(result.rolledBack).toBe(true)
    expect(result.rollbackFailedKeys).toEqual([])
    expect(result.error).toMatch(/restored/i)
    expect(JSON.parse(localStorage.getItem('oa_favorites'))).toEqual(['orig-fav'])
    expect(localStorage.getItem('oa_theme')).toBe('light')
    expect(localStorage.getItem('oa_encrypted_vault_v2')).toBe(JSON.stringify({ secret: true }))
  })

  it('reports incomplete rollback accurately without touching excluded secrets', () => {
    localStorage.setItem('oa_favorites', JSON.stringify(['orig-fav']))
    localStorage.setItem('oa_theme', 'light')
    localStorage.setItem('OpenAgents_openai_key', JSON.stringify({ key: 'sk-keep' }))

    const text = makeExportText({
      data: {
        favorites: { oa_favorites: ['new-fav'] },
        preferences: { oa_theme: 'dark' },
      },
    })
    const parsed = parseWorkspaceImport(text)

    const originalSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === 'oa_theme' || key === 'oa_favorites') {
        if (value === JSON.stringify(['orig-fav']) || key === 'oa_theme') {
          throw new Error('Storage write failed')
        }
      }
      return originalSetItem.call(this, key, value)
    })

    const result = applyWorkspaceImport(parsed, { mode: 'replace' })
    expect(result.ok).toBe(false)
    expect(result.rolledBack).toBe(false)
    expect(result.partial).toBe(true)
    expect(result.rollbackFailedKeys).toContain('oa_favorites')
    expect(result.error).toMatch(/incomplete/i)
    expect(localStorage.getItem('OpenAgents_openai_key')).toBe(JSON.stringify({ key: 'sk-keep' }))
  })
})
