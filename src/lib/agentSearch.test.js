import { describe, expect, it } from 'vitest'
import {
  buildSearchIndex,
  getMatchedSearchFields,
  normalizeSearchQuery,
  scoreAgentSearch,
} from './agentSearch'

const agents = [
  {
    id: 'brief-writer',
    name: 'Brief Writer',
    description: 'Turns notes into a short brief.',
    category: 'Writing',
    provider: 'openai',
    model: 'gpt-4o',
    systemPrompt: 'Write clearly for an executive reader.',
  },
  {
    id: 'research-digest',
    name: 'Research Digest',
    description: 'Summarises source notes.',
    category: 'Research',
    provider: 'anthropic',
    model: 'claude-sonnet-4-6',
    inputs: [
      {
        id: 'interviews',
        label: 'Customer interview transcript',
        placeholder: 'Paste interview transcript lines',
        type: 'textarea',
      },
    ],
    exampleInputs: {
      interviews:
        'Customer said the onboarding checklist was missing a welcome email and clear setup steps.',
    },
    systemPrompt: 'Keep quotes verbatim and flag conflicting evidence.',
  },
]

function search(query, field, list = agents) {
  return list.filter((agent) => {
    const index = buildSearchIndex([agent])
    return scoreAgentSearch(index.get(agent), query).score > 0
  })
}

describe('catalogue search helper', () => {
  it('normalises whitespace and case in queries', () => {
    expect(normalizeSearchQuery('  Brief  ')).toBe('brief')
    expect(normalizeSearchQuery(null)).toBe('')
  })

  it('matches input field labels and placeholders', () => {
    expect(search('transcript').map((agent) => agent.id)).toEqual(['research-digest'])
    expect(search('Paste interview').map((agent) => agent.id)).toEqual(['research-digest'])
  })

  it('matches example inputs', () => {
    expect(search('welcome email').map((agent) => agent.id)).toEqual(['research-digest'])
  })

  it('matches instructions as a low-weight field', () => {
    expect(search('verbatim').map((agent) => agent.id)).toEqual(['research-digest'])
    expect(getMatchedSearchFields(agents[1], 'verbatim')).toEqual(['instructions'])
  })

  it('keeps example input arrays searchable', () => {
    const withArrayExample = {
      id: 'array-example',
      name: 'Array Example',
      exampleInputs: { tags: ['billing support', 'retention risk'] },
    }
    expect(search('retention risk', 'examples', [withArrayExample])).toEqual([withArrayExample])
    expect(getMatchedSearchFields(withArrayExample, 'billing')).toEqual(['example inputs'])
  })

  it('ranks name matches above description and incidental mentions', () => {
    const ranked = [
      {
        id: 'incidental',
        name: 'Helper',
        description: 'Mentions abstract ideas only in passing',
        systemPrompt: 'Avoid quantum jargon.',
      },
      {
        id: 'named',
        name: 'Quantum Planner',
        description: 'Plans small projects',
      },
      {
        id: 'described',
        name: 'Project Helper',
        description: 'Builds a quantum-safe migration plan',
      },
    ]
    const index = buildSearchIndex(ranked)
    const results = ranked
      .map((agent) => ({ agent, ...scoreAgentSearch(index.get(agent), 'quantum') }))
      .filter((result) => result.score > 0)
      .sort((a, b) => b.score - a.score)

    expect(results.map((result) => result.agent.id)).toEqual(['named', 'described', 'incidental'])
    expect(results.map((result) => result.score)).toEqual([100, 70, 10])
  })

  it('requires single-character letters or digits to start a token', () => {
    const interiorOnly = {
      id: 'z1',
      name: 'Zeta Helper',
      description: 'Reviews logs',
      category: 'Ops',
      provider: 'openai',
    }
    const tokenStart = {
      id: 'a2',
      name: 'Alpha Helper',
      description: 'Writes copy',
      category: 'Ops',
      provider: 'openai',
    }
    expect(search('a', '', [interiorOnly])).toEqual([])
    expect(search('a', '', [interiorOnly, tokenStart])).toEqual([tokenStart])
    expect(search('a', '', [tokenStart])).toEqual([tokenStart])
  })

  it('keeps punctuation queries as plain substring matches', () => {
    const notation = {
      id: 'cpp-helper',
      name: 'C++ Reviewer',
      description: 'Checks (raw) pointers and *macros*',
    }
    expect(search('(', '', [notation])).toEqual([notation])
    expect(search('*', '', [notation])).toEqual([notation])
    expect(search('c++', '', [notation])).toEqual([notation])
  })

  it('returns no matches for an empty query', () => {
    const [agent] = agents
    const index = buildSearchIndex([agent])
    expect(scoreAgentSearch(index.get(agent), '   ')).toEqual({ score: 0, matchedFields: [] })
    expect(getMatchedSearchFields(agent, '')).toEqual([])
  })
})
