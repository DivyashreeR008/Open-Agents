/**
 * Export batch results as CSV or Markdown.
 * Mirrors the pattern in exportMarkdown.js.
 */

function slugifyFilename(name) {
  const slug = String(name ?? '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')

  return slug || 'batch'
}

function downloadBlob(content, mimeType, filename) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function csvEscape(value) {
  let str = String(value ?? '')
  // A cell that starts with one of these characters can be interpreted as a
  // formula by spreadsheet software. Prefixing an apostrophe keeps the value
  // literal without changing the displayed text.
  if (/^[\n=+\-@\t\r]/.test(str)) str = `'${str}`
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/**
 * @param {string} agentName
 * @param {Array<{input: string, status: string, output?: string, error?: string}>} results
 */
export function exportBatchAsCSV(agentName, results) {
  const filename = `${slugifyFilename(agentName)}-batch-results.csv`

  const header = ['#', 'Input', 'Status', 'Output', 'Error']
  const safeResults = Array.isArray(results) ? results : []
  const rows = safeResults.map((r, i) => [
    i + 1,
    r?.input ?? '',
    r?.status ?? '',
    r?.output || '',
    r?.error || '',
  ])

  const csv = [header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n')

  downloadBlob(csv, 'text/csv', filename)
}

/**
 * @param {string} agentName
 * @param {Array<{input: string, status: string, output?: string, error?: string}>} results
 */
export function exportBatchAsMarkdown(agentName, results) {
  const date = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const filename = `${slugifyFilename(agentName)}-batch-results.md`

  const safeResults = Array.isArray(results) ? results : []
  const sections = safeResults
    .map((r, i) => {
      const status = r?.status
      const label =
        status === 'done'
          ? 'Success'
          : status === 'failed'
            ? 'Failed'
            : status === 'stopped' || status === 'cancelled'
              ? 'Stopped'
              : 'Pending'
      const heading = `## Item ${i + 1} — ${label}`
      const inputBlock = `**Input:**\n\n${r?.input ?? ''}`
      const bodyBlock =
        status === 'failed'
          ? `**Error:**\n\n${r?.error || 'Unknown error'}`
          : `**Output:**\n\n${r?.output || '(empty)'}`
      return `${heading}\n\n${inputBlock}\n\n${bodyBlock}`
    })
    .join('\n\n---\n\n')

  const content = `# ${agentName} — Batch Results\nGenerated on ${date}\n${safeResults.length} items processed\n\n${sections}`

  downloadBlob(content, 'text/markdown', filename)
}
