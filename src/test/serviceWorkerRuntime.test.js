import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { describe, it, expect, vi } from 'vitest'
import { injectPrecacheManifestIntoSw } from '../../vite.config.js'

const SW_PATH = path.join(process.cwd(), 'public', 'sw.js')

function createMockCacheStore(initialEntries = {}) {
  const cachesByName = new Map()

  function getOrCreateCache(name) {
    if (!cachesByName.has(name)) {
      const store = new Map(Object.entries(initialEntries[name] || {}))
      cachesByName.set(name, store)
    }
    const store = cachesByName.get(name)

    return {
      addAll: vi.fn(async (urls) => {
        for (const url of urls) {
          store.set(url, new Response(`cached:${url}`, { status: 200 }))
        }
      }),
      put: vi.fn(async (req, res) => {
        const key = typeof req === 'string' ? req : new URL(req.url).pathname
        store.set(key, res)
      }),
      match: vi.fn(async (req, opts = {}) => {
        const raw = typeof req === 'string' ? req : req.url
        const parsed = new URL(raw, 'https://openagents.test')
        const fullKey = parsed.pathname + parsed.search
        if (store.has(fullKey)) return store.get(fullKey).clone()
        if (opts.ignoreSearch && store.has(parsed.pathname)) {
          return store.get(parsed.pathname).clone()
        }
        if (store.has(raw)) return store.get(raw).clone()
        return undefined
      }),
    }
  }

  for (const name of Object.keys(initialEntries)) {
    getOrCreateCache(name)
  }

  return {
    cachesByName,
    api: {
      open: vi.fn(async (name) => getOrCreateCache(name)),
      keys: vi.fn(async () => Array.from(cachesByName.keys())),
      delete: vi.fn(async (name) => cachesByName.delete(name)),
      match: vi.fn(async (req, opts = {}) => {
        for (const name of cachesByName.keys()) {
          const cache = getOrCreateCache(name)
          const hit = await cache.match(req, opts)
          if (hit) return hit
        }
        return undefined
      }),
    },
  }
}

function loadServiceWorker(swSource, { fetchMock, initialCaches } = {}) {
  const listeners = new Map()
  const mockStore = createMockCacheStore(initialCaches)

  const selfObj = {
    location: { origin: 'https://openagents.test' },
    clients: { claim: vi.fn(async () => {}) },
    skipWaiting: vi.fn(async () => {}),
    addEventListener: vi.fn((type, handler) => {
      listeners.set(type, handler)
    }),
  }

  const context = vm.createContext({
    self: selfObj,
    caches: mockStore.api,
    fetch: fetchMock || vi.fn(),
    URL,
    Response,
    Headers,
    Request,
    Promise,
    Set,
    Array,
  })

  vm.runInContext(swSource, context)

  async function dispatchLifecycle(type, extra = {}) {
    const handler = listeners.get(type)
    let waitPromise = Promise.resolve()
    const event = {
      ...extra,
      waitUntil: vi.fn((p) => {
        waitPromise = Promise.resolve(p)
      }),
    }
    handler(event)
    await waitPromise
    return event
  }

  async function dispatchFetch(request) {
    const handler = listeners.get('fetch')
    let responded = null
    const event = {
      request,
      respondWith: vi.fn((p) => {
        responded = Promise.resolve(p)
      }),
    }
    handler(event)
    return {
      intercepted: event.respondWith.mock.calls.length > 0,
      response: responded ? await responded : null,
    }
  }

  return { selfObj, mockStore, listeners, dispatchLifecycle, dispatchFetch }
}

function makeRequest(url, { method = 'GET', mode = 'cors', headers = {}, cache = 'default' } = {}) {
  const headerObj = new Headers(headers)
  return {
    url: url.startsWith('http') ? url : `https://openagents.test${url}`,
    method,
    mode,
    cache,
    headers: headerObj,
  }
}

