import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  applyBatchAsync,
  applyBatchSync,
  clearStoreSync,
  hydrateStore,
  loadRecordsSync,
  persistBatch,
} from './recordStore'

function createFakeIndexedDB({ failTransaction = false } = {}) {
  const databases = new Map()

  const makeReq = (executor) => {
    const req = {
      result: undefined,
      error: null,
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
    }
    queueMicrotask(() => executor(req))
    return req
  }

  return {
    databases,
    open(name) {
      return makeReq((req) => {
        let db = databases.get(name)
        const needsUpgrade = !db
        if (!db) {
          const stores = new Map()
          db = {
            objectStoreNames: {
              contains: (storeName) => stores.has(storeName),
            },
            createObjectStore: (storeName) => {
              stores.set(storeName, new Map())
            },
            transaction: (storeName) => {
              const storeData = stores.get(storeName)
              const pendingOps = []
              const tx = {
                error: null,
                oncomplete: null,
                onerror: null,
                onabort: null,
                objectStore: () => ({
                  put: (value, key) => pendingOps.push(() => storeData.set(key, value)),
                  delete: (key) => pendingOps.push(() => storeData.delete(key)),
                  clear: () => pendingOps.push(() => storeData.clear()),
                  openCursor: () => {
                    const entries = Array.from(storeData.entries())
                    let idx = 0
                    const cursorReq = { result: null, onsuccess: null, onerror: null }
                    const emitNext = () => {
                      queueMicrotask(() => {
                        if (idx < entries.length) {
                          const [key, value] = entries[idx++]
                          cursorReq.result = { key, value, continue: emitNext }
                        } else {
                          cursorReq.result = null
                        }
                        cursorReq.onsuccess?.()
                      })
                    }
                    emitNext()
                    return cursorReq
                  },
                }),
              }
              queueMicrotask(() => {
                if (failTransaction) {
                  tx.error = new DOMException('Quota exceeded', 'QuotaExceededError')
                  tx.onerror?.()
                } else {
                  for (const op of pendingOps) op()
                  tx.oncomplete?.()
                }
              })
              return tx
            },
            _stores: stores,
          }
          databases.set(name, db)
        }
        req.result = db
        if (needsUpgrade) {
          req.onupgradeneeded?.()
        }
        req.onsuccess?.()
      })
    },
  }
}

describe('recordStore', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('writes only the changed record when existing records are present (O(1) write)', () => {
    for (let i = 0; i < 100; i += 1) {
      localStorage.setItem(`oa_analytics:ev_${i}`, JSON.stringify({ id: `ev_${i}`, timestamp: i }))
    }

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem')
    const result = persistBatch('analytics', {
      puts: [['ev_100', { id: 'ev_100', timestamp: 100 }]],
    })

    expect(result.ok).toBe(true)
    expect(setItemSpy).toHaveBeenCalledTimes(1)
    expect(setItemSpy).toHaveBeenCalledWith(
      'oa_analytics:ev_100',
      JSON.stringify({ id: 'ev_100', timestamp: 100 })
    )
  })

  it('rolls back an entire batch as a unit when a write fails', () => {
    applyBatchSync('scheduled_jobs', {
      puts: [['job_1', { id: 'job_1', enabled: true }]],
    })

    const realSetItem = Storage.prototype.setItem
    let calls = 0
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      calls += 1
      if (calls === 2) {
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      }
      return realSetItem.call(this, key, value)
    })

    const result = applyBatchSync('scheduled_jobs', {
      puts: [
        ['job_1', { id: 'job_1', enabled: false }],
        ['job_2', { id: 'job_2', enabled: true }],
      ],
    })

    expect(result).toMatchObject({ ok: false, reason: 'quota' })
    const records = loadRecordsSync('scheduled_jobs')
    expect(records).toEqual([{ id: 'job_1', value: { id: 'job_1', enabled: true } }])
  })

  it('hydrates from IndexedDB and migrates legacy monolithic localStorage data once', async () => {
    const fakeIdb = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', fakeIdb)

    localStorage.setItem(
      'OpenAgents_history',
      JSON.stringify([
        { id: 'run_1', agentId: 'a1', output: 'one', timestamp: 10 },
        { id: 'run_2', agentId: 'a2', output: 'two', timestamp: 20 },
      ])
    )

    const hydrated = await hydrateStore('history')
    expect(hydrated.map((r) => r.id).sort()).toEqual(['run_1', 'run_2'])
    expect(localStorage.getItem('OpenAgents_history')).toBeNull()

    const db = fakeIdb.databases.get('open-agents-data')
    expect(db._stores.get('history').size).toBe(2)
  })

  it('reports transaction failure atomically in IndexedDB mode', async () => {
    const fakeIdb = createFakeIndexedDB({ failTransaction: true })
    vi.stubGlobal('indexedDB', fakeIdb)

    const result = await applyBatchAsync('history', {
      puts: [['run_fail', { id: 'run_fail' }]],
    })
    expect(result).toMatchObject({ ok: false, reason: 'quota' })
  })

  it('clears both per-record keys and legacy monolithic key', () => {
    localStorage.setItem('oa_execution_traces', JSON.stringify([{ runId: 'legacy' }]))
    localStorage.setItem('oa_execution_traces:run_new', JSON.stringify({ runId: 'run_new' }))

    const res = clearStoreSync('execution_traces')
    expect(res.ok).toBe(true)
    expect(loadRecordsSync('execution_traces')).toEqual([])
    expect(localStorage.getItem('oa_execution_traces')).toBeNull()
  })
})
