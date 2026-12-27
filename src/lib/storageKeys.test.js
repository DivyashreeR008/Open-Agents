import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { cleanupObsoleteStorage } from './storageCleanup'
import {
  GRANDFATHERED_STORAGE_KEYS,
  LOCAL_STORAGE_KEYS,
  NON_STORAGE_IDENTIFIERS,
  isCanonicalStorageKey,
  listAllRegisteredKeys,
  validateStorageRegistry,
} from './storageKeys'

function sourceFiles(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name)
    const normalized = path.replace(/\\/g, '/')
    if (statSync(path).isDirectory()) {
      if (normalized === 'src/agents' || normalized === 'src/test') return []
      return sourceFiles(path)
    }
    return /\.(js|jsx)$/.test(name) && !/\.test\./.test(name) ? [path] : []
  })
}

function discoverStorageLiterals() {
  const keys = new Set()
  const files = [...sourceFiles('src'), 'public/theme-init.js']
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(
      /['"](oa_[a-z0-9_]+|OpenAgents_[a-z0-9_]+|open-agents-[a-z0-9-]+|recentAgents|sidebar-category-collapsed-state)['"]/g
    )) {
      if (!NON_STORAGE_IDENTIFIERS.has(match[1])) keys.add(match[1])
    }
  }
  return [...keys].sort()
}

describe('storageKeys registry (#273)', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('passes all naming, uniqueness, and prefix-collision invariants', () => {
    expect(validateStorageRegistry()).toEqual([])
  })

  it('registers every app-owned storage key literal found in source code', () => {
    const registered = listAllRegisteredKeys()
    const discovered = discoverStorageLiterals()
    expect(discovered.length).toBeGreaterThan(25)
    for (const key of discovered) {
      expect(
        registered.has(key),
        `Unregistered storage key "${key}" found in source; register it in src/lib/storageKeys.js`
      ).toBe(true)
    }
  })

  it('documents every grandfathered non-canonical key with a convention note', () => {
    for (const [key, note] of Object.entries(GRANDFATHERED_STORAGE_KEYS)) {
      expect(typeof note, `Missing note for ${key}`).toBe('string')
      expect(note.length).toBeGreaterThan(10)
    }
    expect(Object.keys(GRANDFATHERED_STORAGE_KEYS)).toContain('recentAgents')
    expect(Object.keys(GRANDFATHERED_STORAGE_KEYS)).toContain('sidebar-category-collapsed-state')
    expect(Object.keys(GRANDFATHERED_STORAGE_KEYS)).toContain('open-agents-workflows')
    expect(Object.keys(GRANDFATHERED_STORAGE_KEYS)).toContain('OpenAgents_history')
  })

  it('validates canonical oa_<snake_case> key names and prefixes', () => {
    expect(isCanonicalStorageKey('oa_search_history_v1')).toBe(true)
    expect(isCanonicalStorageKey('oa_theme')).toBe(true)
    expect(isCanonicalStorageKey('OpenAgents_history')).toBe(false)
    expect(isCanonicalStorageKey('recentAgents')).toBe(false)
    expect(isCanonicalStorageKey('oa_apikey_', { prefix: true })).toBe(true)
    expect(isCanonicalStorageKey('oa_apikey', { prefix: true })).toBe(false)
  })

  it('detects duplicate entries, invalid canonical names, cross-store shadowing, and prefix collisions', () => {
    const duplicateErrors = validateStorageRegistry([
      { key: 'oa_demo', store: 'localStorage', owner: 'a.js', status: 'canonical' },
      { key: 'oa_demo', store: 'localStorage', owner: 'b.js', status: 'canonical' },
    ])
    expect(duplicateErrors.some((e) => e.includes('Duplicate'))).toBe(true)

    const namingErrors = validateStorageRegistry([
      { key: 'myCustomKey', store: 'localStorage', owner: 'a.js', status: 'canonical' },
    ])
    expect(namingErrors.some((e) => e.includes('must match'))).toBe(true)

    const shadowErrors = validateStorageRegistry([
      { key: 'oa_shared', store: 'localStorage', owner: 'a.js', status: 'canonical' },
      { key: 'oa_shared', store: 'sessionStorage', owner: 'b.js', status: 'canonical' },
    ])
    expect(shadowErrors.some((e) => e.includes('Cross-store shadowing'))).toBe(true)

    const prefixErrors = validateStorageRegistry([
      { key: 'oa_key_', store: 'sessionPrefix', owner: 'a.js', status: 'canonical' },
      { key: 'oa_key_extra', store: 'sessionStorage', owner: 'b.js', status: 'canonical' },
    ])
    expect(prefixErrors.some((e) => e.includes('collides with dynamic prefix'))).toBe(true)

    const overlapErrors = validateStorageRegistry([
      { key: 'oa_token_', store: 'sessionPrefix', owner: 'a.js', status: 'canonical' },
      { key: 'oa_token_meta_', store: 'sessionPrefix', owner: 'b.js', status: 'canonical' },
    ])
    expect(overlapErrors.some((e) => e.includes('overlaps with'))).toBe(true)
  })

  it('prevents cleanupObsoleteStorage from deleting recently added active keys', () => {
    expect(LOCAL_STORAGE_KEYS.has('oa_marketplace_reports')).toBe(true)
    expect(LOCAL_STORAGE_KEYS.has('oa_search_history_v1')).toBe(true)
    expect(LOCAL_STORAGE_KEYS.has('oa_run_notification_privacy')).toBe(true)

    localStorage.setItem('oa_marketplace_reports', '{"a":{"reason":"spam"}}')
    localStorage.setItem('oa_search_history_v1', '[{"query":"sql"}]')
    localStorage.setItem('oa_run_notification_privacy', 'detailed')
    localStorage.setItem('oa_unknown_stale_flag', '1')

    const result = cleanupObsoleteStorage({ force: true })

    expect(result.removedLocal).toEqual(['oa_unknown_stale_flag'])
    expect(localStorage.getItem('oa_marketplace_reports')).toBe('{"a":{"reason":"spam"}}')
    expect(localStorage.getItem('oa_search_history_v1')).toBe('[{"query":"sql"}]')
    expect(localStorage.getItem('oa_run_notification_privacy')).toBe('detailed')
  })
})
