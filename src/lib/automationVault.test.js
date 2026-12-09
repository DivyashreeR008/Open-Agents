// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const VAULT_KEY = 'oa_encrypted_vault_v2'
const SECRET = 'sk-vault-migration-secret-value'

function createFakeIndexedDB() {
  const records = new Map()
  const database = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => ({}),
    close: () => {},
    transaction: () => {
      const transaction = { error: null }
      transaction.objectStore = () => ({
        get: (key) => {
          const request = {}
          queueMicrotask(() => {
            request.result = records.get(key)
            request.onsuccess?.()
            if (records.get(key)) queueMicrotask(() => transaction.oncomplete?.())
          })
          return request
        },
        add: (record) => {
          records.set(record.id, record)
          queueMicrotask(() => transaction.oncomplete?.())
        },
      })
      return transaction
    },
  }
  return {
    open: () => {
      const request = { result: database }
      queueMicrotask(() => request.onsuccess?.())
      return request
    },
  }
}

let warn
let service
let vault

const readVault = () => JSON.parse(localStorage.getItem(VAULT_KEY))
const loggedText = () => JSON.stringify(warn.mock.calls.map((call) => call.map(String)))

beforeEach(async () => {
  localStorage.clear()
  vi.resetModules()
  vi.unstubAllGlobals()
  vi.stubGlobal('crypto', webcrypto)
  vi.stubGlobal('indexedDB', createFakeIndexedDB())
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  service = await import('./automationsService')
  vault = await import('./automationVault')
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('automation vault record versioning', () => {
  it('writes every new key as a version 1 record without plaintext', async () => {
    await service.storeAutomationKey('job-1', SECRET)

    const record = readVault()['job-1']
    expect(record.version).toBe(1)
    expect(record.ciphertext).toMatch(/^v2:/)
    expect(typeof record.updatedAt).toBe('number')
    expect(localStorage.getItem(VAULT_KEY)).not.toContain(SECRET)
    await expect(service.retrieveAutomationKey('job-1')).resolves.toBe(SECRET)
  })

  it('reads a record written before versioning (bare v2 string) and wraps it losslessly', async () => {
    await service.storeAutomationKey('job-1', SECRET)
    const ciphertext = readVault()['job-1'].ciphertext
    localStorage.setItem(VAULT_KEY, JSON.stringify({ 'job-1': ciphertext }))

    await expect(service.retrieveAutomationKey('job-1')).resolves.toBe(SECRET)

    expect(readVault()['job-1']).toEqual({ version: 1, ciphertext })
    expect(warn).not.toHaveBeenCalled()
  })

  it('migrates each old record independently and keeps current ones as they are', async () => {
    await service.storeAutomationKey('current', SECRET)
    const current = readVault().current
    const oldCiphertext = current.ciphertext
    localStorage.setItem(
      VAULT_KEY,
      JSON.stringify({ current, old: oldCiphertext, legacyBase64: btoa('x'.repeat(40)) })
    )

    const loaded = vault.loadVault()

    expect(loaded.current).toEqual(current)
    expect(loaded.old).toEqual({ version: 1, ciphertext: oldCiphertext })
    expect(loaded.legacyBase64.version).toBe(1)
    expect(readVault()).toEqual(loaded)
  })

  it('is stable: loading an already migrated vault does not rewrite it', async () => {
    await service.storeAutomationKey('job-1', SECRET)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    vault.loadVault()
    vault.loadVault()

    expect(setItem).not.toHaveBeenCalled()
  })

  it('wraps a first-generation value and still asks for re-entry instead of guessing', async () => {
    // This value does not authenticate under the legacy scheme, so it is wrapped (not dropped) and
    // reported as needing re-entry.
    localStorage.setItem(VAULT_KEY, JSON.stringify({ job: btoa(SECRET) }))

    await expect(service.retrieveAutomationKey('job')).rejects.toMatchObject({
      code: 'LEGACY_KEY_REENTRY_REQUIRED',
    })
    expect(readVault().job).toEqual({ version: 1, ciphertext: btoa(SECRET) })
  })
})

describe('automation vault corrupt and unsupported records', () => {
  it.each([
    ['null', null],
    ['a number', 42],
    ['an empty string', ''],
    ['an array', ['v2:abc']],
    ['an object without ciphertext', { version: 1 }],
    ['an object with a non-string ciphertext', { version: 1, ciphertext: { a: 1 } }],
    ['an object with an empty ciphertext', { version: 1, ciphertext: '' }],
    ['an object with no version', { ciphertext: 'v2:abc' }],
    ['an object with version zero', { version: 0, ciphertext: 'v2:abc' }],
    ['an object with a fractional version', { version: 1.5, ciphertext: 'v2:abc' }],
    ['an object with a negative version', { version: -1, ciphertext: 'v2:abc' }],
  ])('drops only the record that is %s and keeps the others', async (_label, bad) => {
    await service.storeAutomationKey('good', SECRET)
    const good = readVault().good
    localStorage.setItem(VAULT_KEY, JSON.stringify({ good, bad }))

    const loaded = vault.loadVault()

    expect(Object.keys(loaded)).toEqual(['good'])
    expect(Object.keys(readVault())).toEqual(['good'])
    await expect(service.retrieveAutomationKey('good')).resolves.toBe(SECRET)
    await expect(service.retrieveAutomationKey('bad')).resolves.toBe('')
  })

  it('logs a typed error with a code and the automation id, and no key material', async () => {
    await service.storeAutomationKey('good', SECRET)
    const good = readVault().good
    localStorage.setItem(
      VAULT_KEY,
      JSON.stringify({ good, bad: { version: 1, ciphertext: 7, note: SECRET } })
    )

    vault.loadVault()

    expect(warn).toHaveBeenCalledTimes(1)
    const [prefix, error] = warn.mock.calls[0]
    expect(prefix).toBe('[automation-vault]')
    expect(error).toMatchObject({ name: 'CredentialProtectionError', code: 'VAULT_RECORD_CORRUPT' })
    expect(error.message).toContain('"bad"')
    expect(loggedText()).not.toContain(SECRET)
    expect(loggedText()).not.toContain(good.ciphertext)
  })

  it('logs each distinct problem once per page load, not on every read', () => {
    localStorage.setItem(VAULT_KEY, JSON.stringify({ bad: null }))
    vault.loadVault()
    localStorage.setItem(VAULT_KEY, JSON.stringify({ bad: null }))
    vault.loadVault()

    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('treats an unparseable vault as empty with a typed log and no exception', async () => {
    localStorage.setItem(VAULT_KEY, '{not json v2:abcdef')

    expect(vault.loadVault()).toEqual({})
    await expect(service.retrieveAutomationKey('anything')).resolves.toBe('')

    expect(warn.mock.calls[0][1]).toMatchObject({ code: 'VAULT_CORRUPT' })
    expect(loggedText()).not.toContain('abcdef')
  })

  it.each([
    ['an array', '[]'],
    ['a string', '"v2:abc"'],
    ['null', 'null'],
    ['a number', '5'],
  ])('treats a vault that is %s as empty', (_label, raw) => {
    localStorage.setItem(VAULT_KEY, raw)
    expect(vault.loadVault()).toEqual({})
    expect(warn.mock.calls[0][1]).toMatchObject({ code: 'VAULT_CORRUPT' })
  })

  it('keeps a record from a newer version untouched and reports it as unsupported', async () => {
    const future = { version: 2, payload: { sealed: 'opaque' } }
    await service.storeAutomationKey('good', SECRET)
    localStorage.setItem(VAULT_KEY, JSON.stringify({ good: readVault().good, future }))

    const loaded = vault.loadVault()

    expect(loaded.future).toEqual(future)
    expect(readVault().future).toEqual(future)
    await expect(service.retrieveAutomationKey('future')).rejects.toMatchObject({
      name: 'CredentialProtectionError',
      code: 'VAULT_RECORD_UNSUPPORTED_VERSION',
    })
    await expect(service.retrieveAutomationKey('good')).resolves.toBe(SECRET)
    expect(warn.mock.calls[0][1]).toMatchObject({ code: 'VAULT_RECORD_UNSUPPORTED_VERSION' })
  })

  it('keeps a newer-version record when another key is saved or removed', async () => {
    const future = { version: 2, payload: 'opaque' }
    localStorage.setItem(VAULT_KEY, JSON.stringify({ future }))

    await service.storeAutomationKey('mine', SECRET)
    service.removeAutomationKey('mine')

    expect(readVault()).toEqual({ future })
  })

  it('does not produce an unhandled rejection when a corrupt record is read', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    localStorage.setItem(VAULT_KEY, JSON.stringify({ bad: { version: 1, ciphertext: null } }))

    await expect(service.retrieveAutomationKey('bad')).resolves.toBe('')
    await new Promise((resolve) => setTimeout(resolve, 0))

    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })

  it('getVaultRecordCiphertext throws typed errors for unreadable and newer records', () => {
    expect(vault.getVaultRecordCiphertext({ version: 1, ciphertext: 'v2:abc' })).toBe('v2:abc')
    expect(() => vault.getVaultRecordCiphertext({ version: 9 })).toThrow(
      expect.objectContaining({ code: 'VAULT_RECORD_UNSUPPORTED_VERSION' })
    )
    expect(() => vault.getVaultRecordCiphertext({ version: 1 })).toThrow(
      expect.objectContaining({ code: 'VAULT_RECORD_CORRUPT' })
    )
  })

  it('survives a blocked localStorage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(vault.loadVault()).toEqual({})
  })
})
