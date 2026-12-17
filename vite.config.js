import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const PRECACHE_EXTENSIONS = new Set([
  '.js',
  '.css',
  '.woff',
  '.woff2',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.webmanifest',
  '.json',
])

export function collectDistPrecacheAssets(distDir) {
  if (!fs.existsSync(distDir)) return []

  const assets = []
  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(fullPath)
        continue
      }
      if (!entry.isFile()) continue
      const rel = `/${path.relative(distDir, fullPath).replace(/\\/g, '/')}`
      if (rel === '/sw.js' || rel.endsWith('.map')) continue
      // Landing photos are decoration, so they are not part of the offline install.
      if (/^\/assets\/(category|tools)-.*\.webp$/.test(rel)) continue
      const ext = path.extname(entry.name).toLowerCase()
      if (rel === '/index.html' || PRECACHE_EXTENSIONS.has(ext)) {
        assets.push(rel)
      }
    }
  }

  walk(distDir)
  return assets.sort()
}

export function injectPrecacheManifestIntoSw(distDir) {
  const swPath = path.join(distDir, 'sw.js')
  if (!fs.existsSync(swPath)) return null

  const assets = collectDistPrecacheAssets(distDir)
  const hash = crypto.createHash('sha256')
  for (const rel of assets) {
    hash.update(rel)
    if (!rel.startsWith('/assets/')) {
      hash.update(fs.readFileSync(path.join(distDir, rel.slice(1))))
    }
  }
  const version = hash.digest('hex').slice(0, 12)

  const swSource = fs.readFileSync(swPath, 'utf8')
  const updated = swSource
    .replace(
      /const CACHE_VERSION = ['"][^'"]+['"] \/\/ __SW_VERSION_MARKER__/,
      `const CACHE_VERSION = '${version}'`
    )
    .replace(
      /const GENERATED_PRECACHE_ASSETS = \[\] \/\/ __SW_PRECACHE_MARKER__/,
      `const GENERATED_PRECACHE_ASSETS = ${JSON.stringify(assets)}`
    )

  fs.writeFileSync(swPath, updated, 'utf8')
  return { version, assets }
}

function pwaPrecachePlugin() {
  let outDir = 'dist'
  return {
    name: 'open-agents-pwa-precache',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir || 'dist'
    },
    closeBundle() {
      const distDir = path.resolve(process.cwd(), outDir)
      injectPrecacheManifestIntoSw(distDir)
    },
  }
}

export default defineConfig({
  plugins: [react(), pwaPrecachePlugin()],
  build: {
    rolldownOptions: {
      output: {
        // The registry loads every agent at startup. One chunk per definition
        // meant hundreds of requests before the first agent could be shown, so
        // they ship grouped. scripts/bundle-budgets.json tracks them as "agents".
        codeSplitting: {
          groups: [
            {
              name: 'agents',
              test: /[\\/]src[\\/]agents[\\/]definitions[\\/]/,
              maxSize: 150 * 1024,
            },
          ],
        },
      },
    },
  },
})
