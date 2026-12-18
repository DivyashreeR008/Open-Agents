import { describe, expect, it } from 'vitest'
import { detectPromptSensitivity, redactPromptSensitiveText } from './promptPrivacy'

describe('promptPrivacy', () => {
  it('does not flag ordinary prompt text or words that only look similar', () => {
    expect(
      detectPromptSensitivity('Review the authentication flow. Basic understanding is helpful.')
    ).toEqual({ sensitive: false, findings: [] })
    expect(detectPromptSensitivity('')).toEqual({ sensitive: false, findings: [] })
    expect(detectPromptSensitivity(null)).toEqual({ sensitive: false, findings: [] })
  })

  it('flags recognizable API keys, tokens, assignments, private keys, and emails', () => {
    const tokenPrompt = 'Use sk-proj-1234567890abcdefghij and ghp_1234567890abcdefghijkl'
    expect(detectPromptSensitivity(tokenPrompt)).toEqual({
      sensitive: true,
      findings: ['API key or token'],
    })

    const assignmentPrompt = 'Set OPENAI_API_KEY=abcd1234efgh before running'
    expect(detectPromptSensitivity(assignmentPrompt)).toEqual({
      sensitive: true,
      findings: ['Password or secret assignment'],
    })

    const privateKeyPrompt =
      '-----BEGIN PRIVATE KEY-----\nMIIExampleKeyMaterial\n-----END PRIVATE KEY-----'
    expect(detectPromptSensitivity(privateKeyPrompt).findings).toContain('Private key material')

    expect(detectPromptSensitivity('Email user@example.com with the summary').findings).toEqual([
      'Email address',
    ])
    expect(detectPromptSensitivity('Authorization: Bearer abcdef1234567890').findings).toContain(
      'Authorization header'
    )
    expect(
      detectPromptSensitivity('Fetch https://admin:hunter2secret@example.test/path').findings
    ).toContain('URL with credentials')
  })

  it('redacts recognized values while preserving surrounding prompt instructions', () => {
    const input =
      'Use sk-proj-1234567890abcdefghij for user@example.com and OPENAI_API_KEY=abcd1234efgh.\n-----BEGIN PRIVATE KEY-----\nMIIExampleKeyMaterial\n-----END PRIVATE KEY-----\nVisit https://admin:hunter2secret@example.test/path with Bearer abcdef1234567890.'
    const output = redactPromptSensitiveText(input)

    expect(output).toContain('Use [REDACTED] for [REDACTED_EMAIL] and OPENAI_API_KEY=[REDACTED].')
    expect(output).toContain('[REDACTED_PRIVATE_KEY]')
    expect(output).toContain('Visit https://[REDACTED]@example.test/path with Bearer [REDACTED].')
    expect(output).not.toContain('1234567890abcdefghij')
    expect(output).not.toContain('user@example.com')
    expect(output).not.toContain('abcd1234efgh')
    expect(output).not.toContain('hunter2secret')
    expect(output).not.toContain('MIIExampleKeyMaterial')
    expect(output).not.toContain('abcdef1234567890')
  })

  it('leaves short or non-string values safe and redaction idempotent', () => {
    expect(redactPromptSensitiveText('short prompt')).toBe('short prompt')
    expect(redactPromptSensitiveText(null)).toBe('')
    expect(redactPromptSensitiveText(undefined)).toBe('')

    const once = redactPromptSensitiveText('Email user@example.com about the release')
    expect(once).toBe('Email [REDACTED_EMAIL] about the release')
    expect(redactPromptSensitiveText(once)).toBe(once)
  })
})
