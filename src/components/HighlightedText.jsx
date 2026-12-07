import { findHighlightRanges } from '../lib/highlightText'

/**
 * Render text with case-insensitive query matches wrapped in <mark>.
 *
 * The original casing is preserved, repeated and overlapping matches are
 * handled safely without nested marks, and queries are matched literally
 * rather than compiled into regular expressions (preventing ReDoS).
 */
export default function HighlightedText({ text, query }) {
  const value = String(text ?? '')
  const ranges = findHighlightRanges(value, query)

  if (ranges.length === 0) return value

  const parts = []
  let cursor = 0

  ranges.forEach(({ start, end }, matchNumber) => {
    if (start > cursor) {
      parts.push(value.slice(cursor, start))
    }
    parts.push(
      <mark
        key={`match-${matchNumber}`}
        className="bg-zinc-200 text-zinc-950 dark:bg-zinc-700 dark:text-white"
      >
        {value.slice(start, end)}
      </mark>
    )
    cursor = end
  })

  if (cursor < value.length) {
    parts.push(value.slice(cursor))
  }

  return parts
}
