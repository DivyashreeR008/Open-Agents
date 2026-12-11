/**
 * Providers report why a response ended in their own words. These helpers map
 * them to one vocabulary so callers can tell a finished response from one that
 * was cut short:
 *
 * - 'stop': the model finished normally
 * - 'length': the response hit the output token limit (or the context window)
 * - 'content_filter': a safety or content filter stopped the response
 * - 'other': any other reported reason, such as Gemini's OTHER
 *
 * null means the provider did not report a reason.
 */

const STOP = new Set(['stop', 'end_turn', 'stop_sequence', 'STOP'])
const LENGTH = new Set(['length', 'max_tokens', 'MAX_TOKENS', 'model_context_window_exceeded'])
const CONTENT_FILTER = new Set([
  'content_filter',
  'refusal',
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
])

/**
 * @param {unknown} raw provider value: OpenAI / OpenRouter `finish_reason`,
 *   Anthropic `stop_reason`, Gemini `finishReason`
 * @returns {'stop'|'length'|'content_filter'|'other'|null}
 */
export function normalizeFinishReason(raw) {
  if (typeof raw !== 'string' || raw === '') return null
  if (STOP.has(raw)) return 'stop'
  if (LENGTH.has(raw)) return 'length'
  if (CONTENT_FILTER.has(raw)) return 'content_filter'
  return 'other'
}

/**
 * Text for output that did not finish normally, or null when it did (or when
 * the reason is unknown).
 *
 * @param {string|null|undefined} finishReason normalized reason
 * @param {string|null} [providerFinishReason] the provider's own value
 * @returns {{label: string, message: string}|null}
 */
export function describeIncompleteOutput(finishReason, providerFinishReason = null) {
  if (finishReason === 'length') {
    return {
      label: 'Cut off',
      message:
        'This response reached the output length limit before it finished, so it is incomplete. Ask for a shorter answer or split the input, then regenerate.',
    }
  }
  if (finishReason === 'content_filter') {
    return {
      label: 'Filtered',
      message:
        "The provider's content filter stopped this response before it finished, so it is incomplete.",
    }
  }
  if (finishReason === 'other') {
    return {
      label: 'Ended early',
      message: `The provider ended this response early (reason: ${providerFinishReason || 'unknown'}), so it may be incomplete.`,
    }
  }
  return null
}
