/**
 * Marketplace listing report storage layer.
 *
 * Reports are persisted in localStorage keyed by listing id so each browser
 * can raise at most one report per listing and repeat submissions do not
 * multiply the listing's report count.
 */

import { loadListings } from './marketplace'

const LISTINGS_KEY = 'oa_marketplace_listings'
const REPORTS_KEY = 'oa_marketplace_reports'
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export const MAX_REPORT_DETAILS_LENGTH = 500

export const MARKETPLACE_REPORT_REASONS = [
  {
    id: 'misleading',
    label: 'Misleading description or config mismatch',
    description: 'The listing summary or README does not match what the agent actually does.',
  },
  {
    id: 'broken',
    label: 'Broken or fails on import',
    description: 'Importing or opening this entry fails, errors out, or cannot run.',
  },
  {
    id: 'impersonation',
    label: 'Borrowed or misleading author name',
    description: 'Uses someone else’s name, handle, or brand without attribution.',
  },
  {
    id: 'unsafe',
    label: 'Unsafe instructions or exposed credentials',
    description: 'Contains harmful prompts, deceptive behavior, or leftover secrets.',
  },
  {
    id: 'spam',
    label: 'Spam or duplicate listing',
    description: 'Low-effort filler, promotional spam, or an unnecessary duplicate.',
  },
  {
    id: 'other',
    label: 'Other concern',
    description: 'Another problem that needs maintainer review.',
  },
]

const REASON_MAP = new Map(MARKETPLACE_REPORT_REASONS.map((item) => [item.id, item]))

export function isReportReason(reason) {
  return typeof reason === 'string' && REASON_MAP.has(reason)
}

export function getReportReasonLabel(reason) {
  return REASON_MAP.get(reason)?.label ?? 'Reported concern'
}

function normalizeListingId(listingId) {
  if (typeof listingId !== 'string') return ''
  const trimmed = listingId.trim()
  if (!trimmed || BLOCKED_KEYS.has(trimmed)) return ''
  return trimmed
}

function normalizeReportRecord(listingId, record) {
  const id = normalizeListingId(listingId)
  if (!id) return null
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null
  if (!isReportReason(record.reason)) return null

  return {
    listingId: id,
    reason: record.reason,
    details:
      typeof record.details === 'string'
        ? record.details.trim().slice(0, MAX_REPORT_DETAILS_LENGTH)
        : '',
    reportedAt: typeof record.reportedAt === 'string' ? record.reportedAt : '',
  }
}

function loadJson(key, fallback) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? 'null')
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

/**
 * Load all valid listing reports recorded by this browser, keyed by listing id.
 * @returns {Record<string, { listingId: string, reason: string, details: string, reportedAt: string }>}
 */
export function loadReports() {
  const raw = loadJson(REPORTS_KEY, {})
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}

  const reports = {}
  for (const [key, value] of Object.entries(raw)) {
    const normalized = normalizeReportRecord(key, value)
    if (normalized) {
      reports[normalized.listingId] = normalized
    }
  }
  return reports
}

/**
 * Return this browser's existing report for a listing, or null.
 * @param {string} listingId
 */
export function getListingReport(listingId) {
  const id = normalizeListingId(listingId)
  if (!id) return null
  const reports = loadReports()
  return Object.hasOwn(reports, id) ? reports[id] : null
}

/**
 * Submit a concern report for a marketplace listing.
 * Repeat reports from the same browser for the same listing are idempotent and
 * do not increment the listing's report count again.
 *
 * @param {string} listingId
 * @param {{ reason?: string, details?: string }} payload
 * @param {{ requireListing?: boolean }} options
 */
export function submitListingReport(listingId, payload = {}, options = {}) {
  const id = normalizeListingId(listingId)
  if (!id) {
    return { ok: false, persisted: false, error: 'A valid listing is required.' }
  }

  const safePayload =
    payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {}
  const reason = typeof safePayload.reason === 'string' ? safePayload.reason.trim() : ''
  if (!isReportReason(reason)) {
    return { ok: false, persisted: false, error: 'Choose a reason for your report.' }
  }

  const details =
    typeof safePayload.details === 'string'
      ? safePayload.details.trim().slice(0, MAX_REPORT_DETAILS_LENGTH)
      : ''

  if (reason === 'other' && !details) {
    return {
      ok: false,
      persisted: false,
      error: 'Please add a short note describing your concern.',
    }
  }

  const reports = loadReports()
  if (Object.hasOwn(reports, id)) {
    return {
      ok: true,
      alreadyReported: true,
      persisted: true,
      report: reports[id],
    }
  }

  const requireListing = options?.requireListing !== false
  const listings = loadListings()
  const listingIndex = listings.findIndex((item) => item.id === id)
  if (listingIndex === -1 && requireListing) {
    return {
      ok: false,
      persisted: false,
      error: 'This listing is no longer available.',
    }
  }

  const report = {
    listingId: id,
    reason,
    details,
    reportedAt: new Date().toISOString(),
  }
  const nextReports = { ...reports, [id]: report }

  if (!saveJson(REPORTS_KEY, nextReports)) {
    return {
      ok: false,
      persisted: false,
      error:
        'Report could not be saved because browser storage is unavailable or full. Free space or leave private mode, then try again.',
    }
  }

  if (listingIndex !== -1) {
    const existingCount = listings[listingIndex].reportCount
    const nextCount =
      (Number.isFinite(existingCount) && existingCount > 0 ? Math.floor(existingCount) : 0) + 1
    const nextListings = listings.map((item, idx) =>
      idx === listingIndex ? { ...item, reportCount: nextCount } : item
    )

    if (!saveJson(LISTINGS_KEY, nextListings)) {
      saveJson(REPORTS_KEY, reports)
      return {
        ok: false,
        persisted: false,
        error:
          'Report could not be saved because browser storage is unavailable or full. Free space or leave private mode, then try again.',
      }
    }

    return {
      ok: true,
      alreadyReported: false,
      persisted: true,
      report,
      reportCount: nextCount,
    }
  }

  return {
    ok: true,
    alreadyReported: false,
    persisted: true,
    report,
    reportCount: null,
  }
}
