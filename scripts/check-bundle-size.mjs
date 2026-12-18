import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

// Hard limits for the main entry chunk. These stay as a safety net on top of the
// per-chunk budgets in bundle-budgets.json.
// Baseline uncompressed: ~1,257 kB (1.23 MB)
// Baseline gzip: ~335 kB
export const DEFAULT_BUDGETS = {
  // Main chunk raw (uncompressed) limit in bytes: 1,310,720 (~1,280 kB / 1.25 MB)
  maxMainRawBytes: 1280 * 1024,
  // Main chunk gzip limit in bytes: 358,400 (~350 kB)
  maxMainGzipBytes: 350 * 1024,
}

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url))
export const BUDGET_FILE = path.join(SCRIPTS_DIR, 'bundle-budgets.json')

// A chunk may grow this much over its budget before CI fails.
export const DEFAULT_TOLERANCE = 0.05

// Small chunks always get at least this much room, so a few new lines of code don't fail CI.
export const DEFAULT_MIN_GROWTH_KB = 1

// A chunk without its own budget must stay under this many times the smallest tracked chunk.
export const UNTRACKED_HEADROOM = 2

// How many of the largest chunks get their own line in the budget file.
export const TRACKED_CHUNK_COUNT = 10

// The entry script always gets this key, so it can't be mixed up with other "index-*.js" chunks.
export const ENTRY_KEY = 'entry'

export const ROUTE_PAGE_NAMES = [
  'HomePage',
  'AgentPage',
  'ComparePage',
  'BattleModeLanding',
  'BattleModeSetup',
  'BattleModeArena',
  'BattleModeWinner',
  'WorkflowLibrary',
  'WorkflowBuilder',
  'WorkflowDetail',
  'WorkflowRunner',
  'NotFoundPage',
  'SuitesPage',
  'CollectionsPage',
  'CollectionDetailPage',
  'AutomationsPage',
  'AutomationDetailPage',
  'MarketplacePage',
  'MarketplaceDraftsPage',
  'MarketplaceDraftPage',
  'Privacy',
  'TermsOfService',
  'SettingsPage',
  'AnalyticsPage',
  'AboutPage',
  'PortfolioPage',
  'FeedbackPage',
]

/**
 * Calculates raw and gzipped sizes for a given buffer.
 */
function getSizes(buffer) {
  const rawSize = buffer.length
  const gzipSize = zlib.gzipSync(buffer).length
  return {
    rawSize,
    gzipSize,
    rawKb: (rawSize / 1024).toFixed(2),
    gzipKb: (gzipSize / 1024).toFixed(2),
  }
}

function toKb(bytes) {
  return Math.round((bytes / 1024) * 100) / 100
}

/**
 * Turns a built file name into a name that stays the same between builds.
 * Vite adds an 8 character content hash: "AnalyticsPage-B3xK9_aQ.js" -> "AnalyticsPage".
 */
export function chunkKey(fileName) {
  const match = fileName.match(/^(.+)-[\w-]{8}\.js$/)
  return match ? match[1] : fileName.replace(/\.js$/, '')
}

/**
 * Reads the budget file. Returns null when there is no budget file yet.
 */
export function readBudgets(budgetFile = BUDGET_FILE) {
  if (!fs.existsSync(budgetFile)) {
    return null
  }
  return JSON.parse(fs.readFileSync(budgetFile, 'utf8'))
}

/**
 * Compares one measured size (in kB) with its budget and returns a report row.
 */
function compare(name, budgetKb, actualKb, tolerance, minGrowthKb) {
  const diffKb = Math.round((actualKb - budgetKb) * 100) / 100
  const diffPercent = budgetKb > 0 ? (diffKb / budgetKb) * 100 : 0
  const allowedKb = Math.max(budgetKb * tolerance, minGrowthKb)
  const over = diffKb > allowedKb
  return { name, budgetKb, actualKb, diffKb, diffPercent, status: over ? 'over' : 'ok' }
}

/**
 * Checks bundle chunk sizes against agreed size budgets.
 *
 * @param {Object} options
 * @param {string} [options.distDir] - Path to dist directory (defaults to ./dist)
 * @param {number} [options.maxMainRawBytes] - Maximum raw bytes for main chunk
 * @param {number} [options.maxMainGzipBytes] - Maximum gzip bytes for main chunk
 * @param {Object|null} [options.budgets] - Budget object (defaults to scripts/bundle-budgets.json)
 * @param {number} [options.tolerance] - Allowed growth over a budget, 0.05 means 5%
 * @param {number} [options.minGrowthKb] - Allowed growth in kB for small chunks
 * @returns {{ passed: boolean, mainChunk: Object, pageChunks: Array, allChunks: Array, chunks: Array, totals: Object, rows: Array, errors: Array }}
 */
