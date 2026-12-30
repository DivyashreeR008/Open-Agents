import { AUTOMATION_MISSING_API_KEY_MESSAGE } from './apiKeyMessages'
import { supabase, isSupabaseConfigured } from './supabase'
import { runAgent } from './llmAdapter'
import { recordAnalyticsRun } from './useAnalytics'
import { CredentialProtectionError, getOrCreateDeviceKey } from './automationKeyStore'
import {
  createVaultRecord,
  getVaultRecordCiphertext,
  loadVault,
  saveVault,
} from './automationVault'
import { dueWindows, normalizeMissedPolicy, planDueRuns } from './missedRuns'
import { ACTIVITY_EVENT } from './agentActivity'
import { notifyRun } from './runNotifications'

import { clearPersistedStore, loadRecordsSync, persistBatch } from './recordStore'

export const SCHEDULE_PRESETS = [
  {
    value: 'hourly',
    label: 'Every hour',
    cron: '0 * * * *',
    ms: 60 * 60 * 1000,
    description: 'Runs at minute 0 of every hour',
  },
  {
    value: 'daily',
    label: 'Every day (9:00 AM)',
    cron: '0 9 * * *',
    ms: 24 * 60 * 60 * 1000,
    description: 'Runs once a day at 9:00 AM',
  },
  {
    value: 'weekly',
    label: 'Every week (Mon 9:00 AM)',
    cron: '0 9 * * 1',
    ms: 7 * 24 * 60 * 60 * 1000,
    description: 'Runs every Monday at 9:00 AM',
  },
]

// Legacy constants are used only to migrate pre-v2 ciphertext once. New vault
// entries use a random, non-extractable device key stored in IndexedDB.
const LEGACY_ENCRYPTION_SALT = 'ila-pgsodium-salt-2026'
const ENCRYPTION_VERSION = 'v2:'

async function deriveLegacyKey() {
  const enc = new TextEncoder()
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(LEGACY_ENCRYPTION_SALT),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  )
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode('salt-val-pgsodium'),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export async function encryptSecret(plainText) {
  if (!plainText) return ''
  try {
    const key = await getOrCreateDeviceKey()
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
    const enc = new TextEncoder()
    const ciphertext = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      enc.encode(plainText)
    )
    const combined = new Uint8Array(iv.length + ciphertext.byteLength)
    combined.set(iv, 0)
    combined.set(new Uint8Array(ciphertext), iv.length)
    return `${ENCRYPTION_VERSION}${bytesToBase64(combined)}`
  } catch (error) {
    if (error instanceof CredentialProtectionError) throw error
    throw new CredentialProtectionError(
      'ENCRYPTION_FAILED',
      'The automation key could not be encrypted and was not saved.',
      error
    )
  }
}

export async function decryptSecret(encryptedValue) {
  if (!encryptedValue) return ''
  if (typeof encryptedValue !== 'string' || !encryptedValue.startsWith(ENCRYPTION_VERSION)) {
    throw new CredentialProtectionError(
      'UNSUPPORTED_CIPHERTEXT',
      'This saved key uses an old or unsupported format. Please re-enter it.'
    )
  }
  try {
    const bytes = base64ToBytes(encryptedValue.slice(ENCRYPTION_VERSION.length))
    if (bytes.length <= 12) throw new Error('Ciphertext is too short')
    const iv = bytes.slice(0, 12)
    const ciphertext = bytes.slice(12)
    const key = await getOrCreateDeviceKey()
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    )
    return new TextDecoder().decode(decrypted)
  } catch (error) {
    if (error instanceof CredentialProtectionError) throw error
    throw new CredentialProtectionError(
      'DECRYPTION_FAILED',
      'This device can no longer decrypt the saved automation key. Please re-enter it.',
      error
    )
  }
}

function bytesToBase64(bytes) {
  let binary = ''
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })
  return btoa(binary)
}

function base64ToBytes(value) {
  const binary = atob(value)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

async function decryptLegacySecret(encryptedValue) {
  try {
    const bytes = base64ToBytes(encryptedValue)
    if (bytes.length <= 12) throw new Error('Legacy value is not AES-GCM ciphertext')
    const key = await deriveLegacyKey()
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, 12) },
      key,
      bytes.slice(12)
    )
    return new TextDecoder().decode(decrypted)
  } catch (error) {
    throw new CredentialProtectionError(
      'LEGACY_KEY_REENTRY_REQUIRED',
      'This legacy automation key cannot be migrated safely. Please re-enter it.',
      error
    )
  }
}

// ── Local Vault for Encrypted Provider Keys ──
// Versioned per-key records live in automationVault.js; getVault reads them and migrates old ones.
const getVault = loadVault

export async function storeAutomationKey(automationId, plainKey) {
  if (!plainKey) return
  // Encryption must complete before any persistent write. Protection failures
  // deliberately propagate to the UI; there is no reversible fallback.
  const encrypted = await encryptSecret(plainKey)
  const vault = getVault()
  vault[automationId] = createVaultRecord(encrypted)
  saveVault(vault)

  // v2 keys are device-bound and are never uploaded. Remove any legacy server
  // copy left by an earlier version of the app.
  if (isSupabaseConfigured) {
    try {
      await supabase.from('user_secrets').delete().eq('automation_id', automationId)
    } catch (e) {
      console.warn('Legacy server key cleanup failed:', e)
    }
  }
}

