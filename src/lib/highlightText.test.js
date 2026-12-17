import { describe, expect, it } from 'vitest'
import { escapeRegExp, findHighlightRanges, normalizeSearchTerms } from './highlightText'

describe('highlightText helpers', () => {
  it('escapes all regular-expression metacharacters', () => {
    expect(escapeRegExp('c++')).toBe('c\\+\\+')
    expect(escapeRegExp('(')).toBe('\\(')
    expect(escapeRegExp('*')).toBe('\\*')
    expect(escapeRegExp('.*+?^${}()|[]\\')).toBe('\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\')
  })

  it('normalizes strings and arrays while deduplicating case-insensitively', () => {
    expect(normalizeSearchTerms(null)).toEqual([])
    expect(normalizeSearchTerms('   ')).toEqual([])
    expect(normalizeSearchTerms('  c++  ')).toEqual(['c++'])
    expect(normalizeSearchTerms(['React', '  react ', '', 'TypeScript'])).toEqual([
      'React',
      'TypeScript',
    ])
  })

  it('finds literal ranges for tricky regex characters without throwing', () => {
    expect(findHighlightRanges('C++ (GCC) *fast*', 'c++')).toEqual([{ start: 0, end: 3 }])
    expect(findHighlightRanges('C++ (GCC) *fast*', '(')).toEqual([{ start: 4, end: 5 }])
    expect(findHighlightRanges('C++ (GCC) *fast*', '*')).toEqual([
      { start: 10, end: 11 },
      { start: 15, end: 16 },
    ])
    expect(findHighlightRanges('a[0]? ^end$ \\path|pipe', '[0]? ^end$ \\path|')).toEqual([
      { start: 1, end: 18 },
    ])
  })

  it('handles multi-match and merges strictly overlapping terms cleanly', () => {
    expect(findHighlightRanges('AgentAgent', 'agent')).toEqual([
      { start: 0, end: 5 },
      { start: 5, end: 10 },
    ])
    expect(findHighlightRanges('Code Review Helper', ['code', 'code review'])).toEqual([
      { start: 0, end: 11 },
    ])
    expect(findHighlightRanges('banana', ['ana', 'nan'])).toEqual([{ start: 1, end: 5 }])
    expect(findHighlightRanges('C+ and C++ Tools', ['c+', 'c++'])).toEqual([
      { start: 0, end: 2 },
      { start: 7, end: 10 },
    ])
  })

  it('handles Unicode case-folding length changes accurately', () => {
    const text = 'İ Agent Helper'
    const ranges = findHighlightRanges(text, 'agent')
    expect(ranges).toEqual([{ start: 2, end: 7 }])
    expect(text.slice(ranges[0].start, ranges[0].end)).toBe('Agent')
  })

  it('avoids ReDoS on adversarial patterns and long inputs', () => {
    const longText = `${'a'.repeat(10000)}!`
    const start = performance.now()
    const ranges = findHighlightRanges(longText, '(a+)+$')
    const elapsedMs = performance.now() - start

    expect(ranges).toEqual([])
    expect(elapsedMs).toBeLessThan(100)
  })

  it('scales linearly across 900+ catalogue entries', () => {
    const entries = Array.from({ length: 900 }, (_, i) => ({
      name: `C++ Agent ${i}`,
      description: `Handles (nested) *pattern* matching for job ${i}`,
      category: 'Engineering',
    }))

    const start = performance.now()
    let totalMatches = 0
    for (const entry of entries) {
      totalMatches += findHighlightRanges(entry.name, 'c++').length
      totalMatches += findHighlightRanges(entry.description, '*pattern*').length
      totalMatches += findHighlightRanges(entry.category, 'engineering').length
    }
    const elapsedMs = performance.now() - start

    expect(totalMatches).toBe(2700)
    expect(elapsedMs).toBeLessThan(500)
  })
})
