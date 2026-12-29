import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BATTLE_RESULTS_KEY, MAX_SAVED_BATTLES, loadBattle, saveBattle } from './battleResults'

const battle = (id, content = 'answer') => ({
  id,
  agent: { id: 'a', name: 'Agent', outputType: 'text', systemPrompt: 'secret prompt' },
  results: { openai: { status: 'done', loading: false, content, error: null, duration: 10 } },
  firstFinisher: 'openai',
  apiKeys: { openai: 'sk-never' },
  inputs: { topic: 'private input' },
})

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('battleResults', () => {
  it('round trips only the allowed fields', () => {
    expect(saveBattle(battle('one'))).toBe(true)
    expect(loadBattle('one')).toMatchObject({
      id: 'one',
      agent: { id: 'a', name: 'Agent', outputType: 'text' },
      results: { openai: { content: 'answer' } },
      firstFinisher: 'openai',
    })
    const raw = localStorage.getItem(BATTLE_RESULTS_KEY)
    expect(raw).not.toMatch(/sk-never|private input|secret prompt/)
  })

  it('redacts a key echoed back in a provider error', () => {
    const failed = battle('one')
    failed.results.gemini = { status: 'failed', error: 'Bad key sk-abcdefghijklmnop1234' }
    saveBattle(failed)
    expect(localStorage.getItem(BATTLE_RESULTS_KEY)).not.toContain('sk-abcdefghijklmnop1234')
  })

  it('keeps the newest battles up to the cap', () => {
    for (let i = 0; i <= MAX_SAVED_BATTLES; i += 1) saveBattle(battle(`b${i}`))
    const ids = JSON.parse(localStorage.getItem(BATTLE_RESULTS_KEY)).map((entry) => entry.id)
    expect(ids).toEqual(['b5', 'b4', 'b3', 'b2', 'b1'])
    expect(loadBattle('b0')).toBeNull()
  })

  it('replaces an entry with the same id and moves it to the front', () => {
    saveBattle(battle('one', 'old'))
    saveBattle(battle('two'))
    saveBattle(battle('one', 'new'))
    const stored = JSON.parse(localStorage.getItem(BATTLE_RESULTS_KEY))
    expect(stored.map((entry) => entry.id)).toEqual(['one', 'two'])
    expect(loadBattle('one').results.openai.content).toBe('new')
  })

  it.each(['{not json', '{"id":"one"}', '[null,{"id":"one"}]'])(
    'tolerates corrupt storage %s',
    (raw) => {
      localStorage.setItem(BATTLE_RESULTS_KEY, raw)
      expect(loadBattle('one')).toBeNull()
      expect(saveBattle(battle('one'))).toBe(true)
      expect(loadBattle('one')).not.toBeNull()
    }
  )

  it('returns false instead of throwing when storage rejects the write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(saveBattle(battle('one'))).toBe(false)
  })
})
