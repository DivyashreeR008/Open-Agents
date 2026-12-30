export const PROMPT_HISTORY_PRIVACY_NOTE =
  'Prompt History is stored in this browser (localStorage) and is not encrypted. Save only prompts you are comfortable keeping; you can delete, redact, or clear them from Prompt History.'

const PRIVATE_KEY_BLOCK =
  /-----BEGIN(?: [A-Z0-9]+)* PRIVATE KEY-----[\s\S]*?-----END(?: [A-Z0-9]+)* PRIVATE KEY-----/g
const URL_CREDENTIALS = /\b(https?:\/\/)[^/\s:@]+:[^/\s@]+@/gi
const AUTHORIZATION_HEADER =
  /\b(authorization\s*[:=]\s*(?:(?:Bearer|Basic)\s+)?)[A-Za-z0-9._~+/-]{8,}=*/gi
const BEARER_OR_BASIC =
  /\b(Bearer|Basic)\s+((?=[A-Za-z0-9._~+/-]*[0-9._~+/-])[A-Za-z0-9._~+/-]{16,}=*)/gi
const ASSIGNED_SECRET =
  /\b((?:[A-Za-z0-9]+[_-])*(?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|secret|password|passwd))(\s*[:=]\s*)(['"]?)([^\s'"]{8,})\3/gi
const TOKEN_PATTERNS = [
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}\b/g,
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
]
const EMAIL_ADDRESS = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g

const SENSITIVE_CHECKS = [
  { label: 'Private key material', pattern: PRIVATE_KEY_BLOCK },
  { label: 'URL with credentials', pattern: URL_CREDENTIALS },
  { label: 'Authorization header', pattern: AUTHORIZATION_HEADER },
  { label: 'Authorization token', pattern: BEARER_OR_BASIC },
  { label: 'Password or secret assignment', pattern: ASSIGNED_SECRET },
  { label: 'API key or token', pattern: TOKEN_PATTERNS[0] },
  { label: 'API key or token', pattern: TOKEN_PATTERNS[1] },
  { label: 'API key or token', pattern: TOKEN_PATTERNS[2] },
  { label: 'API key or token', pattern: TOKEN_PATTERNS[3] },
  { label: 'API key or token', pattern: TOKEN_PATTERNS[4] },
  { label: 'API key or token', pattern: TOKEN_PATTERNS[5] },
  { label: 'API key or token', pattern: TOKEN_PATTERNS[6] },
  { label: 'API key or token', pattern: TOKEN_PATTERNS[7] },
  { label: 'Email address', pattern: EMAIL_ADDRESS },
]

const REDACTION_PLACEHOLDER = /\[REDACTED(?:_[A-Z_]+)?\]/g
const TRAILING_PUNCTUATION = /[.,;:!?]+$/

function trailingPunctuation(value) {
  return value.match(TRAILING_PUNCTUATION)?.[0] || ''
}

/**
 * Flag recognizable credentials and personal data in prompt text before it is
 * written to Prompt History. This is a best-effort warning, not a guarantee:
 * unrecognized secrets can still be present, so callers should keep an explicit
 * save-without-redacting choice.
 */
export function detectPromptSensitivity(text) {
  if (typeof text !== 'string' || !text) {
    return { sensitive: false, findings: [] }
  }

  const inspectText = text.replace(REDACTION_PLACEHOLDER, '')
  const findings = []
  for (const { label, pattern } of SENSITIVE_CHECKS) {
    pattern.lastIndex = 0
    if (pattern.test(inspectText) && !findings.includes(label)) findings.push(label)
  }
  return { sensitive: findings.length > 0, findings }
}

/**
 * Replace recognized sensitive values in a prompt copy while preserving the
 * surrounding instructions. The original prompt text is not modified.
 */
export function redactPromptSensitiveText(text) {
  if (typeof text !== 'string' || !text) return typeof text === 'string' ? text : ''

  let output = text
  output = output.replace(PRIVATE_KEY_BLOCK, '[REDACTED_PRIVATE_KEY]')
  output = output.replace(URL_CREDENTIALS, '$1[REDACTED]@')
  output = output.replace(AUTHORIZATION_HEADER, (match, prefix) => {
    const trailing = trailingPunctuation(match.slice(prefix.length))
    return `${prefix}[REDACTED]${trailing}`
  })
  output = output.replace(BEARER_OR_BASIC, (match, scheme, token) => {
    const trailing = trailingPunctuation(token)
    return `${scheme} [REDACTED]${trailing}`
  })
  output = output.replace(ASSIGNED_SECRET, (match, key, separator, quote, value) => {
    const trailing = quote ? '' : trailingPunctuation(value)
    return `${key}${separator}${quote}[REDACTED]${quote}${trailing}`
  })
  for (const pattern of TOKEN_PATTERNS) output = output.replace(pattern, '[REDACTED]')
  output = output.replace(EMAIL_ADDRESS, '[REDACTED_EMAIL]')
  return output
}
