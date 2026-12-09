import { CredentialProtectionError } from './automationKeyStore'

// ── Versioned vault records ──
//
// The vault is one localStorage entry holding a JSON object that maps an automation id to a
// record. Each record carries its own version, so one record can be read, migrated or rejected
// without touching the others:
//
//   version 0 (never written with a number): the record is the bare ciphertext string, either
//                `v2:<base64>` (device-key AES-GCM) or an older base64 value from the first scheme.
//   version 1: `{ version: 1, ciphertext: <the same string>, updatedAt?: <ms> }`
//
// Reading accepts both. Version 0 entries are wrapped into version 1 without being decrypted
// (the ciphertext is carried over byte for byte). A record that cannot be understood is dropped on
// its own; a record from a newer app version is kept untouched so a rollback or a second tab
// running newer code does not lose it. Nothing here logs or returns key material: log lines carry
// only an error code and the automation id.

export const VAULT_STORAGE_KEY = 'oa_encrypted_vault_v2'
export const VAULT_RECORD_VERSION = 1

const loggedVaultProblems = new Set()

function reportVaultProblem(code, message, automationId) {
  const marker = `${code}:${automationId ?? ''}`
  // Log each distinct problem once per page load: the vault is read often.
  if (loggedVaultProblems.has(marker)) return
  loggedVaultProblems.add(marker)
  console.warn('[automation-vault]', new CredentialProtectionError(code, message))
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** Builds a current-version record around a ciphertext string. */
export function createVaultRecord(ciphertext, updatedAt = Date.now()) {
  return { version: VAULT_RECORD_VERSION, ciphertext, updatedAt }
}

/**
 * Turns whatever is stored for one automation into a current record.
 *
 * @returns {{ record: object|null, status: 'current'|'migrated'|'unsupported'|'corrupt' }}
 */
function normalizeVaultRecord(stored) {
  if (typeof stored === 'string') {
    return stored
      ? { record: { version: VAULT_RECORD_VERSION, ciphertext: stored }, status: 'migrated' }
      : { record: null, status: 'corrupt' }
  }
  if (isPlainObject(stored) && Number.isInteger(stored.version) && stored.version > 0) {
    if (stored.version > VAULT_RECORD_VERSION) return { record: stored, status: 'unsupported' }
    if (typeof stored.ciphertext === 'string' && stored.ciphertext) {
      return { record: stored, status: 'current' }
    }
  }
  return { record: null, status: 'corrupt' }
}

/** The ciphertext of a record, or a typed error when this build cannot read its version. */
export function getVaultRecordCiphertext(record) {
  const { record: current, status } = normalizeVaultRecord(record)
  if (status === 'unsupported') {
    throw new CredentialProtectionError(
      'VAULT_RECORD_UNSUPPORTED_VERSION',
      'This saved key was written by a newer version of the app. Update the app or re-enter the key.'
    )
  }
  if (!current) {
    throw new CredentialProtectionError(
      'VAULT_RECORD_CORRUPT',
      'This saved key is unreadable. Please re-enter it.'
    )
  }
  return current.ciphertext
}

/**
 * Reads the vault, migrating old records and dropping unreadable ones one by one. Never throws.
 * When anything changed, the cleaned vault is written back once so the work is not repeated.
 *
 * @returns {Record<string, object>} automation id -> record
 */
export function loadVault() {
  let raw
  try {
    raw = localStorage.getItem(VAULT_STORAGE_KEY)
  } catch {
    return {}
  }
  if (!raw) return {}

  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    parsed = undefined
  }
  if (!isPlainObject(parsed)) {
    reportVaultProblem(
      'VAULT_CORRUPT',
      'The saved automation key store is unreadable and was treated as empty. Keys must be re-entered.'
    )
    return {}
  }

  const vault = {}
  let changed = false
  for (const [automationId, stored] of Object.entries(parsed)) {
    const { record, status } = normalizeVaultRecord(stored)
    if (status === 'corrupt') {
      changed = true
      reportVaultProblem(
        'VAULT_RECORD_CORRUPT',
        `The saved key for automation "${automationId}" is unreadable and was removed. Please re-enter it.`,
        automationId
      )
      continue
    }
    if (status === 'migrated') changed = true
    if (status === 'unsupported') {
      reportVaultProblem(
        'VAULT_RECORD_UNSUPPORTED_VERSION',
        `The saved key for automation "${automationId}" was written by a newer app version and was left untouched.`,
        automationId
      )
    }
    vault[automationId] = record
  }

  if (changed) saveVault(vault)
  return vault
}

export function saveVault(vault) {
  try {
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault))
  } catch {}
}