export function checkBundleSize(options = {}) {
  const distDir = options.distDir || path.resolve(process.cwd(), 'dist')
  const assetsDir = path.join(distDir, 'assets')
  const maxMainRawBytes = options.maxMainRawBytes ?? DEFAULT_BUDGETS.maxMainRawBytes
  const maxMainGzipBytes = options.maxMainGzipBytes ?? DEFAULT_BUDGETS.maxMainGzipBytes
  const budgets = options.budgets !== undefined ? options.budgets : readBudgets()
  const tolerance = options.tolerance ?? budgets?.tolerance ?? DEFAULT_TOLERANCE
  const minGrowthKb = options.minGrowthKb ?? budgets?.minGrowthKb ?? DEFAULT_MIN_GROWTH_KB

  if (!fs.existsSync(distDir) || !fs.existsSync(assetsDir)) {
    throw new Error(
      `Build output not found at ${distDir}. Run "npm run build" before checking bundle size.`
    )
  }

  // Find the entry script from dist/index.html
  const indexPath = path.join(distDir, 'index.html')
  let mainScriptName = null
  if (fs.existsSync(indexPath)) {
    const html = fs.readFileSync(indexPath, 'utf8')
    const match = html.match(/<script[^>]+src=["'](?:\.\/|\/)?assets\/([^"']+\.js)["']/i)
    if (match) {
      mainScriptName = match[1]
    }
  }

  const files = fs.readdirSync(assetsDir)
  const jsFiles = files.filter((f) => f.endsWith('.js'))

  if (!mainScriptName) {
    const fallbackMain = jsFiles.find((f) => f.startsWith('index-'))
    if (fallbackMain) {
      mainScriptName = fallbackMain
    }
  }

  if (!mainScriptName) {
    throw new Error('Unable to identify main entry script in dist/assets.')
  }

  const allChunks = []
  let mainChunk = null
  const pageChunks = []
  // Chunks grouped by their stable name. Two files can share a name
  // (for example two "index-*.js" chunks from different packages), so their sizes are added up.
  const chunksByKey = new Map()
  const totals = { rawSize: 0, gzipSize: 0 }

  for (const file of jsFiles) {
    const filePath = path.join(assetsDir, file)
    const content = fs.readFileSync(filePath)
    const sizes = getSizes(content)
    const key = file === mainScriptName ? ENTRY_KEY : chunkKey(file)
    const chunkInfo = {
      name: file,
      key,
      path: filePath,
      ...sizes,
    }

    allChunks.push(chunkInfo)
    totals.rawSize += sizes.rawSize
    totals.gzipSize += sizes.gzipSize

    if (!chunksByKey.has(key)) {
      chunksByKey.set(key, { key, files: [], rawSize: 0, gzipSize: 0 })
    }
    const group = chunksByKey.get(key)
    group.files.push(file)
    group.rawSize += sizes.rawSize
    group.gzipSize += sizes.gzipSize

    if (file === mainScriptName) {
      mainChunk = chunkInfo
    } else if (
      ROUTE_PAGE_NAMES.some((pageName) => file.startsWith(`${pageName}-`)) ||
      file.includes('Page-')
    ) {
      pageChunks.push(chunkInfo)
    }
  }

  const chunks = [...chunksByKey.values()]
    .map((group) => ({ ...group, rawKb: toKb(group.rawSize), gzipKb: toKb(group.gzipSize) }))
    .sort((a, b) => b.gzipSize - a.gzipSize)

  const errors = []
  if (!mainChunk) {
    errors.push(`Main entry script "${mainScriptName}" was not found in ${assetsDir}.`)
  } else {
    if (mainChunk.rawSize > maxMainRawBytes) {
      const overKb = ((mainChunk.rawSize - maxMainRawBytes) / 1024).toFixed(2)
      errors.push(
        `Main chunk "${mainChunk.name}" raw size (${mainChunk.rawKb} kB) exceeds limit of ${(maxMainRawBytes / 1024).toFixed(2)} kB by ${overKb} kB.`
      )
    }
    if (mainChunk.gzipSize > maxMainGzipBytes) {
      const overGzipKb = ((mainChunk.gzipSize - maxMainGzipBytes) / 1024).toFixed(2)
      errors.push(
        `Main chunk "${mainChunk.name}" gzip size (${mainChunk.gzipKb} kB) exceeds limit of ${(maxMainGzipBytes / 1024).toFixed(2)} kB by ${overGzipKb} kB.`
      )
    }
  }

  // Per-chunk budgets. Every row ends up in the printed table, failing or not.
  const rows = []
  if (budgets) {
    if (budgets.total) {
      const rawKb = toKb(totals.rawSize)
      const gzipKb = toKb(totals.gzipSize)
      rows.push(compare('total (raw)', budgets.total.rawKb, rawKb, tolerance, minGrowthKb))
      rows.push(compare('total (gzip)', budgets.total.gzipKb, gzipKb, tolerance, minGrowthKb))
    }

    for (const [key, budget] of Object.entries(budgets.chunks || {})) {
      const chunk = chunksByKey.get(key)
      if (!chunk) {
        // The chunk was renamed or removed. That can't make the app bigger, so it only gets a note.
        rows.push({
          name: key,
          budgetKb: budget.gzipKb,
          actualKb: 0,
          diffKb: -budget.gzipKb,
          diffPercent: -100,
          status: 'gone',
        })
        continue
      }
      rows.push(compare(key, budget.gzipKb, toKb(chunk.gzipSize), tolerance, minGrowthKb))
    }

    // A chunk without its own budget has a shared limit (twice the smallest tracked chunk).
    // This catches a brand new heavy chunk, or a small one that suddenly grew a lot.
    if (budgets.untrackedMaxGzipKb) {
      for (const chunk of chunks) {
        if (budgets.chunks?.[chunk.key]) continue
        if (chunk.gzipKb > budgets.untrackedMaxGzipKb) {
          const row = compare(chunk.key, budgets.untrackedMaxGzipKb, chunk.gzipKb, 0, 0)
          rows.push({ ...row, status: 'new' })
        }
      }
    }

    for (const row of rows) {
      if (row.status === 'over') {
        errors.push(
          `"${row.name}" is ${row.actualKb.toFixed(2)} kB, over its ${row.budgetKb.toFixed(2)} kB budget by ${row.diffKb.toFixed(2)} kB (+${row.diffPercent.toFixed(1)}%).`
        )
      }
      if (row.status === 'new') {
        errors.push(
          `"${row.name}" is ${row.actualKb.toFixed(2)} kB but has no budget (untracked chunks must stay under ${row.budgetKb.toFixed(2)} kB).`
        )
      }
    }
  }

  return {
    passed: errors.length === 0,
    mainChunk,
    pageChunks,
    allChunks,
    chunks,
    totals: { ...totals, rawKb: toKb(totals.rawSize), gzipKb: toKb(totals.gzipSize) },
    tolerance,
    minGrowthKb,
    rows,
    limits: {
      maxMainRawBytes,
      maxMainGzipBytes,
      maxMainRawKb: (maxMainRawBytes / 1024).toFixed(2),
      maxMainGzipKb: (maxMainGzipBytes / 1024).toFixed(2),
    },
    errors,
  }
}

