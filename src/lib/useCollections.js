import { useCallback, useEffect, useState } from 'react'
import {
  applyBatchSync,
  hasIndexedDB,
  hydrateStore,
  loadRecordsSync,
  persistBatch,
} from './recordStore'

export const MAX_COLLECTIONS = 10
export const MAX_AGENTS_PER_COLLECTION = 15
export const COLLECTIONS_STORAGE_KEY = 'oa_agent_collections'
export const DEFAULT_COLLECTION_ID = 'all-agents'
export const MAX_COLLECTION_NAME_LENGTH = 100

const listeners = new Set()

function notify() {
  listeners.forEach((fn) => fn())
}

function createId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }

  return `collection-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * A name that does not clash (case-insensitively) with any existing custom
 * collection, e.g. "Reads (copy)", "Reads (copy 2)". The base is shortened so
 * the result still fits MAX_COLLECTION_NAME_LENGTH.
 */
export function uniqueCollectionName(base, existingNames, label) {
  const taken = new Set(existingNames.map((n) => n.toLowerCase()))
  for (let i = 1; ; i += 1) {
    const suffix = ` (${i === 1 ? label : `${label} ${i}`})`
    const name = `${base.slice(0, MAX_COLLECTION_NAME_LENGTH - suffix.length).trimEnd()}${suffix}`
    if (!taken.has(name.toLowerCase())) return name
  }
}

function createDefaultCollection() {
  const now = new Date().toISOString()

  return {
    id: DEFAULT_COLLECTION_ID,
    name: 'All Agents',
    agentIds: [],
    createdAt: now,
    updatedAt: now,
    isDefault: true,
  }
}

function normalizeCollection(collection) {
  if (!collection || typeof collection !== 'object') return null

  const isDefaultCollection =
    collection.id === DEFAULT_COLLECTION_ID || Boolean(collection.isDefault)
  const name = typeof collection.name === 'string' ? collection.name.trim() : ''
  const normalizedName = isDefaultCollection ? 'All Agents' : name

  if (!normalizedName && !isDefaultCollection) return null

  const now = new Date().toISOString()
  const agentIds = Array.isArray(collection.agentIds)
    ? [
        ...new Set(
          collection.agentIds
            .filter((id) => typeof id === 'string' && id.trim())
            .map((id) => id.trim())
        ),
      ].slice(0, MAX_AGENTS_PER_COLLECTION)
    : []

  return {
    id:
      typeof collection.id === 'string' && collection.id.trim() ? collection.id.trim() : createId(),
    name: normalizedName,
    agentIds,
    createdAt: typeof collection.createdAt === 'string' ? collection.createdAt : now,
    updatedAt: typeof collection.updatedAt === 'string' ? collection.updatedAt : now,
    isDefault: isDefaultCollection,
  }
}

function buildCollections(collections) {
  const normalized = Array.isArray(collections)
    ? collections.map(normalizeCollection).filter(Boolean)
    : []

  const defaultCollection =
    normalized.find((collection) => collection.id === DEFAULT_COLLECTION_ID) ||
    createDefaultCollection()

  const customCollections = normalized.filter(
    (collection) => collection.id !== DEFAULT_COLLECTION_ID
  )

  const uniqueCollections = [defaultCollection, ...customCollections].filter(
    (collection, index, all) => all.findIndex((item) => item.id === collection.id) === index
  )

  return uniqueCollections.slice(0, MAX_COLLECTIONS + 1)
}

export function loadCollections() {
  if (typeof localStorage === 'undefined' && !hasIndexedDB()) return [createDefaultCollection()]

  try {
    const records = loadRecordsSync('collections', {
      getId: (collection, index) =>
        typeof collection.id === 'string' && collection.id ? collection.id : `legacy_${index}`,
    })
    if (records.length === 0) return [createDefaultCollection()]
    return buildCollections(records.map((entry) => entry.value))
  } catch {
    return [createDefaultCollection()]
  }
}

export function saveCollections(collections) {
  if (typeof localStorage === 'undefined' && !hasIndexedDB()) return

  const normalized = Array.isArray(collections)
    ? buildCollections(collections)
    : [createDefaultCollection()]

  const storedRecords = loadRecordsSync('collections', {
    getId: (collection, index) =>
      typeof collection.id === 'string' && collection.id ? collection.id : `legacy_${index}`,
  })
  const prevById = new Map(storedRecords.map((entry) => [entry.id, entry.value]))
  const nextIds = new Set(normalized.map((item) => item.id))

  const puts = []
  for (const item of normalized) {
    const prevItem = prevById.get(item.id)
    if (!prevItem || JSON.stringify(prevItem) !== JSON.stringify(item)) {
      puts.push([item.id, item])
    }
  }
  const deletes = storedRecords.map((entry) => entry.id).filter((id) => !nextIds.has(id))

  if (puts.length === 0 && deletes.length === 0) return

  const result = hasIndexedDB()
    ? persistBatch('collections', { puts, deletes })
    : applyBatchSync('collections', { puts, deletes })
  if (!result.ok) {
    throw result.error || new Error('Could not save collections')
  }
}

function persist(updater) {
  const current = loadCollections()
  const result = updater(current)

  if (!result.ok) {
    return { ...result, collections: current }
  }

  const next = Array.isArray(result.collections) ? result.collections : current

  try {
    saveCollections(next, current)
  } catch {
    return {
      ...result,
      ok: false,
      saved: false,
      error: 'Could not save this collection change. Your previous collections are unchanged.',
      collections: current,
    }
  }

  notify()

  return {
    ...result,
    saved: true,
    collections: loadCollections(),
  }
}

export function useCollections() {
  const [collections, setCollections] = useState(loadCollections)

  useEffect(() => {
    let active = true
    if (hasIndexedDB()) {
      hydrateStore('collections', {
        getId: (collection, index) => collection.id || `collection_${index}`,
      }).then((records) => {
        if (!active || records.length === 0) return
        setCollections(buildCollections(records.map((entry) => entry.value)))
      })
    }

    const sync = () => setCollections(loadCollections())

    listeners.add(sync)

    return () => {
      active = false
      listeners.delete(sync)
    }
  }, [])

  const runMutation = useCallback((updater) => {
    const result = persist(updater)
    setCollections(result.collections)
    return result
  }, [])

  const createCollection = useCallback(
    (name) => {
      const trimmedName = typeof name === 'string' ? name.trim() : ''

      if (!trimmedName) {
        return { ok: false, error: 'Collection name is required.' }
      }

      return runMutation((current) => {
        const customCollections = current.filter(
          (collection) => collection.id !== DEFAULT_COLLECTION_ID
        )

        if (customCollections.length >= MAX_COLLECTIONS) {
          return {
            ok: false,
            error: `You can create up to ${MAX_COLLECTIONS} collections.`,
          }
        }

        const duplicateName = current.some(
          (collection) => collection.name.toLowerCase() === trimmedName.toLowerCase()
        )

        if (duplicateName) {
          return {
            ok: false,
            error: 'A collection with that name already exists.',
          }
        }

        const now = new Date().toISOString()
        const collection = {
          id: createId(),
          name: trimmedName,
          agentIds: [],
          createdAt: now,
          updatedAt: now,
          isDefault: false,
        }

        return {
          ok: true,
          collection,
          collections: [
            current.find((item) => item.id === DEFAULT_COLLECTION_ID) || createDefaultCollection(),
            collection,
            ...customCollections,
          ],
        }
      })
    },
    [runMutation]
  )

  const deleteCollection = useCallback(
    (collectionId) => {
      if (collectionId === DEFAULT_COLLECTION_ID) {
        return { ok: false, error: 'The default collection cannot be deleted.' }
      }

      return runMutation((current) => {
        const collectionToDelete = current.find((item) => item.id === collectionId)

        if (!collectionToDelete) {
          return { ok: false, error: 'Collection not found.' }
        }

        const defaultCollection =
          current.find((item) => item.id === DEFAULT_COLLECTION_ID) || createDefaultCollection()
        const now = new Date().toISOString()

        return {
          ok: true,
          collections: current
            .filter((collection) => collection.id !== collectionId)
            .map((collection) =>
              collection.id === DEFAULT_COLLECTION_ID
                ? {
                    ...collection,
                    agentIds: [
                      ...new Set([...collection.agentIds, ...collectionToDelete.agentIds]),
                    ],
                    updatedAt: now,
                  }
                : collection
            )
            .filter(
              (collection, index, all) =>
                all.findIndex((item) => item.id === collection.id) === index
            )
            .map((collection) =>
              collection.id === DEFAULT_COLLECTION_ID
                ? { ...defaultCollection, ...collection, updatedAt: now }
                : collection
            ),
        }
      })
    },
    [runMutation]
  )

  const renameCollection = useCallback(
    (collectionId, name) => {
      const trimmedName = typeof name === 'string' ? name.trim() : ''

      if (!trimmedName) {
        return { ok: false, error: 'Collection name is required.' }
      }

      if (collectionId === DEFAULT_COLLECTION_ID) {
        return { ok: false, error: 'The default collection cannot be renamed.' }
      }

      return runMutation((current) => {
        const duplicateName = current.some(
          (collection) =>
            collection.id !== collectionId &&
            collection.name.toLowerCase() === trimmedName.toLowerCase()
        )

        if (duplicateName) {
          return {
            ok: false,
            error: 'A collection with that name already exists.',
          }
        }

        return {
          ok: true,
          collections: current.map((collection) =>
            collection.id === collectionId
              ? {
                  ...collection,
                  name: trimmedName,
                  updatedAt: new Date().toISOString(),
                }
              : collection
          ),
        }
      })
    },
    [runMutation]
  )

  const addAgentToCollection = useCallback(
    (collectionId, agentId) => {
      if (!collectionId || !agentId) {
        return { ok: false, error: 'Collection and agent are required.' }
      }

      if (collectionId === DEFAULT_COLLECTION_ID) {
        return {
          ok: false,
          error: 'The All agents view already includes every agent. Choose a custom collection.',
        }
      }

      const normalizedAgentId = typeof agentId === 'string' ? agentId.trim() : ''

      if (!normalizedAgentId) {
        return { ok: false, error: 'Agent is required.' }
      }

      return runMutation((current) => {
        const collection = current.find((item) => item.id === collectionId)

        if (!collection) {
          return { ok: false, error: 'Collection not found.' }
        }

        if (collection.agentIds.includes(normalizedAgentId)) {
          return {
            ok: false,
            error: 'This agent is already in that collection.',
          }
        }

        if (collection.agentIds.length >= MAX_AGENTS_PER_COLLECTION) {
          return {
            ok: false,
            error: `Collections can contain up to ${MAX_AGENTS_PER_COLLECTION} agents.`,
          }
        }

        const now = new Date().toISOString()

        return {
          ok: true,
          collections: current.map((item) => {
            if (item.id === collectionId) {
              return {
                ...item,
                agentIds: [...new Set([...item.agentIds, normalizedAgentId])],
                updatedAt: now,
              }
            }
            return item
          }),
        }
      })
    },
    [runMutation]
  )

  const removeAgentFromCollection = useCallback(
    (collectionId, agentId) => {
      if (!collectionId || !agentId) {
        return { ok: false, error: 'Collection and agent are required.' }
      }

      if (collectionId === DEFAULT_COLLECTION_ID) {
        return {
          ok: false,
          error: 'The All agents view includes every agent and cannot be changed.',
        }
      }

      const normalizedAgentId = typeof agentId === 'string' ? agentId.trim() : ''

      return runMutation((current) => {
        const collection = current.find((item) => item.id === collectionId)

        if (!collection) {
          return { ok: false, error: 'Collection not found.' }
        }

        if (!collection.agentIds.includes(normalizedAgentId)) {
          return { ok: false, error: 'This agent is not in that collection.' }
        }

        return {
          ok: true,
          collections: current.map((item) =>
            item.id === collectionId
              ? {
                  ...item,
                  agentIds: item.agentIds.filter((id) => id !== normalizedAgentId),
                  updatedAt: new Date().toISOString(),
                }
              : item
          ),
        }
      })
    },
    [runMutation]
  )

  const moveAgentToCollection = useCallback(
    (agentId, collectionId) => {
      if (!collectionId || !agentId) {
        return { ok: false, error: 'Collection and agent are required.' }
      }

      if (collectionId === DEFAULT_COLLECTION_ID) {
        return {
          ok: false,
          error: 'The All agents view already includes every agent. Choose a custom collection.',
        }
      }

      const normalizedAgentId = typeof agentId === 'string' ? agentId.trim() : ''

      if (!normalizedAgentId) {
        return { ok: false, error: 'Agent is required.' }
      }

      return runMutation((current) => {
        const target = current.find((item) => item.id === collectionId)

        if (!target) {
          return { ok: false, error: 'Collection not found.' }
        }

        if (target.agentIds.includes(normalizedAgentId)) {
          return {
            ok: false,
            error: 'This agent is already in that collection.',
          }
        }

        if (target.agentIds.length >= MAX_AGENTS_PER_COLLECTION) {
          return {
            ok: false,
            error: `Collections can contain up to ${MAX_AGENTS_PER_COLLECTION} agents.`,
          }
        }

        const movedFrom = current
          .filter(
            (collection) =>
              collection.id !== collectionId &&
              collection.id !== DEFAULT_COLLECTION_ID &&
              collection.agentIds.includes(normalizedAgentId)
          )
          .map((collection) => ({ id: collection.id, name: collection.name }))
          .sort((left, right) => left.name.localeCompare(right.name))

        const now = new Date().toISOString()

        return {
          ok: true,
          movedFrom,
          collections: current.map((collection) => {
            if (collection.id === collectionId) {
              return {
                ...collection,
                agentIds: [...new Set([...collection.agentIds, normalizedAgentId])],
                updatedAt: now,
              }
            }

            if (collection.agentIds.includes(normalizedAgentId)) {
              return {
                ...collection,
                agentIds: collection.agentIds.filter((id) => id !== normalizedAgentId),
                updatedAt: now,
              }
            }

            return collection
          }),
        }
      })
    },
    [runMutation]
  )

  const addCollectionFromData = useCallback(
    ({ name, agentIds }, label) => {
      const baseName = typeof name === 'string' ? name.trim() : ''
      if (!baseName) return { ok: false, error: 'Collection name is required.' }

      return runMutation((current) => {
        const customCollections = current.filter(
          (collection) => collection.id !== DEFAULT_COLLECTION_ID
        )

        if (customCollections.length >= MAX_COLLECTIONS) {
          return {
            ok: false,
            error: `You can create up to ${MAX_COLLECTIONS} collections.`,
          }
        }

        const names = customCollections.map((collection) => collection.name)
        const finalName = names.some((n) => n.toLowerCase() === baseName.toLowerCase())
          ? uniqueCollectionName(baseName, names, label)
          : baseName

        const now = new Date().toISOString()
        const collection = normalizeCollection({
          id: createId(),
          name: finalName,
          agentIds: Array.isArray(agentIds) ? agentIds : [],
          createdAt: now,
          updatedAt: now,
          isDefault: false,
        })

        return {
          ok: true,
          collection,
          collections: [
            current.find((item) => item.id === DEFAULT_COLLECTION_ID) || createDefaultCollection(),
            collection,
            ...customCollections,
          ],
        }
      })
    },
    [runMutation]
  )

  // Takes the already validated result of parseCollectionImport. Nothing is
  // written unless a new collection can be created.
  const importCollection = useCallback(
    (data) => addCollectionFromData(data, 'imported'),
    [addCollectionFromData]
  )

  const duplicateCollection = useCallback(
    (collectionId) => {
      if (collectionId === DEFAULT_COLLECTION_ID) {
        return { ok: false, error: 'The default collection cannot be duplicated.' }
      }

      const source = loadCollections().find((item) => item.id === collectionId)
      if (!source) return { ok: false, error: 'Collection not found.' }

      return addCollectionFromData(source, 'copy')
    },
    [addCollectionFromData]
  )

  const getCollectionById = useCallback(
    (collectionId) => collections.find((collection) => collection.id === collectionId),
    [collections]
  )

  const getAgentCollectionId = useCallback(
    (agentId) => {
      const normalizedAgentId = typeof agentId === 'string' ? agentId.trim() : ''

      if (!normalizedAgentId) return DEFAULT_COLLECTION_ID

      const collection = collections.find(
        (item) => item.id !== DEFAULT_COLLECTION_ID && item.agentIds.includes(normalizedAgentId)
      )

      return collection ? collection.id : DEFAULT_COLLECTION_ID
    },
    [collections]
  )

  const isAgentInCollection = useCallback(
    (collectionId, agentId) => Boolean(getCollectionById(collectionId)?.agentIds.includes(agentId)),
    [getCollectionById]
  )

  return {
    collections,
    createCollection,
    deleteCollection,
    renameCollection,
    addAgentToCollection,
    removeAgentFromCollection,
    moveAgentToCollection,
    importCollection,
    duplicateCollection,
    getCollectionById,
    getAgentCollectionId,
    isAgentInCollection,
  }
}
