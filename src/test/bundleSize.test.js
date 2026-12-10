import { randomBytes } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, it, expect } from 'vitest'
import {
  checkBundleSize,
  chunkKey,
  createBudgets,
  DEFAULT_BUDGETS,
  formatBudgetTable,
  ROUTE_PAGE_NAMES,
} from '../../scripts/check-bundle-size.mjs'

const tempDirs = []

function createDistFixture({ mainBuffer = Buffer.from('bundle'), pageChunks = [] } = {}) {
  const distDir = mkdtempSync(path.join(os.tmpdir(), 'open-agents-bundle-size-'))
  const assetsDir = path.join(distDir, 'assets')
  const mainScriptName = 'index-main.js'
  tempDirs.push(distDir)
  mkdirSync(assetsDir)
  writeFileSync(
    path.join(distDir, 'index.html'),
    `<script src="/assets/${mainScriptName}"></script>`
  )
  writeFileSync(path.join(assetsDir, mainScriptName), mainBuffer)

  pageChunks.forEach((name) => {
    writeFileSync(path.join(assetsDir, name), 'page chunk')
  })

  return distDir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true })
  }
})

describe('Bundle Size Budget and Route Code Splitting', () => {
  it('passes bundle size check against default agreed budgets', () => {
    const result = checkBundleSize({
      distDir: createDistFixture({ mainBuffer: Buffer.alloc(100 * 1024, 'a') }),
    })
    expect(result.passed).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.mainChunk).toBeDefined()
    expect(result.mainChunk.rawSize).toBeLessThanOrEqual(DEFAULT_BUDGETS.maxMainRawBytes)
    expect(result.mainChunk.gzipSize).toBeLessThanOrEqual(DEFAULT_BUDGETS.maxMainGzipBytes)
  })

  it('fails and reports clear error when main chunk exceeds a strict raw budget limit', () => {
    const result = checkBundleSize({
      distDir: createDistFixture({ mainBuffer: Buffer.alloc(150 * 1024, 'a') }),
      maxMainRawBytes: 100 * 1024,
    })
    expect(result.passed).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
    expect(result.errors[0]).toMatch(/exceeds limit/)
  })

  it('fails and reports clear error when main chunk exceeds a strict gzip budget limit', () => {
    const result = checkBundleSize({
      distDir: createDistFixture({ mainBuffer: randomBytes(100 * 1024) }),
      maxMainRawBytes: 200 * 1024,
      maxMainGzipBytes: 50 * 1024,
    })
    expect(result.passed).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
    expect(result.errors[0]).toMatch(/gzip size/i)
  })

  it('verifies route-level pages are split into separate chunks', () => {
    const expectedPages = [
      'HomePage',
      'AgentPage',
      'AboutPage',
      'SuitesPage',
      'SettingsPage',
      'AnalyticsPage',
      'WorkflowLibrary',
      'BattleModeArena',
    ]
    const result = checkBundleSize({
      distDir: createDistFixture({
        pageChunks: expectedPages.map((page) => `${page}-chunk.js`),
      }),
    })
    expect(result.pageChunks.length).toBeGreaterThan(0)

    const chunkNames = result.pageChunks.map((c) => c.name)
    expectedPages.forEach((page) => {
      const found = chunkNames.some((name) => name.startsWith(`${page}-`))
      expect(found).toBe(true)
    })
  })

  it('declares all expected route page components in ROUTE_PAGE_NAMES', () => {
    expect(ROUTE_PAGE_NAMES).toContain('HomePage')
    expect(ROUTE_PAGE_NAMES).toContain('AgentPage')
    expect(ROUTE_PAGE_NAMES).toContain('PortfolioPage')
    expect(ROUTE_PAGE_NAMES).toContain('WorkflowBuilder')
    expect(ROUTE_PAGE_NAMES).toContain('BattleModeArena')
    expect(ROUTE_PAGE_NAMES).toContain('NotFoundPage')
  })
})

function createDist(files, entry = 'index-AbCd1234.js') {
  const distDir = mkdtempSync(path.join(os.tmpdir(), 'open-agents-bundle-budget-'))
  tempDirs.push(distDir)
  mkdirSync(path.join(distDir, 'assets'))
  writeFileSync(path.join(distDir, 'index.html'), `<script src="/assets/${entry}"></script>`)
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(path.join(distDir, 'assets', name), content)
  }
  return distDir
}

// Random bytes barely compress, so the gzip size is close to the raw size.
function kb(size) {
  return randomBytes(size * 1024)
}