/**
 * Builds a new budget object from a check result: the total, the entry chunk and the
 * largest chunks. Used by `--update` after an intended size change.
 */
export function createBudgets(result, count = TRACKED_CHUNK_COUNT) {
  const entry = result.chunks.find((chunk) => chunk.key === ENTRY_KEY)
  const largest = result.chunks.filter((chunk) => chunk.key !== ENTRY_KEY).slice(0, count)
  const tracked = entry ? [entry, ...largest] : largest

  const chunks = {}
  for (const chunk of tracked) {
    chunks[chunk.key] = { gzipKb: chunk.gzipKb }
  }

  const smallestTracked = largest.length > 0 ? largest[largest.length - 1].gzipKb : 0

  return {
    tolerance: result.tolerance ?? DEFAULT_TOLERANCE,
    minGrowthKb: result.minGrowthKb ?? DEFAULT_MIN_GROWTH_KB,
    total: { rawKb: result.totals.rawKb, gzipKb: result.totals.gzipKb },
    untrackedMaxGzipKb: Math.round(smallestTracked * UNTRACKED_HEADROOM * 100) / 100,
    chunks,
  }
}

function formatChange(row) {
  if (row.status === 'gone') return 'removed'
  const sign = row.diffKb > 0 ? '+' : ''
  return `${sign}${row.diffKb.toFixed(2)} kB (${sign}${row.diffPercent.toFixed(1)}%)`
}

