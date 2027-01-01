import { describe, expect, it } from 'vitest'
import agent from './definitions/privacy-threat-modeler'

describe('privacy threat modeler prompt', () => {
  it('assesses risks against all seven LINDDUN threat types', () => {
    const prompt = agent.systemPrompt.replace(/\s+/g, ' ')

    expect(prompt).toContain(
      'Linking, Identifying, Non-repudiation, Detecting, Data disclosure, Unawareness and unintervenability, Non-compliance.'
    )
    expect(prompt).toContain('## Threat types with no finding')
    expect(prompt).not.toContain('STRIDE')
  })

  it('says what to do when the optional inputs are left empty', () => {
    expect(agent.systemPrompt).toContain('If data types are not provided')
    expect(agent.systemPrompt).toContain('If no regulation is provided')
  })
})