export async function retrieveAutomationKey(automationId) {
  const vault = getVault()
  const record = vault[automationId]

  if (!record) return ''
  const encrypted = getVaultRecordCiphertext(record)
  if (encrypted.startsWith(ENCRYPTION_VERSION)) {
    return await decryptSecret(encrypted)
  }

  // Migrate only values that authenticate under the old AES-GCM scheme. A
  // legacy base64 fallback cannot be distinguished safely and requires entry.
  const plainText = await decryptLegacySecret(encrypted)
  vault[automationId] = createVaultRecord(await encryptSecret(plainText))
  saveVault(vault)
  return plainText
}

export function removeAutomationKey(automationId) {
  const vault = getVault()
  delete vault[automationId]
  saveVault(vault)

  if (isSupabaseConfigured) {
    try {
      Promise.resolve(
        supabase.from('user_secrets').delete().eq('automation_id', automationId)
      ).catch((error) => console.warn('Supabase automation key cleanup failed:', error))
    } catch (error) {
      console.warn('Supabase automation key cleanup failed:', error)
    }
  }
}

/**
 * Remove credential copies held by scheduled automations.
 * A full clear also removes orphaned vault entries whose automation is gone.
 *
 * @param {string} [provider] limit the clear to this provider
 * @returns {Promise<number>} number of affected automations
 */
export async function clearAutomationKeys(provider) {
  const automations = loadAutomations()
  const vault = getVault()
  const affected = automations.filter((automation) => !provider || automation.provider === provider)
  const affectedIds = new Set(affected.map((automation) => automation.id))
  const clearedCount = affected.filter(
    (automation) => automation.hasKey || Object.hasOwn(vault, automation.id)
  ).length

  if (provider) {
    affectedIds.forEach((id) => delete vault[id])
    saveVault(vault)
  } else {
    saveVault({})
  }

  const affectedPatches = automations
    .filter((automation) => affectedIds.has(automation.id))
    .map((automation) => [automation.id, { ...automation, hasKey: false }])
  if (affectedPatches.length > 0) {
    persistBatch('automations', { puts: affectedPatches })
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
  }

  if (isSupabaseConfigured && affectedIds.size > 0) {
    try {
      await Promise.all(
        [...affectedIds].map(async (automationId) => {
          const { error } = await supabase
            .from('user_secrets')
            .delete()
            .eq('automation_id', automationId)
          if (error) throw error
        })
      )
    } catch (error) {
      console.warn('Supabase automation key clear failed:', error)
    }
  }

  return clearedCount
}