const STATUS_ICON = { ok: '✅', over: '❌', new: '❌ no budget', gone: 'ℹ️' }

/**
 * Formats the budget rows as a Markdown table. The same text works in the terminal
 * and in the GitHub Actions job summary.
 */
export function formatBudgetTable(rows) {
  const lines = [
    '| Chunk | Budget (kB) | Actual (kB) | Change | Status |',
    '| --- | ---: | ---: | ---: | --- |',
  ]
  for (const row of rows) {
    lines.push(
      `| ${row.name} | ${row.budgetKb.toFixed(2)} | ${row.actualKb.toFixed(2)} | ${formatChange(row)} | ${STATUS_ICON[row.status]} |`
    )
  }
  return lines.join('\n')
}

// When executed directly via node scripts/check-bundle-size.mjs
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))

if (isDirectRun || process.argv.includes('--run')) {
  try {
    console.log('📦 Checking bundle size budgets...\n')

    if (process.argv.includes('--update')) {
      const result = checkBundleSize({ budgets: null })
      const budgets = createBudgets(result)
      fs.writeFileSync(BUDGET_FILE, JSON.stringify(budgets, null, 2) + '\n')
      console.log(`✅ Wrote new budgets to ${path.relative(process.cwd(), BUDGET_FILE)}:\n`)
      console.log(formatBudgetTable(checkBundleSize({ budgets }).rows))
      process.exit(0)
    }

    const result = checkBundleSize()

    console.log('--- All JavaScript chunks (largest first) ---')
    result.chunks.forEach((chunk) => {
      const files = chunk.files.length > 1 ? `  [${chunk.files.length} files]` : ''
      console.log(
        `  • ${chunk.key.padEnd(35)} ${chunk.rawKb.toFixed(2).padStart(9)} kB  (gzip: ${chunk.gzipKb.toFixed(2).padStart(8)} kB)${files}`
      )
    })
    console.log(
      `  Total:${' '.repeat(32)}${result.totals.rawKb.toFixed(2).padStart(9)} kB  (gzip: ${result.totals.gzipKb.toFixed(2).padStart(8)} kB)\n`
    )

    console.log('--- Main Entry Chunk ---')
    console.log(
      `  • ${result.mainChunk.name.padEnd(35)} ${result.mainChunk.rawKb.padStart(8)} kB  (gzip: ${result.mainChunk.gzipKb.padStart(7)} kB)`
    )
    console.log(
      `  Budget Limit:                       ${result.limits.maxMainRawKb.padStart(8)} kB  (gzip: ${result.limits.maxMainGzipKb.padStart(7)} kB)\n`
    )

    if (result.rows.length > 0) {
      const table = formatBudgetTable(result.rows)
      const allowed = `${result.tolerance * 100}% or ${result.minGrowthKb} kB, whichever is larger`
      console.log(`--- Budgets (chunks are gzip sizes, allowed growth: ${allowed}) ---`)
      console.log(table + '\n')

      // Show the same table on the GitHub Actions run page.
      if (process.env.GITHUB_STEP_SUMMARY) {
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Bundle size\n\n${table}\n`)
      }
    } else {
      console.log('ℹ️  No scripts/bundle-budgets.json yet. Create it with:')
      console.log('   npm run check:bundle-size -- --update\n')
    }

    if (!result.passed) {
      console.error('❌ Bundle size budget check FAILED:')
      result.errors.forEach((err) => console.error(`   - ${err}`))
      console.error('\nWhat to do:')
      console.error(
        '   1. Find what was added to the chunk. Load heavy libraries later with import().'
      )
      console.error('   2. If the growth is expected, run: npm run check:bundle-size -- --update')
      console.error('      Commit scripts/bundle-budgets.json and explain the growth in your PR.')
      process.exit(1)
    } else {
      console.log('✅ Bundle size budget check PASSED: all chunks are within budget.')
      process.exit(0)
    }
  } catch (err) {
    console.error(`❌ Error during bundle size check: ${err.message}`)
    process.exit(1)
  }
}
