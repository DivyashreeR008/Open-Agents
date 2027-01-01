import { describe, expect, it } from 'vitest'
import { runUsesPrompt } from './promptCopies'

const PROMPT = 'Summarise the release notes'

describe('runUsesPrompt', () => {
  it.each([
    ['empty text', { inputs: { topic: '' } }, ''],
    ['missing text', { inputs: { topic: PROMPT } }, undefined],
    ['a missing run', undefined, PROMPT],
    ['missing inputs', {}, PROMPT],
    ['empty inputs', { inputs: {} }, PROMPT],
    ['inputs that are not an object', { inputs: PROMPT }, PROMPT],
  ])('returns false for %s', (_, run, text) => {
    expect(runUsesPrompt(run, text)).toBe(false)
  })

  it('finds the prompt in any input of the run', () => {
    expect(runUsesPrompt({ inputs: { tone: 'formal', topic: PROMPT } }, PROMPT)).toBe(true)
  })

  it('ignores spaces around the stored input', () => {
    expect(runUsesPrompt({ inputs: { topic: `  ${PROMPT}\n` } }, PROMPT)).toBe(true)
  })

  it('matches the redacted form of a prompt with a pasted secret', () => {
    const prompt = 'Debug this request: sk-abcdefghijklmnop1234'
    const run = { inputs: { topic: 'Debug this request: [REDACTED]' } }

    expect(runUsesPrompt(run, prompt)).toBe(true)
  })

  it('ignores input values that are not strings', () => {
    const run = { inputs: { count: 42, list: [PROMPT], nested: { topic: PROMPT } } }

    expect(runUsesPrompt(run, PROMPT)).toBe(false)
    expect(runUsesPrompt(run, '42')).toBe(false)
  })

  it('does not match a different input', () => {
    expect(runUsesPrompt({ inputs: { topic: `${PROMPT} briefly` } }, PROMPT)).toBe(false)
  })
})
