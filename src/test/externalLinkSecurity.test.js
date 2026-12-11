import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const srcDir = resolve('src')

function getSourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = join(directory, entry.name)

    if (entry.isDirectory()) {
      if (entry.name === 'test') return []
      return getSourceFiles(filePath)
    }

    if (!/\.(jsx?|tsx?|html)$/.test(entry.name) || /\.(test|spec)\./.test(entry.name)) {
      return []
    }

    return [filePath]
  })
}

function findUnsafeLinks(source) {
  const violations = []
  const anchors = source.matchAll(/<a(?=\s)[^>]*>/g)

  for (const match of anchors) {
    const tag = match[0]

    if (!/\starget\s*=\s*["']_blank["']/.test(tag)) continue

    const rel = tag.match(/\srel\s*=\s*["']([^"']*)["']/)
    const tokens = (rel?.[1] ?? '').split(/\s+/)

    if (!tokens.includes('noopener') || !tokens.includes('noreferrer')) {
      const line = source.slice(0, match.index).split('\n').length
      violations.push(line)
    }
  }

  return violations
}

describe('External link security', () => {
  it('requires noopener and noreferrer on new-tab anchors', () => {
    const violations = getSourceFiles(srcDir).flatMap((file) =>
      findUnsafeLinks(readFileSync(file, 'utf8')).map((line) => `${relative(srcDir, file)}:${line}`)
    )

    expect(violations).toEqual([])
  })

  it.each([
    '<a href="https://example.com" target="_blank">',
    '<a target="_blank" rel="noopener">',
    '<a target="_blank" rel="noreferrer">',
  ])('detects unsafe anchors: %s', (source) => {
    expect(findUnsafeLinks(source)).toEqual([1])
  })

  it.each([
    '<a target="_blank" rel="noopener noreferrer">',
    '<a rel="noreferrer noopener" target="_blank">',
    '<a target="_blank" rel="noopener noreferrer nofollow">',
    '<a href="/settings">',
  ])('accepts safe anchors: %s', (source) => {
    expect(findUnsafeLinks(source)).toEqual([])
  })
})
