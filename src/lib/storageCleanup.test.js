import { describe, it, expect, beforeEach } from 'vitest'
import {
  cleanupObsoleteStorage,
  RECOGNIZED_LOCAL_STORAGE_KEYS,
  STORAGE_SCHEMA_VERSION,
  STORAGE_SCHEMA_VERSION_KEY,
} from './storageCleanup'

describe('storageCleanup (#266)', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('removes obsolete earlier-version entries while preserving active feature data and Supabase keys', () => {
    localStorage.setItem('oa_automations_v1', '[{"id":"old"}]')
    localStorage.setItem('oa_encrypted_vault_v1', '{"old":"cipher"}')
    localStorage.setItem('OpenAgents_theme', 'dark')
    localStorage.setItem('oa_unrecognized_legacy_flag', '1')

    // Active keys and third-party auth keys that must survive
    localStorage.setItem('oa_automations_v2', '[{"id":"live"}]')
    localStorage.setItem('oa_automation_scheduler_lease_v1', '{"tabId":"t1"}')
    localStorage.setItem('OpenAgents_history', '[{"id":"run-1"}]')
    localStorage.setItem('oa_theme', 'dark')
    localStorage.setItem('sb-demo-auth-token', '{"access_token":"tok"}')
    localStorage.setItem('OpenAgents_openai_key', 'sk-legacy-migrate')

    sessionStorage.setItem('oa_legacy_session_cache', 'stale')
    sessionStorage.setItem('oa_apikey_openai', '{"key":"sk-live","expiresAt":9999999999999}')
    sessionStorage.setItem('OpenAgents_gemini_key', '{"key":"AIza-live","expiresAt":9999999999999}')

    const result = cleanupObsoleteStorage()

    expect(result.version).toBe(STORAGE_SCHEMA_VERSION)
    expect(result.removedLocal).toEqual(
      expect.arrayContaining([
        'oa_automations_v1',
        'oa_encrypted_vault_v1',
        'OpenAgents_theme',
        'oa_unrecognized_legacy_flag',
      ])
    )
    expect(result.removedSession).toEqual(['oa_legacy_session_cache'])

    // Obsolete entries are gone
    expect(localStorage.getItem('oa_automations_v1')).toBeNull()
    expect(localStorage.getItem('oa_encrypted_vault_v1')).toBeNull()
    expect(localStorage.getItem('OpenAgents_theme')).toBeNull()
    expect(localStorage.getItem('oa_unrecognized_legacy_flag')).toBeNull()
    expect(sessionStorage.getItem('oa_legacy_session_cache')).toBeNull()

    // Active entries, migratable keys, and third-party keys remain intact
    expect(localStorage.getItem('oa_automations_v2')).toBe('[{"id":"live"}]')
    expect(localStorage.getItem('oa_automation_scheduler_lease_v1')).toBe('{"tabId":"t1"}')
    expect(localStorage.getItem('OpenAgents_history')).toBe('[{"id":"run-1"}]')
    expect(localStorage.getItem('oa_theme')).toBe('dark')
    expect(localStorage.getItem('sb-demo-auth-token')).toBe('{"access_token":"tok"}')
    expect(localStorage.getItem('OpenAgents_openai_key')).toBe('sk-legacy-migrate')
    expect(sessionStorage.getItem('oa_apikey_openai')).toBeTruthy()
    expect(sessionStorage.getItem('OpenAgents_gemini_key')).toBeTruthy()
    expect(localStorage.getItem(STORAGE_SCHEMA_VERSION_KEY)).toBe(String(STORAGE_SCHEMA_VERSION))
  })

  it('is idempotent once upgraded to the current schema version', () => {
    cleanupObsoleteStorage()
    localStorage.setItem('oa_automations_v1', 'should-not-sweep-again-without-upgrade')

    const second = cleanupObsoleteStorage()
    expect(second.removedLocal).toEqual([])
    expect(localStorage.getItem('oa_automations_v1')).toBe('should-not-sweep-again-without-upgrade')
  })

  it('registers every active storage key', () => {
    expect(RECOGNIZED_LOCAL_STORAGE_KEYS.has('oa_automations_v2')).toBe(true)
    expect(RECOGNIZED_LOCAL_STORAGE_KEYS.has('oa_encrypted_vault_v2')).toBe(true)
    expect(RECOGNIZED_LOCAL_STORAGE_KEYS.has('oa_automation_scheduler_lease_v1')).toBe(true)
  })
})
