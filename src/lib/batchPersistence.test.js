import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BATCH_STORAGE_PREFIX,
  MAX_PERSISTED_BATCH_ITEMS,
  MAX_PERSISTED_OUTPUT_CHARS,
  batchStorageKey,
  clearBatchState,
  loadBatchState,
  normalizeBatchState,
  saveBatchState,
} from './batchPersistence'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('batch storage keys and normalization', () => {
  it('builds scoped keys and rejects missing ids', () => {
    expect(batchStorageKey('agent/with spaces')).toBe(
      `${BATCH_STORAGE_PREFIX}agent%2Fwith%20spaces`
    )
    expect(batchStorageKey('')).toBeNull()
    expect(batchStorageKey('   ')).toBeNull()
    expect(batchStorageKey(null)).toBeNull()
  })

  it('rejects corrupt, wrong-version, and mismatched records', () => {
    localStorage.setItem(batchStorageKey('agent-1'), '{not json')
    expect(loadBatchState('agent-1')).toBeNull()

    expect(normalizeBatchState(null, 'agent-1')).toBeNull()
    expect(normalizeBatchState([], 'agent-1')).toBeNull()
    expect(normalizeBatchState({ version: 2, agentId: 'agent-1' }, 'agent-1')).toBeNull()
    expect(normalizeBatchState({ version: 1, agentId: 'agent-2' }, 'agent-1')).toBeNull()
  })

  it('drops malformed rows and ignores non-scalar fixed inputs', () => {
    const normalized = normalizeBatchState(
      {
        version: 1,
        agentId: 'agent-1',
        batchFieldId: 'text',
        rawPaste: 'a\nb',
        fixedInputs: {
          tone: 'formal',
          count: 2,
          enabled: true,
          tags: ['A', 'B'],
          nested: { bad: true },
          ['__proto__']: { polluted: true },
        },
        items: ['a', '', 42, 'b'],
        results: [
          { input: 'a', status: 'done', output: 'out' },
          { input: 'b', status: 'unknown' },
          { status: 'done' },
          'not-a-row',
        ],
      },
      'agent-1'
    )

    expect(normalized.fixedInputs).toEqual({
      tone: 'formal',
      count: 2,
      enabled: true,
      tags: ['A', 'B'],
    })
    expect(normalized.items).toEqual(['a', 'b'])
    expect(normalized.results).toEqual([{ input: 'a', status: 'done', output: 'out' }])
  })

  it('derives items from results when only results were stored', () => {
    const normalized = normalizeBatchState(
      {
        version: 1,
        agentId: 'agent-1',
        results: [{ input: 'first', status: 'cancelled' }],
      },
      'agent-1'
    )

    expect(normalized.items).toEqual(['first'])
  })
})

describe('batch state save and load', () => {
  it('round-trips items, fixed inputs, and result states per agent', () => {
    const state = {
      batchFieldId: 'text',
      rawPaste: 'first\nsecond',
      fixedInputs: { tone: 'formal', tags: ['A', 'B'] },
      items: ['first', 'second'],
      results: [
        { input: 'first', status: 'done', output: 'first output' },
        { input: 'second', status: 'failed', error: 'Rate limited' },
      ],
    }

    expect(saveBatchState('agent-1', state)).toMatchObject({ ok: true, cleared: false })

    const restored = loadBatchState('agent-1')
    expect(restored).toMatchObject({
      version: 1,
      agentId: 'agent-1',
      batchFieldId: 'text',
      rawPaste: 'first\nsecond',
      fixedInputs: { tone: 'formal', tags: ['A', 'B'] },
      items: ['first', 'second'],
      results: state.results,
    })
    expect(restored.savedAt).toEqual(expect.any(Number))
    expect(loadBatchState('agent-2')).toBeNull()
  })

  it('strips credential fields and redacts secret-shaped values before storage', () => {
    const secret = 'sk-proj-1234567890abcdefghijklmnop'
    saveBatchState('agent-secret', {
      batchFieldId: 'text',
      rawPaste: `token: ghp_${'a'.repeat(24)}`,
      fixedInputs: {
        apiKey: 'plain-secret',
        token: 'plain-token',
        note: 'password=verysecretvalue',
      },
      items: ['item'],
      results: [{ input: 'item', status: 'done', output: secret }],
      apiKey: secret,
    })

    const stored = localStorage.getItem(batchStorageKey('agent-secret'))
    expect(stored).not.toContain(secret)
    expect(stored).not.toContain('plain-secret')
    expect(stored).not.toContain('verysecretvalue')

    const restored = loadBatchState('agent-secret')
    expect(restored.fixedInputs).toEqual({ note: 'password=[REDACTED]' })
    expect(restored.rawPaste).toBe('token: [REDACTED]')
    expect(restored.results[0].output).toBe('[REDACTED]')
    expect(restored).not.toHaveProperty('apiKey')
  })

  it('bounds item counts and truncates long outputs and errors', () => {
    const manyItems = Array.from({ length: 30 }, (_, index) => `item-${index}`)
    const longOutput = 'x'.repeat(MAX_PERSISTED_OUTPUT_CHARS + 50)
    const longError = 'y'.repeat(4000)

    saveBatchState('agent-bounded', {
      batchFieldId: 'text',
      rawPaste: '',
      fixedInputs: {},
      items: manyItems,
      results: manyItems.map((input, index) => ({
        input,
        status: index === 0 ? 'done' : 'failed',
        output: index === 0 ? longOutput : undefined,
        error: index === 0 ? undefined : longError,
      })),
    })

    const restored = loadBatchState('agent-bounded')
    expect(restored.items).toHaveLength(MAX_PERSISTED_BATCH_ITEMS)
    expect(restored.results).toHaveLength(MAX_PERSISTED_BATCH_ITEMS)
    expect(restored.results[0].output.length).toBeGreaterThan(MAX_PERSISTED_OUTPUT_CHARS)
    expect(restored.results[0].output.length).toBeLessThan(MAX_PERSISTED_OUTPUT_CHARS + 200)
    expect(restored.results[0].output).toMatch(
      /\[Output truncated in saved batch to fit local storage\.\]$/
    )
    expect(restored.results[1].error.length).toBeLessThan(4000)
  })

  it('removes stored state when empty and reports clear results', () => {
    saveBatchState('agent-empty', {
      batchFieldId: 'text',
      rawPaste: 'one',
      fixedInputs: {},
      items: ['one'],
      results: [],
    })
    expect(localStorage.getItem(batchStorageKey('agent-empty'))).not.toBeNull()

    expect(
      saveBatchState('agent-empty', {
        batchFieldId: 'text',
        rawPaste: '   ',
        fixedInputs: {},
        items: [],
        results: [],
      })
    ).toEqual({ ok: true, cleared: true })
    expect(loadBatchState('agent-empty')).toBeNull()

    saveBatchState('agent-clear', {
      batchFieldId: 'text',
      rawPaste: 'one',
      fixedInputs: {},
      items: ['one'],
      results: [],
    })
    expect(clearBatchState('agent-clear')).toBe(true)
    expect(loadBatchState('agent-clear')).toBeNull()
    expect(clearBatchState('')).toBe(false)
  })

  it('returns failure instead of throwing when storage writes are blocked', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })

    const result = saveBatchState('agent-full', {
      batchFieldId: 'text',
      rawPaste: 'one',
      fixedInputs: {},
      items: ['one'],
      results: [],
    })

    expect(result.ok).toBe(false)
    expect(result.error.message).toBe('QuotaExceededError')
    expect(consoleError).toHaveBeenCalled()
  })
})
