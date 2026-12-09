import { describe, expect, it } from 'vitest'
import {
  MAX_COMPARE,
  compareUrl,
  describeAgent,
  parseCompareIds,
  providerLabel,
  resolveCompareAgents,
} from './agentCompare'

describe('parseCompareIds', () => {
  it('keeps the order given and drops blanks and duplicates', () => {
    expect(parseCompareIds('b, a,,b ,c')).toEqual(['b', 'a', 'c'])
  })

  it('caps the list at the maximum', () => {
    expect(parseCompareIds('a,b,c,d,e')).toEqual(['a', 'b', 'c'])
    expect(MAX_COMPARE).toBe(3)
  })

  it('treats missing or non-string input as empty', () => {
    expect(parseCompareIds(null)).toEqual([])
    expect(parseCompareIds(undefined)).toEqual([])
    expect(parseCompareIds('')).toEqual([])
    expect(parseCompareIds(' , ')).toEqual([])
  })
})

describe('compareUrl', () => {
  it('builds a link with the ids in order', () => {
    expect(compareUrl(['b', 'a'])).toBe('/compare?ids=b,a')
  })

  it('encodes ids and falls back to the bare page', () => {
    expect(compareUrl(['a b'])).toBe('/compare?ids=a%20b')
    expect(compareUrl([])).toBe('/compare')
    expect(compareUrl()).toBe('/compare')
  })
})

describe('resolveCompareAgents', () => {
  const agents = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

  it('returns agents in the requested order and reports unknown ids', () => {
    const { selected, missing } = resolveCompareAgents(['c', 'zzz', 'a'], agents)
    expect(selected.map((agent) => agent.id)).toEqual(['c', 'a'])
    expect(missing).toEqual(['zzz'])
  })

  it('survives a catalogue that is not an array', () => {
    expect(resolveCompareAgents(['a'], null)).toEqual({ selected: [], missing: ['a'] })
  })
})

describe('describeAgent', () => {
  it('summarizes the attributes people choose between', () => {
    const row = describeAgent({
      description: ' Summarizes text ',
      category: 'Research',
      provider: 'anthropic',
      model: 'm1',
      outputType: 'markdown',
      inputs: [
        { id: 'doc', label: 'Document', required: true },
        { id: 'tone', label: 'Tone' },
      ],
      exampleInputs: { doc: 'Some text', tone: '', extra: 'x' },
    })
    expect(row).toEqual({
      description: 'Summarizes text',
      category: 'Research',
      provider: 'Anthropic',
      model: 'm1',
      outputType: 'markdown',
      inputs: [
        { label: 'Document', required: true },
        { label: 'Tone', required: false },
      ],
      examples: [
        { label: 'Document', value: 'Some text' },
        { label: 'extra', value: 'x' },
      ],
    })
  })

  it('gives every field a safe value for a sparse agent', () => {
    expect(describeAgent({})).toEqual({
      description: '',
      category: '',
      provider: 'Any provider',
      model: '',
      outputType: 'text',
      inputs: [],
      examples: [],
    })
    expect(describeAgent(null).inputs).toEqual([])
    expect(describeAgent({ exampleInputs: ['x'], inputs: 'nope' }).examples).toEqual([])
  })

  it('labels unknown providers as any provider', () => {
    expect(providerLabel('mystery')).toBe('Any provider')
    expect(providerLabel('openai')).toBe('OpenAI')
  })
})
