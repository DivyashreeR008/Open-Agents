import { describe, expect, it } from 'vitest'
import { describeIncompleteOutput, normalizeFinishReason } from './finishReason'

// One vocabulary for the end reasons the four providers report (#34).

describe('normalizeFinishReason', () => {
  it.each([
    ['stop', 'stop'],
    ['end_turn', 'stop'],
    ['stop_sequence', 'stop'],
    ['STOP', 'stop'],
    ['length', 'length'],
    ['max_tokens', 'length'],
    ['MAX_TOKENS', 'length'],
    ['model_context_window_exceeded', 'length'],
    ['content_filter', 'content_filter'],
    ['SAFETY', 'content_filter'],
    ['RECITATION', 'content_filter'],
    ['refusal', 'content_filter'],
    ['OTHER', 'other'],
    ['tool_calls', 'other'],
  ])('maps %s to %s', (raw, expected) => {
    expect(normalizeFinishReason(raw)).toBe(expected)
  })

  it.each([undefined, null, '', 42])('returns null for an unreported reason (%s)', (raw) => {
    expect(normalizeFinishReason(raw)).toBeNull()
  })

  it('describes only incomplete endings', () => {
    expect(describeIncompleteOutput('stop')).toBeNull()
    expect(describeIncompleteOutput(null)).toBeNull()
    expect(describeIncompleteOutput('length').label).toBe('Cut off')
    expect(describeIncompleteOutput('content_filter').label).toBe('Filtered')
    expect(describeIncompleteOutput('other', 'OTHER').message).toContain('OTHER')
  })
})