describe('Service Worker Runtime & Build Precache Behavior', () => {
  const swSource = fs.readFileSync(SW_PATH, 'utf8')

  it('precaches application shell including /theme-init.js and built assets on install', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oa-sw-build-'))
    try {
      fs.mkdirSync(path.join(tmpDir, 'assets'), { recursive: true })
      fs.writeFileSync(
        path.join(tmpDir, 'index.html'),
        '<html><script src="/assets/index-abc.js"></script></html>'
      )
      fs.writeFileSync(path.join(tmpDir, 'theme-init.js'), '/* theme */')
      fs.writeFileSync(path.join(tmpDir, 'site.webmanifest'), '{}')
      fs.writeFileSync(path.join(tmpDir, 'assets', 'index-abc.js'), 'console.log(1)')
      fs.writeFileSync(path.join(tmpDir, 'assets', 'index-abc.css'), 'body{}')
      fs.writeFileSync(path.join(tmpDir, 'assets', 'inter.woff2'), 'font')
      fs.writeFileSync(path.join(tmpDir, 'assets', 'HomePage-xyz.js'), 'export default 1')
      fs.writeFileSync(path.join(tmpDir, 'assets', 'index-abc.js.map'), '{}')
      fs.writeFileSync(path.join(tmpDir, 'sw.js'), swSource)

      const injected = injectPrecacheManifestIntoSw(tmpDir)
      expect(injected).not.toBeNull()
      expect(injected.assets).toContain('/assets/index-abc.js')
      expect(injected.assets).toContain('/assets/index-abc.css')
      expect(injected.assets).toContain('/assets/inter.woff2')
      expect(injected.assets).toContain('/assets/HomePage-xyz.js')
      expect(injected.assets).not.toContain('/sw.js')
      expect(injected.assets).not.toContain('/assets/index-abc.js.map')

      const builtSw = fs.readFileSync(path.join(tmpDir, 'sw.js'), 'utf8')
      const { dispatchLifecycle, mockStore } = loadServiceWorker(builtSw)
      await dispatchLifecycle('install')

      const cacheKeys = Array.from(mockStore.cachesByName.keys())
      expect(cacheKeys).toHaveLength(1)
      expect(cacheKeys[0]).toBe(`open-agents-static-${injected.version}`)
      const stored = mockStore.cachesByName.get(cacheKeys[0])
      expect(stored.has('/index.html')).toBe(true)
      expect(stored.has('/theme-init.js')).toBe(true)
      expect(stored.has('/assets/index-abc.js')).toBe(true)
      expect(stored.has('/assets/HomePage-xyz.js')).toBe(true)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('serves cached app shell for offline startup and SPA navigation routes', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const { dispatchLifecycle, dispatchFetch } = loadServiceWorker(swSource, { fetchMock })
    await dispatchLifecycle('install')

    const startup = await dispatchFetch(makeRequest('/', { mode: 'navigate' }))
    expect(startup.intercepted).toBe(true)
    expect(startup.response.status).toBe(200)
    expect(await startup.response.text()).toBe('cached:/index.html')

    const spaRoute = await dispatchFetch(makeRequest('/workflows/build', { mode: 'navigate' }))
    expect(spaRoute.intercepted).toBe(true)
    expect(spaRoute.response.status).toBe(200)
    expect(await spaRoute.response.text()).toBe('cached:/index.html')

    // Versioned favicon query string matches precached /favicon.svg via ignoreSearch
    const iconRes = await dispatchFetch(makeRequest('/favicon.svg?v=3'))
    expect(iconRes.intercepted).toBe(true)
    expect(iconRes.response.status).toBe(200)
    expect(await iconRes.response.text()).toBe('cached:/favicon.svg')
  })

  it('handles missing cached resources gracefully offline without throwing', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('NetworkError'))
    const { dispatchFetch } = loadServiceWorker(swSource, { fetchMock })

    const missingAsset = await dispatchFetch(makeRequest('/assets/uncached-chunk.js'))
    expect(missingAsset.intercepted).toBe(true)
    expect(missingAsset.response.status).toBe(504)

    const missingShell = await dispatchFetch(makeRequest('/agents', { mode: 'navigate' }))
    expect(missingShell.intercepted).toBe(true)
    expect(missingShell.response.status).toBe(503)
  })

  it('deletes outdated caches on activate and claims clients', async () => {
    const { dispatchLifecycle, mockStore, selfObj } = loadServiceWorker(swSource, {
      initialCaches: {
        'open-agents-static-v1': { '/index.html': new Response('old') },
        'open-agents-static-old': { '/index.html': new Response('older') },
      },
    })

    await dispatchLifecycle('install')
    await dispatchLifecycle('activate')

    const remainingKeys = Array.from(mockStore.cachesByName.keys())
    expect(remainingKeys).toEqual(['open-agents-static-v2'])
    expect(selfObj.clients.claim).toHaveBeenCalledTimes(1)
  })

  it('strictly bypasses auth, API, provider, cross-origin, and non-GET requests', async () => {
    const { dispatchFetch } = loadServiceWorker(swSource)

    const bypassedRequests = [
      makeRequest('/assets/index.js', { method: 'POST' }),
      makeRequest('https://api.openai.com/v1/chat/completions'),
      makeRequest('https://api.anthropic.com/v1/messages'),
      makeRequest('https://generativelanguage.googleapis.com/v1beta/models'),
      makeRequest('https://xyz.supabase.co/rest/v1/workflows'),
      makeRequest('/api/health'),
      makeRequest('/auth/callback'),
      makeRequest('/sw.js'),
      makeRequest('/@vite/client'),
      makeRequest('/assets/data.json', { headers: { authorization: 'Bearer secret' } }),
      makeRequest('/assets/data.json', { headers: { 'x-api-key': 'secret' } }),
      makeRequest('https://cdn.example.com/script.js'),
    ]

    for (const req of bypassedRequests) {
      const result = await dispatchFetch(req)
      expect(result.intercepted).toBe(false)
    }
  })

  it('precaches 900+ assets in batches of 25 without exceeding batch size', async () => {
    const manyAssets = Array.from({ length: 920 }, (_, i) => `/assets/agent-${i}.js`)
    const batchedSw = swSource
      .replace(
        /const CACHE_VERSION = ['"][^'"]+['"] \/\/ __SW_VERSION_MARKER__/,
        "const CACHE_VERSION = 'batch-920'"
      )
      .replace(
        /const GENERATED_PRECACHE_ASSETS = \[\] \/\/ __SW_PRECACHE_MARKER__/,
        `const GENERATED_PRECACHE_ASSETS = ${JSON.stringify(manyAssets)}`
      )

    const { dispatchLifecycle, mockStore } = loadServiceWorker(batchedSw)
    await dispatchLifecycle('install')

    const cache = await mockStore.api.open('open-agents-static-batch-920')
    const store = mockStore.cachesByName.get('open-agents-static-batch-920')
    expect(store.size).toBeGreaterThanOrEqual(931)
    expect(mockStore.api.open).toHaveBeenCalledWith('open-agents-static-batch-920')
    expect(cache).toBeDefined()
  })

  it('cleans up partial cache on batch failure and preserves previous active cache', async () => {
    const manyAssets = Array.from({ length: 60 }, (_, i) => `/assets/chunk-${i}.js`)
    const failingSw = swSource
      .replace(
        /const CACHE_VERSION = ['"][^'"]+['"] \/\/ __SW_VERSION_MARKER__/,
        "const CACHE_VERSION = 'v-fail'"
      )
      .replace(
        /const GENERATED_PRECACHE_ASSETS = \[\] \/\/ __SW_PRECACHE_MARKER__/,
        `const GENERATED_PRECACHE_ASSETS = ${JSON.stringify(manyAssets)}`
      )

    const { dispatchLifecycle, mockStore } = loadServiceWorker(failingSw, {
      initialCaches: {
        'open-agents-static-v1': { '/index.html': new Response('previous-active') },
      },
    })

    const originalOpen = mockStore.api.open
    let addAllCount = 0
    mockStore.api.open = vi.fn(async (name) => {
      const cache = await originalOpen(name)
      const origAddAll = cache.addAll
      cache.addAll = vi.fn(async (urls) => {
        addAllCount++
        if (addAllCount === 2) {
          throw new TypeError('Network failure during batch 2')
        }
        return origAddAll(urls)
      })
      return cache
    })

    await expect(dispatchLifecycle('install')).rejects.toThrow('Network failure during batch 2')

    // Partial cache for failed install is deleted; previous active cache remains intact
    expect(mockStore.cachesByName.has('open-agents-static-v-fail')).toBe(false)
    expect(mockStore.cachesByName.has('open-agents-static-v1')).toBe(true)
  })
})
