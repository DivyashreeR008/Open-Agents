import { useState, useEffect } from 'react'
import {
  getRecordPrefix,
  hasIndexedDB,
  hydrateStore,
  loadRecordsSync,
  persistBatch,
} from './recordStore'

const STORAGE_KEY = 'oa_ratings'
const RECORD_PREFIX = getRecordPrefix('ratings')
const listeners = new Set()

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function sanitizeCount(value) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

function sanitizeRatings(value) {
  if (!isPlainObject(value)) return {}
  return Object.fromEntries(
    Object.entries(value)
      .filter(([agentId, counts]) => agentId && isPlainObject(counts))
      .map(([agentId, counts]) => [
        agentId,
        { up: sanitizeCount(counts.up), down: sanitizeCount(counts.down) },
      ])
  )
}

function sanitizeVotes(value) {
  if (!isPlainObject(value)) return {}
  return Object.fromEntries(
    Object.entries(value).filter(([agentId, vote]) => agentId && (vote === 'up' || vote === 'down'))
  )
}

function sanitizeRunVotes(value) {
  if (!isPlainObject(value)) return {}
  return Object.fromEntries(
    Object.entries(value).filter(
      ([runId, record]) =>
        runId &&
        isPlainObject(record) &&
        typeof record.agentId === 'string' &&
        record.agentId &&
        (record.value === 'up' || record.value === 'down')
    )
  )
}

const getStoredRatings = () => {
  if (typeof window === 'undefined') return {}
  try {
    const records = loadRecordsSync('ratings', {
      onLegacyParseError: (error) => {
        console.error('Error parsing ratings from localStorage:', error)
      },
    })
    const raw = Object.fromEntries(records.map((entry) => [entry.id, entry.value]))
    return sanitizeRatings(raw)
  } catch (error) {
    console.error('Error parsing ratings from localStorage:', error)
    return {}
  }
}

const getStoredVotes = () => {
  if (typeof window === 'undefined') return {}
  try {
    const records = loadRecordsSync('rating_votes')
    const raw = Object.fromEntries(records.map((entry) => [entry.id, entry.value]))
    return sanitizeVotes(raw)
  } catch {
    return {}
  }
}

const getStoredRunVotes = () => {
  if (typeof window === 'undefined') return {}
  try {
    const records = loadRecordsSync('run_rating_votes')
    const raw = Object.fromEntries(records.map((entry) => [entry.id, entry.value]))
    return sanitizeRunVotes(raw)
  } catch {
    return {}
  }
}

export function useAgentRatings() {
  const [ratings, setRatings] = useState(() => getStoredRatings())

  useEffect(() => {
    let active = true
    if (hasIndexedDB()) {
      Promise.all([
        hydrateStore('ratings'),
        hydrateStore('rating_votes'),
        hydrateStore('run_rating_votes'),
      ]).then(([ratingRecords]) => {
        if (!active) return
        setRatings(sanitizeRatings(Object.fromEntries(ratingRecords.map((e) => [e.id, e.value]))))
      })
    }

    const handleChange = (e) => {
      if (
        !e ||
        e.type !== 'storage' ||
        e.key === STORAGE_KEY ||
        e.key === null ||
        (e.key && e.key.startsWith(RECORD_PREFIX))
      ) {
        setRatings(getStoredRatings())
      }
    }

    listeners.add(handleChange)
    window.addEventListener('storage', handleChange)

    return () => {
      active = false
      listeners.delete(handleChange)
      window.removeEventListener('storage', handleChange)
    }
  }, [])

  const applyVote = (agentId, value, previous, runId) => {
    const currentRatings = getStoredRatings()
    const agentData = { ...(currentRatings[agentId] || { up: 0, down: 0 }) }

    // Repeating the same choice confirms it. It must not remove a vote or add
    // a second point for a run the user already rated.
    if (previous === value) {
      return { ok: true, value, unchanged: true }
    }

    if (previous) {
      agentData[previous] = Math.max(0, agentData[previous] - 1)
    }
    agentData[value] += 1

    const ratingRes = persistBatch('ratings', { puts: [[agentId, agentData]] })
    if (!ratingRes.ok) {
      console.error('Error saving ratings to localStorage:', ratingRes.error)
      return { ok: false, value, error: 'Ratings could not be saved.' }
    }

    const voteRes = persistBatch('rating_votes', { puts: [[agentId, value]] })
    if (!voteRes.ok) {
      console.error('Error saving rating votes to localStorage:', voteRes.error)
      listeners.forEach((listener) => listener())
      return { ok: false, value, error: 'Rating votes could not be saved.' }
    }

    if (runId) {
      const runVoteRes = persistBatch('run_rating_votes', {
        puts: [[runId, { agentId, value }]],
      })
      if (!runVoteRes.ok) {
        console.error('Error saving run rating votes to localStorage:', runVoteRes.error)
        listeners.forEach((listener) => listener())
        return { ok: false, value, error: 'Rating votes could not be saved.' }
      }
    }

    listeners.forEach((listener) => listener())
    return { ok: true, value, unchanged: false }
  }

  const rateAgent = (agentId, value, runId = null) => {
    if (!agentId) return { ok: false, error: 'An agent is required.' }
    if (value !== 'up' && value !== 'down') {
      return { ok: false, error: 'Choose a valid rating.' }
    }

    if (runId) {
      const previousRunVote = getStoredRunVotes()[runId]?.value || null
      return applyVote(agentId, value, previousRunVote, runId)
    }

    return applyVote(agentId, value, getStoredVotes()[agentId] || null, null)
  }

  const getUserVote = (agentId) => getStoredVotes()[agentId] || null

  const getRunVote = (runId) => {
    if (!runId) return null
    return getStoredRunVotes()[runId]?.value || null
  }

  const getAgentRatingInfo = (agentId) => {
    const agentData = ratings[agentId] || { up: 0, down: 0 }
    const total = agentData.up + agentData.down
    const percentage = total > 0 ? Math.round((agentData.up / total) * 100) : 0

    return {
      up: agentData.up,
      down: agentData.down,
      total,
      percentage,
    }
  }

  return { rateAgent, getAgentRatingInfo, getUserVote, getRunVote, ratings }
}