describe('Per-chunk bundle budgets', () => {
  it('removes the content hash from chunk file names', () => {
    expect(chunkKey('AnalyticsPage-B3xK9_aQ.js')).toBe('AnalyticsPage')
    expect(chunkKey('use-debounce-AbCd1234.js')).toBe('use-debounce')
    expect(chunkKey('prism-Ab-d1234.js')).toBe('prism')
    expect(chunkKey('vendor.js')).toBe('vendor')
  })

  it('reports the size of every chunk, largest first', () => {
    const result = checkBundleSize({
      distDir: createDist({
        'index-AbCd1234.js': kb(20),
        'AnalyticsPage-Xy12Ab34.js': kb(40),
        'HomePage-Qw12Er34.js': kb(5),
      }),
      budgets: null,
    })
    expect(result.chunks.map((chunk) => chunk.key)).toEqual(['AnalyticsPage', 'entry', 'HomePage'])
    expect(result.chunks[0].gzipKb).toBeGreaterThan(39)
    expect(result.totals.rawKb).toBe(65)
    expect(result.rows).toEqual([])
  })

  it('adds up chunks that share the same name', () => {
    const result = checkBundleSize({
      distDir: createDist({
        'index-AbCd1234.js': kb(1),
        'index-Zz99Yy88.js': kb(10),
        'index-Pp77Oo66.js': kb(10),
      }),
      budgets: null,
    })
    const shared = result.chunks.find((chunk) => chunk.key === 'index')
    expect(shared.files).toHaveLength(2)
    expect(shared.rawKb).toBe(20)
  })

  it('passes when a chunk grows less than the tolerance', () => {
    const result = checkBundleSize({
      distDir: createDist({ 'index-AbCd1234.js': kb(1), 'AnalyticsPage-Xy12Ab34.js': kb(41) }),
      budgets: { tolerance: 0.05, chunks: { AnalyticsPage: { gzipKb: 40 } } },
    })
    expect(result.passed).toBe(true)
    expect(result.rows[0].status).toBe('ok')
  })

  it('gives small chunks at least 1 kB of room', () => {
    const result = checkBundleSize({
      distDir: createDist({ 'index-AbCd1234.js': kb(1), 'AboutPage-Lk12Jh34.js': kb(5) }),
      budgets: { tolerance: 0.05, chunks: { AboutPage: { gzipKb: 4.5 } } },
    })
    // About 0.5 kB more is over 5% of 4.5 kB, but still under the 1 kB minimum.
    expect(result.passed).toBe(true)
    expect(result.rows[0].status).toBe('ok')
  })

  it('fails with a readable diff when a chunk grows past its budget', () => {
    const result = checkBundleSize({
      distDir: createDist({ 'index-AbCd1234.js': kb(1), 'AnalyticsPage-Xy12Ab34.js': kb(60) }),
      budgets: { tolerance: 0.05, chunks: { AnalyticsPage: { gzipKb: 40 } } },
    })
    expect(result.passed).toBe(false)
    expect(result.rows[0].status).toBe('over')
    expect(result.errors[0]).toMatch(
      /"AnalyticsPage" is .* over its 40\.00 kB budget by .* \(\+\d+\.\d%\)/
    )

    const table = formatBudgetTable(result.rows)
    expect(table).toMatch(/\| AnalyticsPage \| 40\.00 \| .* \| \+.* kB \(\+.*%\) \| ❌ \|/)
  })

  it('fails when the total size is over budget', () => {
    const result = checkBundleSize({
      distDir: createDist({ 'index-AbCd1234.js': kb(30), 'HomePage-Qw12Er34.js': kb(30) }),
      budgets: { tolerance: 0.05, total: { rawKb: 40, gzipKb: 40 }, chunks: {} },
    })
    expect(result.passed).toBe(false)
    expect(result.errors.some((error) => error.includes('"total (gzip)"'))).toBe(true)
  })

  it('fails when a chunk without a budget becomes large', () => {
    const result = checkBundleSize({
      distDir: createDist({ 'index-AbCd1234.js': kb(1), 'SyntaxHighlighter-Mn12Bv34.js': kb(30) }),
      budgets: { tolerance: 0.05, untrackedMaxGzipKb: 10, chunks: {} },
    })
    expect(result.passed).toBe(false)
    expect(result.rows[0].status).toBe('new')
    expect(result.errors[0]).toMatch(/"SyntaxHighlighter" .* has no budget/)
  })

  it('only notes a budgeted chunk that no longer exists', () => {
    const result = checkBundleSize({
      distDir: createDist({ 'index-AbCd1234.js': kb(1) }),
      budgets: { tolerance: 0.05, chunks: { OldPage: { gzipKb: 12 } } },
    })
    expect(result.passed).toBe(true)
    expect(result.rows[0].status).toBe('gone')
  })

  it('creates budgets for the total, the entry and the largest chunks', () => {
    const distDir = createDist({
      'index-AbCd1234.js': kb(5),
      'AnalyticsPage-Xy12Ab34.js': kb(40),
      'HomePage-Qw12Er34.js': kb(20),
      'AboutPage-Lk12Jh34.js': kb(2),
    })
    const result = checkBundleSize({ distDir, budgets: null })
    const budgets = createBudgets(result, 2)
    expect(Object.keys(budgets.chunks)).toEqual(['entry', 'AnalyticsPage', 'HomePage'])
    expect(budgets.untrackedMaxGzipKb).toBe(
      Math.round(budgets.chunks.HomePage.gzipKb * 2 * 100) / 100
    )
    expect(budgets.total.rawKb).toBe(67)

    // A fresh budget always passes against the build it came from.
    expect(checkBundleSize({ distDir, budgets }).passed).toBe(true)
  })
})
