const REGEX_META_CHARS = /[.*+?^${}()|[\]\\]/g

/**
 * Escape regular-expression metacharacters so user input is matched literally.
 * @param {string} value
 * @returns {string}
 */
export function escapeRegExp(value) {
  return String(value ?? '').replace(REGEX_META_CHARS, '\\$&')
}

/**
 * Normalize a single query string or an array of query terms into unique,
 * non-empty trimmed needles without altering their literal characters.
 * @param {string | string[] | null | undefined} query
 * @returns {string[]}
 */
export function normalizeSearchTerms(query) {
  const rawTerms = Array.isArray(query) ? query : [query]
  const seen = new Set()
  const terms = []

  for (const raw of rawTerms) {
    const trimmed = String(raw ?? '').trim()
    if (!trimmed) continue
    const normalized = trimmed.toLowerCase()
    if (seen.has(normalized)) continue
    seen.add(normalized)
    terms.push(trimmed)
  }

  return terms
}

/**
 * Map each UTF-16 index of `text.toLowerCase()` back to its original UTF-16
 * index in `text`, handling characters whose lowercased form changes length
 * (such as U+0130 'İ' -> 'i\u0307').
 */
function buildLowerToOriginalMap(text) {
  const map = []
  let origOffset = 0

  for (const ch of text) {
    const lowerCh = ch.toLowerCase()
    const origLen = ch.length
    const lowerLen = lowerCh.length
    for (let i = 0; i < lowerLen; i += 1) {
      map.push({ start: origOffset, end: origOffset + origLen })
    }
    origOffset += origLen
  }

  return map
}

function collectTermRanges(value, lowerValue, lowerToOrigMap, term, ranges) {
  const lowerTerm = term.toLowerCase()
  if (!lowerTerm) return

  const useDirectIndices = lowerToOrigMap === null && lowerTerm.length === term.length
  let cursor = 0
  let matchIndex = lowerValue.indexOf(lowerTerm, cursor)

  while (matchIndex !== -1) {
    if (useDirectIndices) {
      const end = matchIndex + term.length
      ranges.push({ start: matchIndex, end })
      cursor = end
    } else {
      const map = lowerToOrigMap || buildLowerToOriginalMap(value)
      const startEntry = map[matchIndex]
      const endEntry = map[matchIndex + lowerTerm.length - 1]
      if (startEntry && endEntry) {
        ranges.push({ start: startEntry.start, end: endEntry.end })
      }
      cursor = matchIndex + lowerTerm.length
    }
    matchIndex = lowerValue.indexOf(lowerTerm, cursor)
  }
}

/**
 * Find sorted, non-overlapping [start, end) character ranges in `text` that
 * match `query` case-insensitively as literal text (no RegExp / ReDoS risk).
 * Strictly overlapping multi-term matches are merged; adjacent matches stay distinct.
 *
 * @param {string} text
 * @param {string | string[] | null | undefined} query
 * @returns {Array<{ start: number, end: number }>}
 */
export function findHighlightRanges(text, query) {
  const value = String(text ?? '')
  if (!value) return []

  const terms = normalizeSearchTerms(query)
  if (terms.length === 0) return []

  const lowerValue = value.toLowerCase()
  const lowerToOrigMap = lowerValue.length === value.length ? null : buildLowerToOriginalMap(value)
  const rawRanges = []

  for (const term of terms) {
    collectTermRanges(value, lowerValue, lowerToOrigMap, term, rawRanges)
  }

  if (rawRanges.length <= 1) return rawRanges

  rawRanges.sort((a, b) => a.start - b.start || b.end - a.end)

  const merged = [rawRanges[0]]
  for (let i = 1; i < rawRanges.length; i += 1) {
    const next = rawRanges[i]
    const current = merged[merged.length - 1]
    if (next.start < current.end) {
      if (next.end > current.end) {
        current.end = next.end
      }
    } else {
      merged.push({ start: next.start, end: next.end })
    }
  }

  return merged
}
