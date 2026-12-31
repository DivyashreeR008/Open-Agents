import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VAULT_STORAGE_KEY } from './automationVault'
import {
  AUTOMATIONS_EXPORT_APP,
  AUTOMATIONS_EXPORT_TYPE,
  AUTOMATIONS_EXPORT_VERSION,
  automationsExportFilename,
  buildAutomationsExport,
  commitAutomationsImport,
  downloadAutomationsExport,
  parseAndValidateAutomationsImport,
  serializeAutomationsExport,
} from './automationsPortability'
import { loadRecordsSync } from './recordStore'

const SAMPLE_AUTOMATIONS = [
  {
    id: 'auto_daily_seo',
    name: 'Daily SEO Audit',
    agentId: '10',
    agentName: 'SEO Optimizer',
    category: 'Marketing',
    provider: 'openai',
    model: 'gpt-4o-mini',
    schedule: 'daily',
    cron: '0 9 * * *',
    missedPolicy: 'run_once',
    enabled: true,
    inputs: { draft: 'Release notes', keywords: 'agents, automation' },
    systemPrompt: 'Optimize for search.',
    emailNotification: true,
    notificationEmail: 'team@example.com',
    hasKey: true,
    apiKey: 'sk-should-never-export',
    ciphertext: 'v2:should-never-export',
    oa_encrypted_vault_v2: { auto_daily_seo: { version: 1, ciphertext: 'v2:secret' } },
    createdAt: 1700000000000,
    lastRunAt: 1700000100000,
    nextRunAt: 1700086400000,
    extraUnknownField: 'drop-me',
  },
  {
    id: 'auto_hourly_review',
    name: 'Hourly Code Review',
    agentId: '16',
    agentName: 'Code Analyzer',
    category: 'Engineering',
    provider: 'gemini',
    model: 'gemini-1.5-flash',
    schedule: 'hourly',
    cron: '0 * * * *',
    missedPolicy: 'skip',
    enabled: false,
    inputs: { code: 'const x = 1', apiKey: 'nested-secret-should-strip' },
    systemPrompt: 'Review complexity.',
    emailNotification: false,
    notificationEmail: '',
    hasKey: false,
  },
]

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('automationsPortability', () => {
  it('builds a versioned export document excluding secrets and runtime fields', () => {
    const now = new Date('2026-12-30T12:00:00.000Z')
    const doc = buildAutomationsExport(SAMPLE_AUTOMATIONS, { now })

    expect(doc.app).toBe(AUTOMATIONS_EXPORT_APP)
    expect(doc.type).toBe(AUTOMATIONS_EXPORT_TYPE)
    expect(doc.schemaVersion).toBe(AUTOMATIONS_EXPORT_VERSION)
    expect(doc.exportedAt).toBe('2026-12-30T12:00:00.000Z')
    expect(doc.count).toBe(2)
    expect(doc.excluded).toEqual([VAULT_STORAGE_KEY, 'apiKey', 'ciphertext'])

    const serialized = serializeAutomationsExport(doc)
    expect(serialized).not.toContain('sk-should-never-export')
    expect(serialized).not.toContain('v2:should-never-export')
    expect(serialized).not.toContain('nested-secret-should-strip')
    expect(serialized).not.toContain('extraUnknownField')
    expect(serialized).not.toContain('lastRunAt')
    expect(serialized).not.toContain('nextRunAt')
    expect(serialized).not.toContain('hasKey')

    expect(doc.automations[0]).toEqual({
      id: 'auto_daily_seo',
      name: 'Daily SEO Audit',
      agentId: '10',
      agentName: 'SEO Optimizer',
      category: 'Marketing',
      provider: 'openai',
      model: 'gpt-4o-mini',
      schedule: 'daily',
      cron: '0 9 * * *',
      missedPolicy: 'run_once',
      enabled: true,
      inputs: { draft: 'Release notes', keywords: 'agents, automation' },
      systemPrompt: 'Optimize for search.',
      emailNotification: true,
      notificationEmail: 'team@example.com',
    })
  })

  it('round-trips export to import with imported items forced paused and keyless', () => {
    const doc = buildAutomationsExport(SAMPLE_AUTOMATIONS)
    const raw = serializeAutomationsExport(doc)
    const result = parseAndValidateAutomationsImport(raw, [])

    expect(result.ok).toBe(true)
    expect(result.skippedDuplicates).toEqual([])
    expect(result.strippedSecretsCount).toBe(0)
    expect(result.toImport).toHaveLength(2)

    expect(result.toImport[0]).toMatchObject({
      id: 'auto_daily_seo',
      name: 'Daily SEO Audit',
      agentId: '10',
      agentName: 'SEO Optimizer',
      schedule: 'daily',
      cron: '0 9 * * *',
      missedPolicy: 'run_once',
      enabled: false,
      hasKey: false,
      lastRunAt: null,
      nextRunAt: null,
      emailNotification: true,
      notificationEmail: 'team@example.com',
    })
  })

  it('uses a sortable date-stamped filename', () => {
    expect(automationsExportFilename(new Date('2026-12-30T20:25:00.000Z'))).toBe(
      'open-agents-automations-2026-12-30.json'
    )
  })

  it('rejects empty, malformed, and invalid schema files', () => {
    expect(parseAndValidateAutomationsImport('').ok).toBe(false)
    expect(parseAndValidateAutomationsImport('{not json').errors[0]).toMatch(/valid JSON/i)
    expect(parseAndValidateAutomationsImport('[]').ok).toBe(false)

    const wrongType = parseAndValidateAutomationsImport(
      JSON.stringify({ app: 'open-agents', type: 'wrong', schemaVersion: 1, automations: [] })
    )
    expect(wrongType.ok).toBe(false)
    expect(wrongType.errors.join(' ')).toMatch(/export type/i)

    const futureVersion = parseAndValidateAutomationsImport(
      JSON.stringify({
        app: 'open-agents',
        type: AUTOMATIONS_EXPORT_TYPE,
        schemaVersion: 99,
        automations: [],
      })
    )
    expect(futureVersion.ok).toBe(false)
    expect(futureVersion.errors.join(' ')).toMatch(/Update Open Agents/i)

    const emptyList = parseAndValidateAutomationsImport(
      JSON.stringify({
        app: 'open-agents',
        type: AUTOMATIONS_EXPORT_TYPE,
        schemaVersion: 1,
        automations: [],
      })
    )
    expect(emptyList.ok).toBe(false)
    expect(emptyList.errors[0]).toMatch(/no automations/i)
  })

  it('validates required fields, schedule, cron, missedPolicy, and field types', () => {
    const raw = JSON.stringify({
      app: 'open-agents',
      type: AUTOMATIONS_EXPORT_TYPE,
      schemaVersion: 1,
      automations: [
        {
          id: '',
          name: '',
          agentName: '',
          schedule: 'yearly',
          cron: 'not-a-cron',
          missedPolicy: 'forever',
          inputs: 'not-an-object',
          enabled: 'yes',
        },
      ],
    })

    const result = parseAndValidateAutomationsImport(raw, [])
    expect(result.ok).toBe(false)
    const msg = result.errors.join(' ')
    expect(msg).toMatch(/id/i)
    expect(msg).toMatch(/name/i)
    expect(msg).toMatch(/agentName/i)
    expect(msg).toMatch(/schedule/i)
    expect(msg).toMatch(/cron/i)
    expect(msg).toMatch(/missedPolicy/i)
    expect(msg).toMatch(/inputs/i)
    expect(msg).toMatch(/enabled/i)
  })

  it('rejects duplicate IDs within the same import file and reserved keys', () => {
    const dupRaw = JSON.stringify({
      app: 'open-agents',
      type: AUTOMATIONS_EXPORT_TYPE,
      schemaVersion: 1,
      automations: [
        { id: 'dup_1', name: 'One', agentName: 'A', schedule: 'daily' },
        { id: 'dup_1', name: 'Two', agentName: 'B', schedule: 'hourly' },
      ],
    })
    const dupRes = parseAndValidateAutomationsImport(dupRaw, [])
    expect(dupRes.ok).toBe(false)
    expect(dupRes.errors.join(' ')).toMatch(/Duplicate id "dup_1"/i)

    const protoRaw = JSON.stringify({
      app: 'open-agents',
      type: AUTOMATIONS_EXPORT_TYPE,
      schemaVersion: 1,
      automations: [{ id: '__proto__', name: 'Bad', agentName: 'A', schedule: 'daily' }],
    })
    expect(parseAndValidateAutomationsImport(protoRaw, []).ok).toBe(false)
  })

  it('skips existing ID collisions without altering local automations', () => {
    const raw = serializeAutomationsExport(buildAutomationsExport(SAMPLE_AUTOMATIONS))
    const existing = [{ id: 'auto_daily_seo', name: 'Local SEO' }]
    const result = parseAndValidateAutomationsImport(raw, existing)

    expect(result.ok).toBe(true)
    expect(result.skippedDuplicates).toEqual([{ id: 'auto_daily_seo', name: 'Daily SEO Audit' }])
    expect(result.toImport).toHaveLength(1)
    expect(result.toImport[0].id).toBe('auto_hourly_review')
  })

  it('strips secret keys on import and never overwrites the encrypted vault', () => {
    localStorage.setItem(
      VAULT_STORAGE_KEY,
      JSON.stringify({ existing_id: { version: 1, ciphertext: 'v2:keep' } })
    )

    const raw = JSON.stringify({
      app: 'open-agents',
      type: AUTOMATIONS_EXPORT_TYPE,
      schemaVersion: 1,
      [VAULT_STORAGE_KEY]: { existing_id: { version: 1, ciphertext: 'v2:evil' } },
      automations: [
        {
          id: 'auto_clean',
          name: 'Clean Import',
          agentName: 'Helper',
          schedule: 'weekly',
          enabled: true,
          apiKey: 'sk-evil',
          ciphertext: 'v2:evil',
          inputs: { prompt: 'hi', api_key: 'nested-evil' },
        },
      ],
    })

    const result = parseAndValidateAutomationsImport(raw, [])
    expect(result.ok).toBe(true)
    expect(result.strippedSecretsCount).toBe(4)
    expect(result.toImport[0].inputs).toEqual({ prompt: 'hi' })
    expect(result.toImport[0].apiKey).toBeUndefined()
    expect(result.toImport[0].ciphertext).toBeUndefined()

    const { importedCount } = commitAutomationsImport(result.toImport, { now: 1700000000000 })
    expect(importedCount).toBe(1)

    // Vault must remain completely untouched
    expect(JSON.parse(localStorage.getItem(VAULT_STORAGE_KEY))).toEqual({
      existing_id: { version: 1, ciphertext: 'v2:keep' },
    })

    // Persisted record must be paused and keyless
    const saved = loadRecordsSync('automations')
    expect(saved).toHaveLength(1)
    expect(saved[0].value.enabled).toBe(false)
    expect(saved[0].value.hasKey).toBe(false)
  })

  it('rejects wrong types for optional metadata fields and non-object entries', () => {
    const raw = JSON.stringify({
      app: 'wrong-app',
      type: AUTOMATIONS_EXPORT_TYPE,
      automations: 'not-an-array',
    })
    const topRes = parseAndValidateAutomationsImport(raw, [])
    expect(topRes.ok).toBe(false)
    expect(topRes.errors.join(' ')).toMatch(/app identifier/i)
    expect(topRes.errors.join(' ')).toMatch(/Missing schemaVersion/i)
    expect(topRes.errors.join(' ')).toMatch(/must be an array/i)

    const itemRaw = JSON.stringify({
      app: 'open-agents',
      type: AUTOMATIONS_EXPORT_TYPE,
      schemaVersion: 1,
      automations: [
        null,
        {
          id: 'bad_meta',
          name: 'Bad Meta',
          agentName: 'Agent',
          schedule: 'daily',
          agentId: {},
          category: 42,
          provider: false,
          model: [],
          emailNotification: 'yes',
          notificationEmail: 123,
          systemPrompt: {},
        },
      ],
    })
    const itemRes = parseAndValidateAutomationsImport(itemRaw, [])
    expect(itemRes.ok).toBe(false)
    const msg = itemRes.errors.join(' ')
    expect(msg).toMatch(/Automation #1 must be a JSON object/i)
    expect(msg).toMatch(/agentId/i)
    expect(msg).toMatch(/category/i)
    expect(msg).toMatch(/provider/i)
    expect(msg).toMatch(/model/i)
    expect(msg).toMatch(/emailNotification/i)
    expect(msg).toMatch(/notificationEmail/i)
    expect(msg).toMatch(/systemPrompt/i)
  })

  it('collects errors across multiple items and strips nested array secrets', () => {
    const raw = JSON.stringify({
      app: 'open-agents',
      type: AUTOMATIONS_EXPORT_TYPE,
      schemaVersion: 1,
      automations: [
        { id: 'a1', name: '', agentName: 'One', schedule: 'daily' },
        { id: 'a2', name: 'Two', agentName: 'Two', schedule: 'decade' },
      ],
    })
    const errRes = parseAndValidateAutomationsImport(raw, [])
    expect(errRes.ok).toBe(false)
    expect(errRes.errors.join(' ')).toMatch(/Automation #1/i)
    expect(errRes.errors.join(' ')).toMatch(/Automation #2/i)

    const nestedRaw = JSON.stringify({
      app: 'open-agents',
      type: AUTOMATIONS_EXPORT_TYPE,
      schemaVersion: 1,
      automations: [
        {
          id: 'nested_1',
          name: 'Nested',
          agentName: 'Helper',
          schedule: 'daily',
          inputs: { items: [{ text: 'ok', apiKey: 'strip-me' }] },
        },
      ],
    })
    const nestedRes = parseAndValidateAutomationsImport(nestedRaw, [])
    expect(nestedRes.ok).toBe(true)
    expect(nestedRes.strippedSecretsCount).toBe(1)
    expect(nestedRes.toImport[0].inputs).toEqual({ items: [{ text: 'ok' }] })
  })

  it('handles empty commits and reports storage quota failures', () => {
    expect(commitAutomationsImport([])).toEqual({ ok: true, importedCount: 0 })

    const quotaErr = new Error('Quota exceeded')
    quotaErr.name = 'QuotaExceededError'
    const origSetItem = Storage.prototype.setItem
    Storage.prototype.setItem = vi.fn(() => {
      throw quotaErr
    })

    try {
      const res = commitAutomationsImport([
        {
          id: 'quota_1',
          name: 'Quota Test',
          agentName: 'Helper',
          schedule: 'daily',
        },
      ])
      expect(res.ok).toBe(false)
      expect(res.importedCount).toBe(0)
      expect(res.reason).toBe('quota')
    } finally {
      Storage.prototype.setItem = origSetItem
    }
  })

  it('handles non-object entries and invalid dates in buildAutomationsExport', () => {
    const doc = buildAutomationsExport([null, 'skip', SAMPLE_AUTOMATIONS[0]], {
      now: new Date('invalid'),
    })
    expect(doc.count).toBe(1)
    expect(Number.isNaN(Date.parse(doc.exportedAt))).toBe(false)
  })

  it('downloads a JSON file and revokes the object URL', () => {
    const createUrl = vi.fn(() => 'blob:mock-url')
    const revokeUrl = vi.fn()
    const click = vi.fn()
    const origCreateObjectURL = URL.createObjectURL
    const origRevokeObjectURL = URL.revokeObjectURL
    URL.createObjectURL = createUrl
    URL.revokeObjectURL = revokeUrl

    const origCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      const el = origCreateElement(tag)
      if (tag === 'a') el.click = click
      return el
    })

    try {
      const { filename, document: exported } = downloadAutomationsExport(SAMPLE_AUTOMATIONS, {
        now: new Date('2026-12-30T00:00:00.000Z'),
      })
      expect(filename).toBe('open-agents-automations-2026-12-30.json')
      expect(exported.count).toBe(2)
      expect(createUrl).toHaveBeenCalledTimes(1)
      expect(click).toHaveBeenCalledTimes(1)
      expect(revokeUrl).toHaveBeenCalledWith('blob:mock-url')
    } finally {
      URL.createObjectURL = origCreateObjectURL
      URL.revokeObjectURL = origRevokeObjectURL
    }
  })
})
