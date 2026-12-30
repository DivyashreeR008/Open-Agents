import { stripCredentialFields } from './secretPolicy'

// Prompt History and run history are separate stores; this is the one rule for
// "this run holds a copy of that prompt".
export function runUsesPrompt(run, text) {
  const inputs = run?.inputs
  if (!text || !inputs || typeof inputs !== 'object') return false
  // Runs are stored with pasted secrets redacted; saved prompts are not.
  const forms = [text, stripCredentialFields(text)]
  return Object.values(inputs).some(
    (value) => typeof value === 'string' && forms.includes(value.trim())
  )
}