// ── Email Notification Dispatch (Resend integration / simulation) ──
function escapeEmailHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function emailSubjectName(value) {
  return String(value ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
}

export function isEmailDeliveryConfigured() {
  return Boolean(import.meta.env.VITE_RESEND_API_KEY)
}

export async function sendResendNotification({
  to,
  automationName,
  agentName,
  output,
  status = 'success',
  duration = 0,
  error,
}) {
  const safeAutomationName = emailSubjectName(automationName)
  const runStatus = status === 'failed' ? 'failed' : 'success'
  const logEntry = {
    id: `email_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    to,
    automationName,
    agentName,
    status: 'Not sent',
    runStatus,
    delivered: false,
    deliveryError: null,
    sentAt: Date.now(),
    subject: `[Open Agents Hub] ${runStatus === 'failed' ? 'Failed' : 'Completed'}: ${safeAutomationName}`,
    preview: output ? output.slice(0, 180) + '...' : error || 'Run finished',
  }

  const resendApiKey = import.meta.env.VITE_RESEND_API_KEY

  if (!to) {
    logEntry.deliveryError = 'No recipient email is configured.'
  } else if (!resendApiKey) {
    logEntry.deliveryError = 'No email sending credential is configured.'
  } else {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendApiKey}`,
        },
        body: JSON.stringify({
          from: 'Open Agents Hub <automations@openagentshub.dev>',
          to: [to],
          subject: logEntry.subject,
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #000000;">
              <div style="border-bottom: 2px solid #E5E5E5; padding-bottom: 12px; margin-bottom: 20px;">
                <h2 style="margin: 0; color: #000000;">Open Agents Hub Autopilot Report</h2>
                <p style="margin: 4px 0 0 0; color: #9E9E9E; font-size: 14px;">Automation: <strong>${escapeEmailHtml(automationName)}</strong> (${escapeEmailHtml(agentName)})</p>
              </div>
              <div style="background: #FAFAFA; border: 1px solid #E4E4E4; border-radius: 8px; padding: 16px; margin-bottom: 20px;">
                <p style="margin: 0 0 8px 0; font-size: 13px;"><strong>Status:</strong> <span style="color: ${runStatus === 'failed' ? '#919191' : '#C7C7C7'}; font-weight: 600;">${escapeEmailHtml(String(status).toUpperCase())}</span></p>
                <p style="margin: 0 0 8px 0; font-size: 13px;"><strong>Execution Time:</strong> ${new Date().toLocaleString()}</p>
                <p style="margin: 0; font-size: 13px;"><strong>Duration:</strong> ${(duration / 1000).toFixed(2)}s</p>
              </div>
              <div style="margin-bottom: 20px;">
                <h3 style="margin: 0 0 10px 0; font-size: 16px; color: #000000;">Agent Output</h3>
                <div style="background: #ffffff; border: 1px solid #D4D4D4; border-radius: 8px; padding: 16px; font-size: 14px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: break-word; word-wrap: break-word;">
                  ${escapeEmailHtml(output || error || 'No output generated.')}
                </div>
              </div>
              <p style="font-size: 12px; color: #737373; text-align: center; margin-top: 30px;">
                Sent automatically by Open Agents Hub Scheduled Automations. Key protected with device-bound AES-GCM.
              </p>
            </div>
          `,
        }),
      })

      if (!response?.ok) {
        const detail = response?.status ? `HTTP ${response.status}` : 'an unsuccessful response'
        throw new Error(`Email service rejected the message (${detail}).`)
      }

      logEntry.status = 'Delivered'
      logEntry.delivered = true
    } catch (e) {
      logEntry.status = 'Failed'
      logEntry.deliveryError = e?.message || 'Email service did not accept the message.'
      console.warn('Resend API dispatch error:', e)
    }
  }

  const existingLogs = getEmailLogs()
  const evictedLogIds = existingLogs
    .slice(49)
    .map((entry) => entry.id)
    .filter(Boolean)
  persistBatch('automation_email_logs', {
    puts: [[logEntry.id, logEntry]],
    deletes: evictedLogIds,
  })
  try {
    const raw = localStorage.getItem('oa_automation_email_logs_v2')
    if (raw !== null) {
      JSON.parse(raw)
    }
  } catch {
    localStorage.removeItem('oa_automation_email_logs_v2')
  }

  return logEntry
}

export function getEmailLogs() {
  try {
    let parseFailed = false
    const records = loadRecordsSync('automation_email_logs', {
      getId: (entry, index) => entry.id || `email_${index}`,
      onLegacyParseError: () => {
        parseFailed = true
      },
    })
    if (parseFailed) return []
    return records
      .map((entry) => entry.value)
      .filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
      .sort(
        (a, b) => (Number(b.sentAt || b.timestamp) || 0) - (Number(a.sentAt || a.timestamp) || 0)
      )
      .slice(0, 50)
  } catch {
    return []
  }
}

// ── Default Seed Automations if empty ──
const INITIAL_SEED_AUTOMATIONS = [
  {
    id: 'auto_tech_seo_daily',
    name: 'Daily Blog SEO & Keyword Strategy',
    agentId: '10',
    agentName: 'Blog Post SEO Optimizer',
    category: 'Marketing',
    provider: 'openai',
    model: 'gpt-4o-mini',
    schedule: 'daily',
    cron: '0 9 * * *',
    enabled: true,
    inputs: {
      draft:
        'Top emerging AI agents and automated workflow frameworks in 2026 for developer productivity.',
      keywords: 'AI agents, automation, developer tools, LLM workflows',
    },
    systemPrompt:
      'You are an expert SEO optimizer. Enhance content with high-intent keywords, meta tags, and structured headers.',
    emailNotification: true,
    notificationEmail: 'user@example.com',
    createdAt: Date.now() - 3 * 24 * 60 * 60 * 1000,
    lastRunAt: Date.now() - 4 * 60 * 60 * 1000,
    nextRunAt: Date.now() + 20 * 60 * 60 * 1000,
    hasKey: true,
  },
  {
    id: 'auto_code_review_hourly',
    name: 'Hourly Code Hygiene & Complexity Audit',
    agentId: '16',
    agentName: 'Code Complexity Analyzer',
    category: 'Engineering',
    provider: 'gemini',
    model: 'gemini-1.5-flash',
    schedule: 'hourly',
    cron: '0 * * * *',
    enabled: true,
    inputs: {
      code: 'function processQueue(tasks) { return tasks.filter(t => t.active).map(t => t.execute()); }',
    },
    systemPrompt: 'Analyze code cyclomatic complexity and suggest safe refactoring.',
    emailNotification: false,
    notificationEmail: '',
    createdAt: Date.now() - 2 * 24 * 60 * 60 * 1000,
    lastRunAt: Date.now() - 25 * 60 * 1000,
    nextRunAt: Date.now() + 35 * 60 * 1000,
    hasKey: true,
  },
]

const INITIAL_SEED_RUNS = [
  {
    id: 'run_seed_1',
    automationId: 'auto_tech_seo_daily',
    automationName: 'Daily Blog SEO & Keyword Strategy',
    agentName: 'Blog Post SEO Optimizer',
    status: 'success',
    startedAt: Date.now() - 4 * 60 * 60 * 1000,
    completedAt: Date.now() - 4 * 60 * 60 * 1000 + 3200,
    duration: 3200,
    tokens: 480,
    output: `# Optimized SEO Strategy: AI Agents & Developer Autopilot 2026

## Target Keywords
- Primary: **AI Agents for Developers 2026** (Vol: 18.2K, KD: 34%)
- Secondary: *Automated LLM Workflows*, *Autonomous Developer Productivity*

## Meta Title & Description
- **Title**: 10 Best AI Agents & Autopilot Workflows for Developers in 2026
- **Meta Description**: Recurring AI agent automations and encrypted keys for automating code reviews, SEO, and study schedules.

## Header Hierarchy
1. \`# 10 Best AI Agents for 2026\`
2. \`## Why Scheduled Autopilots Change Software Engineering\`
3. \`### Security & Device-bound Key Protection (AES-GCM)\`
4. \`## Conclusion & Next Steps\`
`,
    error: null,
    emailSent: true,
  },
  {
    id: 'run_seed_2',
    automationId: 'auto_code_review_hourly',
    automationName: 'Hourly Code Hygiene & Complexity Audit',
    agentName: 'Code Complexity Analyzer',
    status: 'success',
    startedAt: Date.now() - 25 * 60 * 1000,
    completedAt: Date.now() - 25 * 60 * 1000 + 1950,
    duration: 1950,
    tokens: 240,
    output: `### Code Complexity Analysis Report
- **Cyclomatic Complexity**: 2 (Low - Excellent)
- **Maintainability Index**: 88/100
- **Cognitive Load**: Minimal

#### Recommendations
- The function is clean and functional. Consider handling asynchronous tasks with \`Promise.allSettled\` if \`execute()\` returns a promise.
`,
    error: null,
    emailSent: false,
  },
]

// ── Local Storage Load & Save Helpers ──
function loadStoredList(storeName, legacyKey, fallback, sortField) {
  const reset = () => {
    try {
      clearPersistedStore(storeName)
      persistBatch(storeName, { puts: fallback.map((item) => [item.id, item]) })
    } catch {}
    return fallback
  }

  try {
    let parseFailed = false
    const records = loadRecordsSync(storeName, {
      getId: (item, index) => item.id || `${storeName}_${index}`,
      onLegacyParseError: () => {
        parseFailed = true
      },
    })
    if (parseFailed) return reset()

    const legacyRaw = localStorage.getItem(legacyKey)
    if (legacyRaw !== null) {
      let legacyParsed
      try {
        legacyParsed = JSON.parse(legacyRaw)
      } catch {
        return reset()
      }
      if (!Array.isArray(legacyParsed)) return reset()
      if (legacyParsed.length === 0 && records.length === 0) return []
      if (legacyParsed.some((item) => !item || typeof item !== 'object' || Array.isArray(item))) {
        return reset()
      }
    }

    if (records.length === 0) {
      return reset()
    }

    const items = records
      .map((entry) => entry.value)
      .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
    return items.length > 0 ? items : reset()
  } catch {
    return reset()
  }
}

export function loadAutomations() {
  return loadStoredList('automations', 'oa_automations_v2', INITIAL_SEED_AUTOMATIONS, 'createdAt')
}

export function saveAutomations(automations) {
  try {
    const existing = loadRecordsSync('automations', {
      getId: (item, index) => item.id || `automations_${index}`,
    })
    const nextIds = new Set(automations.map((item) => item.id))
    const deletes = existing.map((entry) => entry.id).filter((id) => !nextIds.has(id))
    const puts = automations.map((item) => [item.id, item])
    persistBatch('automations', { puts, deletes })
    if (automations.length === 0) {
      localStorage.setItem('oa_automations_v2', '[]')
    }
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
  } catch {}
}

export function loadRuns() {
  return loadStoredList('automation_runs', 'oa_automation_runs_v2', INITIAL_SEED_RUNS, 'startedAt')
}

export function saveRuns(runs) {
  try {
    const existing = loadRecordsSync('automation_runs', {
      getId: (item, index) => item.id || `automation_runs_${index}`,
    })
    const nextIds = new Set(runs.map((item) => item.id))
    const deletes = existing.map((entry) => entry.id).filter((id) => !nextIds.has(id))
    const puts = runs.map((item) => [item.id, item])
    persistBatch('automation_runs', { puts, deletes })
    if (runs.length === 0) {
      localStorage.setItem('oa_automation_runs_v2', '[]')
    }
    window.dispatchEvent(new Event(ACTIVITY_EVENT))
  } catch {}
}

// ── Automation CRUD Operations ──
export async function createAutomation(data) {
  const now = Date.now()
  const preset = SCHEDULE_PRESETS.find((p) => p.value === data.schedule) || SCHEDULE_PRESETS[1]
  const id = `auto_${now}_${Math.random().toString(36).slice(2, 7)}`

  const newAutomation = {
    id,
    name: data.name || `${data.agentName} Automation`,
    agentId: data.agentId,
    agentName: data.agentName,
    category: data.category || 'General',
    provider: data.provider || 'openai',
    model: data.model || 'gpt-4o',
    schedule: data.schedule || 'daily',
    cron: preset.cron,
    missedPolicy: normalizeMissedPolicy(data.missedPolicy),
    enabled: data.enabled ?? true,
    inputs: data.inputs || {},
    systemPrompt: data.systemPrompt || '',
    emailNotification: Boolean(data.emailNotification),
    notificationEmail: data.notificationEmail || '',
    createdAt: now,
    lastRunAt: null,
    nextRunAt: now + preset.ms,
    hasKey: Boolean(data.apiKey),
  }

  if (data.apiKey) {
    await storeAutomationKey(id, data.apiKey)
  }

  loadAutomations()
  persistBatch('automations', { puts: [[newAutomation.id, newAutomation]] })
  window.dispatchEvent(new Event(ACTIVITY_EVENT))

  if (isSupabaseConfigured) {
    try {
      await supabase.from('automations').insert({
        id: newAutomation.id,
        name: newAutomation.name,
        agent_id: newAutomation.agentId,
        agent_name: newAutomation.agentName,
        category: newAutomation.category,
        provider: newAutomation.provider,
        model: newAutomation.model,
        schedule: newAutomation.schedule,
        cron: newAutomation.cron,
        enabled: newAutomation.enabled,
        inputs: newAutomation.inputs,
        email_notification: newAutomation.emailNotification,
        notification_email: newAutomation.notificationEmail,
        created_at: new Date(newAutomation.createdAt).toISOString(),
        next_run_at: new Date(newAutomation.nextRunAt).toISOString(),
      })
    } catch (e) {
      console.warn('Supabase automation insert error:', e)
    }
  }

  return newAutomation
}

export async function updateAutomation(id, updates) {
  const existing = loadAutomations()
  const index = existing.findIndex((a) => a.id === id)
  if (index === -1) throw new Error('Automation not found')

  if (updates.apiKey) {
    await storeAutomationKey(id, updates.apiKey)
    updates.hasKey = true
    delete updates.apiKey
  }

  if (updates.schedule && updates.schedule !== existing[index].schedule) {
    const preset = SCHEDULE_PRESETS.find((p) => p.value === updates.schedule)
    if (preset) {
      updates.cron = preset.cron
      updates.nextRunAt = Date.now() + preset.ms
    }
  }

  if ('missedPolicy' in updates) {
    updates.missedPolicy = normalizeMissedPolicy(updates.missedPolicy)
  }

  // Resuming a paused automation starts a new schedule. The time it was paused is not "missed".
  if (updates.enabled === true && !existing[index].enabled && !('nextRunAt' in updates)) {
    const schedule = updates.schedule || existing[index].schedule
    const preset = SCHEDULE_PRESETS.find((p) => p.value === schedule) || SCHEDULE_PRESETS[1]
    if (!(existing[index].nextRunAt > Date.now())) updates.nextRunAt = Date.now() + preset.ms
  }

  const updatedAutomation = { ...existing[index], ...updates, updatedAt: Date.now() }
  persistBatch('automations', { puts: [[updatedAutomation.id, updatedAutomation]] })
  window.dispatchEvent(new Event(ACTIVITY_EVENT))

  if (isSupabaseConfigured) {
    try {
      await supabase
        .from('automations')
        .update({
          name: updatedAutomation.name,
          schedule: updatedAutomation.schedule,
          enabled: updatedAutomation.enabled,
          inputs: updatedAutomation.inputs,
          email_notification: updatedAutomation.emailNotification,
          notification_email: updatedAutomation.notificationEmail,
          next_run_at: updatedAutomation.nextRunAt
            ? new Date(updatedAutomation.nextRunAt).toISOString()
            : null,
        })
        .eq('id', id)
    } catch (e) {}
  }

  return updatedAutomation
}

export async function toggleAutomation(id) {
  const existing = loadAutomations()
  const item = existing.find((a) => a.id === id)
  if (!item) return null
  return await updateAutomation(id, { enabled: !item.enabled })
}

export async function deleteAutomation(id) {
  removeAutomationKey(id)
  const existing = loadAutomations()
  persistBatch('automations', { deletes: [id] })
  if (existing.every((a) => a.id === id)) {
    try {
      localStorage.setItem('oa_automations_v2', '[]')
    } catch {}
  }

  const existingRuns = loadRuns()
  const runIdsToDelete = existingRuns.filter((r) => r.automationId === id).map((r) => r.id)
  if (runIdsToDelete.length > 0) {
    persistBatch('automation_runs', { deletes: runIdsToDelete })
    if (runIdsToDelete.length === existingRuns.length) {
      try {
        localStorage.setItem('oa_automation_runs_v2', '[]')
      } catch {}
    }
  }
  window.dispatchEvent(new Event(ACTIVITY_EVENT))

  if (isSupabaseConfigured) {
    try {
      await supabase.from('automations').delete().eq('id', id)
      await supabase.from('automation_runs').delete().eq('automation_id', id)
    } catch (e) {}
  }
  return true
}

export function getAutomation(id) {
  const list = loadAutomations()
  return list.find((a) => a.id === id) || null
}

export function getRunsForAutomation(automationId) {
  const allRuns = loadRuns()
  return allRuns.filter((r) => r.automationId === automationId)
}

export function deleteRun(runId) {
  const existingRuns = loadRuns()
  persistBatch('automation_runs', { deletes: [runId] })
  if (existingRuns.every((r) => r.id === runId)) {
    try {
      localStorage.setItem('oa_automation_runs_v2', '[]')
    } catch {}
  }
  window.dispatchEvent(new Event(ACTIVITY_EVENT))
  if (isSupabaseConfigured) {
    try {
      Promise.resolve(supabase.from('automation_runs').delete().eq('id', runId)).catch((error) =>
        console.warn('Supabase run delete failed:', error)
      )
    } catch (error) {
      console.warn('Supabase run delete failed:', error)
    }
  }
}

// ── Run Automation Engine ──
const activeRunningIds = new Set()

// ── Single-flight run locks ──
// A run is guarded twice: `activeRunningIds` stops a second trigger in this tab, and a lock in
// localStorage stops a second trigger in another tab (or in this tab after a reload, where the
// in-memory set is empty again). The lock carries a heartbeat so a tab that died mid-run does
// not block the automation forever: a lock whose heartbeat is older than
// RUN_LOCK_HEARTBEAT_TIMEOUT_MS is stale and may be taken over.
export const RUN_LOCK_HEARTBEAT_INTERVAL_MS = 15_000
export const RUN_LOCK_HEARTBEAT_TIMEOUT_MS = 2 * 60 * 1000

function loadRunLocks() {
  try {
    const records = loadRecordsSync('automation_run_locks')
    const locks = {}
    for (const { id, value } of records) {
      if (id && value && typeof value === 'object' && !Array.isArray(value)) {
        locks[id] = value
      }
    }
    return locks
  } catch {
    return {}
  }
}

export function getRunLock(automationId) {
  return loadRunLocks()[automationId] || null
}

export function isRunLockStale(lock, now = Date.now()) {
  if (!lock) return true
  const lastBeat = lock.heartbeatAt ?? lock.startedAt
  return !Number.isFinite(lastBeat) || now - lastBeat > RUN_LOCK_HEARTBEAT_TIMEOUT_MS
}

// A run record left 'running' by a tab that died is marked failed, so the history never shows
// a run as in progress forever.
function failStaleRunRecord(lock, now) {
  if (!lock?.runId) return
  const runs = loadRuns()
  const target = runs.find((run) => run.id === lock.runId && run.status === 'running')
  if (!target) return
  const updated = {
    ...target,
    status: 'failed',
    completedAt: now,
    duration: now - (target.startedAt ?? now),
    error: 'Run did not finish: the tab stopped responding (stale run lock).',
  }
  persistBatch('automation_runs', { puts: [[updated.id, updated]] })
  window.dispatchEvent(new Event(ACTIVITY_EVENT))
}

export function releaseRunLock(
  automationId,
  { runId = null, now = Date.now(), markStale = false } = {}
) {
  const locks = loadRunLocks()
  const lock = locks[automationId]
  if (!lock) return false
  if (runId && lock.runId !== runId) return false
  persistBatch('automation_run_locks', { deletes: [automationId] })
  if (markStale) failStaleRunRecord(lock, now)
  return true
}

export function acquireRunLock(automationId, runId, now = Date.now()) {
  const locks = loadRunLocks()
  const existing = locks[automationId]
  if (existing && !isRunLockStale(existing, now)) return false
  if (existing) failStaleRunRecord(existing, now)
  const nextLock = { runId, startedAt: now, heartbeatAt: now }
  persistBatch('automation_run_locks', { puts: [[automationId, nextLock]] })
  return true
}

// Release every lock whose heartbeat has timed out. Called when the engine starts, so a reload
// does not keep waiting on a tab that is gone.
export function releaseStaleRunLocks(now = Date.now()) {
  const locks = loadRunLocks()
  const staleIds = []
  for (const automationId of Object.keys(locks)) {
    if (!isRunLockStale(locks[automationId], now)) continue
    failStaleRunRecord(locks[automationId], now)
    staleIds.push(automationId)
  }
  if (staleIds.length > 0) {
    persistBatch('automation_run_locks', { deletes: staleIds })
  }
  return staleIds.length
}

function refreshRunLockHeartbeat(automationId, runId, now = Date.now()) {
  const locks = loadRunLocks()
  const lock = locks[automationId]
  if (!lock || lock.runId !== runId) return
  persistBatch('automation_run_locks', {
    puts: [[automationId, { ...lock, heartbeatAt: now }]],
  })
}

export async function runAutomationNow(automationId, options = {}) {
  const automation = getAutomation(automationId)
  if (!automation) throw new Error('Automation not found')
  if (activeRunningIds.has(automationId)) throw new Error('This automation is currently executing')

  const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const startedAt = Date.now()

  // A live lock left by another tab (or this tab before a reload) means a run is already
  // going, so this trigger does not start a second one. A stale lock is released and
  // taken over instead of blocking the automation forever.
  if (!acquireRunLock(automationId, runId, startedAt)) {
    throw new Error('This automation is currently executing')
  }

  activeRunningIds.add(automationId)
  // Keep the lock alive while the run is in flight; without this, a long run would look
  // stale to another tab and could be taken over mid-run.
  const heartbeatTimer = setInterval(
    () => refreshRunLockHeartbeat(automationId, runId),
    RUN_LOCK_HEARTBEAT_INTERVAL_MS
  )

  // Create running record
  const initialRunRecord = {
    id: runId,
    agentId: automation.agentId,
    trigger: options.scheduledFor ? 'scheduled' : 'manual',
    automationId: automation.id,
    automationName: automation.name,
    agentName: automation.agentName,
    status: 'running',
    startedAt,
    completedAt: null,
    duration: 0,
    tokens: 0,
    output: '',
    error: null,
    emailSent: false,
    emailError: null,
    // Set when the scheduler runs a window that was due: the time it was due, and whether it was
    // run late to catch up for time the app was closed.
    ...(options.scheduledFor
      ? { scheduledFor: options.scheduledFor, catchUp: Boolean(options.catchUp) }
      : {}),
  }

  loadRuns()
  persistBatch('automation_runs', { puts: [[initialRunRecord.id, initialRunRecord]] })
  window.dispatchEvent(new Event(ACTIVITY_EVENT))

  let outputContent = ''
  let errorMsg = null
  let tokenCount = 0

  try {
    const apiKey = await retrieveAutomationKey(automation.id)
    if (!apiKey) {
      throw new Error(AUTOMATION_MISSING_API_KEY_MESSAGE)
    }

    // Build user message from saved inputs
    const parts = []
    if (automation.inputs) {
      Object.entries(automation.inputs).forEach(([key, val]) => {
        if (!val || (Array.isArray(val) && val.length === 0)) return
        parts.push(Array.isArray(val) ? `${key}: ${val.join(', ')}` : `${key}: ${val}`)
      })
    }
    const userMessage = parts.length > 0 ? parts.join('\n\n') : 'Execute scheduled agent run.'
    const systemPrompt =
      automation.systemPrompt || 'You are an intelligent AI agent executing a scheduled task.'

    const result = await runAgent({
      provider: automation.provider,
      model: automation.model,
      apiKey,
      systemPrompt,
      userMessage,
    })

    outputContent = result.content
    tokenCount = result.tokens || Math.round((outputContent.length + userMessage.length) / 4)

    recordAnalyticsRun({
      runId,
      agentId: automation.agentId,
      agentName: automation.agentName,
      category: automation.category || 'Scheduled',
      provider: automation.provider,
      model: automation.model,
      duration: result.duration,
    })
  } catch (err) {
    errorMsg = err.message || (typeof err === 'string' ? err : 'Execution error')
  } finally {
    clearInterval(heartbeatTimer)
    activeRunningIds.delete(automationId)
    releaseRunLock(automationId, { runId })
  }

  const completedAt = Date.now()
  const duration = completedAt - startedAt
  const status = errorMsg ? 'failed' : 'success'
  let emailSent = false
  let emailError = null

  // Email Notification if enabled
  if (automation.emailNotification && automation.notificationEmail) {
    try {
      const emailResult = await sendResendNotification({
        to: automation.notificationEmail,
        automationName: automation.name,
        agentName: automation.agentName,
        output: outputContent,
        status,
        duration,
        error: errorMsg,
      })
      emailSent = Boolean(emailResult?.delivered)
      emailError = emailResult?.deliveryError || null
    } catch (e) {
      emailError = e?.message || 'Email dispatch failed.'
      console.warn('Email dispatch failed:', e)
    }
  }

  // Update run record
  const finishedRunRecord = {
    ...initialRunRecord,
    status,
    completedAt,
    duration,
    tokens: tokenCount,
    output: outputContent,
    error: errorMsg,
    emailSent,
    emailError,
  }

  persistBatch('automation_runs', { puts: [[finishedRunRecord.id, finishedRunRecord]] })
  window.dispatchEvent(new Event(ACTIVITY_EVENT))

  // Update automation nextRunAt and lastRunAt. A scheduled run leaves nextRunAt alone: the
  // scheduler moved it past the windows it was handling before it started (see checkDueAutomations).
  const preset =
    SCHEDULE_PRESETS.find((p) => p.value === automation.schedule) || SCHEDULE_PRESETS[1]
  updateAutomation(
    automation.id,
    options.keepSchedule
      ? { lastRunAt: completedAt }
      : { lastRunAt: completedAt, nextRunAt: completedAt + preset.ms }
  )

  // Trigger browser notification if supported
  notifyRun(
    status === 'success' ? `${automation.name} Finished` : `${automation.name} Failed`,
    status === 'success' ? `Output generated in ${(duration / 1000).toFixed(1)}s` : errorMsg
  )

  return finishedRunRecord
}

// ── Missed and skipped scheduled runs ──
function patchAutomation(id, patch) {
  const list = loadAutomations()
  const target = list.find((a) => a.id === id)
  if (!target) return
  const updated = { ...target, ...patch }
  persistBatch('automations', { puts: [[updated.id, updated]] })
  window.dispatchEvent(new Event(ACTIVITY_EVENT))
}

// A scheduled window that did not run. `status` is 'missed' when the app was not running at the
// time (closed tab, sleeping machine) and 'skipped' when it was running but could not start the run.
// One record covers a range of windows, so a long absence does not fill the history.
function addUnexecutedRecord(automation, { status, count, first, last, now, policy, reason }) {
  const record = {
    id: `run_${now}_${Math.random().toString(36).slice(2, 7)}`,
    agentId: automation.agentId,
    trigger: 'scheduled',
    automationId: automation.id,
    automationName: automation.name,
    agentName: automation.agentName,
    status,
    startedAt: last,
    completedAt: now,
    duration: 0,
    tokens: 0,
    output: '',
    error: null,
    emailSent: false,
    ...(status === 'missed' ? { missedCount: count } : { skippedCount: count }),
    firstWindow: first,
    lastWindow: last,
    detectedAt: now,
    policy,
    ...(reason ? { reason } : {}),
  }
  loadRuns()
  persistBatch('automation_runs', { puts: [[record.id, record]] })
  window.dispatchEvent(new Event(ACTIVITY_EVENT))
  return record
}

/**
 * Runs what is due at `now`. Called on start-up and then every minute while the app is open.
 *
 * Time is counted from each automation's `nextRunAt`. When the app was closed, several windows can
 * have passed. The automation's missed-run policy decides how many of them to run (see
 * missedRuns.js); the rest are written to the history as missed, so a schedule that quietly
 * produced fewer runs than it promised is visible. Returns what it did, for tests and callers.
 */
// ── One scheduler at a time across tabs ──
// Every open tab runs this engine. The run lock above is only taken once a tab has already
// decided, from its own reading of storage, that a window is due. Two tabs could both decide
// from the same old schedule, and a tab that had just awaited a long run would decide from a
// list it read before the wait. So the whole due check runs under one lock shared by all tabs
// of the origin. A tab that finds it taken skips the tick; the tab holding it handles every due
// automation. The lock is the Web Locks API where the browser has it: the browser releases it
// when the tab closes or crashes. Otherwise it is a lease in localStorage that expires unless
// its tab keeps renewing it. localStorage has no atomic compare-and-set, so the lease narrows
// the race between two tabs to the moment both take it but cannot close it fully. The run lock
// still stops a second run of the same automation in that case.
export const SCHEDULER_LOCK_NAME = 'open-agents-automation-scheduler'
const SCHEDULER_LEASE_KEY = 'oa_automation_scheduler_lease_v1'
export const SCHEDULER_LEASE_TTL_MS = RUN_LOCK_HEARTBEAT_TIMEOUT_MS
export const SCHEDULER_LEASE_RENEW_INTERVAL_MS = RUN_LOCK_HEARTBEAT_INTERVAL_MS
const TAB_ID = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`

// Set while this tab is inside a check, so a tick that fires during a long run is skipped
// instead of starting a second check in the same tab.
let schedulerBusy = false

function readSchedulerLease() {
  try {
    const lease = JSON.parse(localStorage.getItem(SCHEDULER_LEASE_KEY) || 'null')
    return lease && typeof lease === 'object' ? lease : null
  } catch {
    return null
  }
}

function writeSchedulerLease(now) {
  try {
    localStorage.setItem(
      SCHEDULER_LEASE_KEY,
      JSON.stringify({ owner: TAB_ID, expiresAt: now + SCHEDULER_LEASE_TTL_MS })
    )
    return true
  } catch {
    return false
  }
}

function acquireSchedulerLease(now = Date.now()) {
  const lease = readSchedulerLease()
  const heldElsewhere =
    lease && lease.owner !== TAB_ID && Number.isFinite(lease.expiresAt) && lease.expiresAt > now
  if (heldElsewhere) return false
  // Storage that cannot be written cannot hold automations either; keep checking as before.
  if (!writeSchedulerLease(now)) return true
  // Read it back: if another tab wrote its lease in between, the later write wins and the
  // other tab backs off.
  return readSchedulerLease()?.owner === TAB_ID
}

function renewSchedulerLease(now = Date.now()) {
  if (readSchedulerLease()?.owner === TAB_ID) writeSchedulerLease(now)
}

function releaseSchedulerLease() {
  if (readSchedulerLease()?.owner !== TAB_ID) return
  try {
    localStorage.removeItem(SCHEDULER_LEASE_KEY)
  } catch {}
}

async function withSchedulerLease(task) {
  if (!acquireSchedulerLease()) return null
  const renewTimer = setInterval(renewSchedulerLease, SCHEDULER_LEASE_RENEW_INTERVAL_MS)
  try {
    return await task()
  } finally {
    clearInterval(renewTimer)
    releaseSchedulerLease()
  }
}

// Runs task() while this tab holds the scheduler lock. Resolves to null, without calling
// task, when another tab (or an earlier check in this tab) holds it.
async function withSchedulerLock(task) {
  if (schedulerBusy) return null
  schedulerBusy = true
  try {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
    if (locks && typeof locks.request === 'function') {
      let entered = false
      try {
        return await locks.request(SCHEDULER_LOCK_NAME, { ifAvailable: true }, (lock) => {
          if (!lock) return null
          entered = true
          return task()
        })
      } catch (error) {
        // The browser refused the request itself (for example a SecurityError in a sandboxed
        // frame): use the lease. An error from the check is passed on.
        if (entered) throw error
      }
    }
    return await withSchedulerLease(task)
  } finally {
    schedulerBusy = false
  }
}

// Checks every enabled automation and runs the windows that are due. Only one tab does this at
// a time (see withSchedulerLock); in the other tabs the tick returns [] and changes nothing.
export async function checkDueAutomations(now = Date.now()) {
  return (await withSchedulerLock(() => runDueAutomations(now))) ?? []
}

async function runDueAutomations(now) {
  const handled = []

  // Only the ids come from this first read. The runs below are awaited, and meanwhile another
  // tab or the user may run, edit, disable or delete the automations further down the list, so
  // each one is read again just before it is checked.
  for (const { id } of loadAutomations()) {
    const item = getAutomation(id)
    if (!item || !item.enabled) continue
    // A run is already going: leave the windows alone and look again on the next tick.
    if (activeRunningIds.has(item.id)) continue
    // A live lock from another tab (or a reload) counts the same. A stale lock is released
    // first, so the due windows are not skipped forever.
    const lock = getRunLock(item.id)
    if (lock && !isRunLockStale(lock, now)) continue
    if (lock) releaseRunLock(item.id, { now, markStale: true })

    const preset = SCHEDULE_PRESETS.find((p) => p.value === item.schedule) || SCHEDULE_PRESETS[1]
    const due = dueWindows({ nextRunAt: item.nextRunAt, intervalMs: preset.ms, now })
    if (!due) continue

    const policy = normalizeMissedPolicy(item.missedPolicy)

    // Move the schedule past these windows and write the history before awaiting anything, so a
    // second tick that starts while the runs below are in progress does not count them again.
    patchAutomation(item.id, { nextRunAt: due.last + preset.ms })

    if (!item.hasKey) {
      // Nothing can run without the key. Say so instead of dropping the windows silently.
      addUnexecutedRecord(item, {
        status: 'skipped',
        count: due.count,
        first: due.first,
        last: due.last,
        now,
        policy,
        reason: 'no_key',
      })
      handled.push({ id: item.id, ran: [], skipped: due.count, missed: 0 })
      continue
    }

    const { runWindows, missed } = planDueRuns(due, policy)
    if (missed) {
      addUnexecutedRecord(item, { status: 'missed', ...missed, now, policy })
    }

    for (const window of runWindows) {
      try {
        await runAutomationNow(item.id, {
          scheduledFor: window,
          catchUp: !(window === due.last && due.lastOnTime),
          keepSchedule: true,
        })
      } catch (e) {
        console.error(`Scheduled run for ${item.name} failed:`, e)
      }
    }
    handled.push({ id: item.id, ran: runWindows, skipped: 0, missed: missed ? missed.count : 0 })
  }

  return handled
}

// ── In-Browser Cron Background Heartbeat ──
let heartbeatInterval = null

export function initAutomationEngine() {
  if (heartbeatInterval) return

  // Locks left by a tab that died mid-run stop blocking their automation once their
  // heartbeat has timed out; live locks are left alone.
  releaseStaleRunLocks()

  // Check on init
  checkDueAutomations()
  // Check every 60s
  heartbeatInterval = setInterval(checkDueAutomations, 60000)
}
