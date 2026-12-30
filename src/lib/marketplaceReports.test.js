import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { matchesStorageKey } from '../test/storageTestHelpers'
import { publishAgent, loadListings } from './marketplace'
import {
  MARKETPLACE_REPORT_REASONS,
  MAX_REPORT_DETAILS_LENGTH,
  getListingReport,
  getReportReasonLabel,
  isReportReason,
  loadReports,
  submitListingReport,
} from './marketplaceReports'

const LISTINGS_KEY = 'oa_marketplace_listings'
const REPORTS_KEY = 'oa_marketplace_reports'

function seedPublished(name = 'Broken Helper') {
  return publishAgent({
    name,
    description: 'Claims to summarize CSVs.',
    tags: ['csv'],
    category: 'Data Processing',
    author: 'Sam',
    config: { provider: 'openai', systemPrompt: 'Summarize.' },
  })
}

describe('marketplaceReports', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('validates reason identifiers and provides human-readable labels', () => {
    expect(MARKETPLACE_REPORT_REASONS.length).toBeGreaterThanOrEqual(5)
    expect(isReportReason('misleading')).toBe(true)
    expect(isReportReason('broken')).toBe(true)
    expect(isReportReason('impersonation')).toBe(true)
    expect(isReportReason('unknown')).toBe(false)
    expect(getReportReasonLabel('broken')).toBe('Broken or fails on import')
    expect(getReportReasonLabel('missing')).toBe('Reported concern')
  })

  it('records a report and increments the listing report count once', () => {
    const listing = seedPublished()
    const result = submitListingReport(listing.id, {
      reason: 'misleading',
      details: '  Description says CSV, prompt asks for poems.  ',
    })

    expect(result).toMatchObject({
      ok: true,
      alreadyReported: false,
      persisted: true,
      reportCount: 1,
      report: {
        listingId: listing.id,
        reason: 'misleading',
        details: 'Description says CSV, prompt asks for poems.',
      },
    })

    expect(getListingReport(listing.id)).toMatchObject({
      listingId: listing.id,
      reason: 'misleading',
      details: 'Description says CSV, prompt asks for poems.',
    })
    expect(loadListings()[0].reportCount).toBe(1)
  })

  it('does not multiply reports when the same source reports the same listing again', () => {
    const listing = seedPublished()
    const first = submitListingReport(listing.id, { reason: 'broken' })
    const second = submitListingReport(listing.id, {
      reason: 'impersonation',
      details: 'Second attempt should be ignored.',
    })

    expect(first.ok).toBe(true)
    expect(first.alreadyReported).toBe(false)
    expect(second).toMatchObject({
      ok: true,
      alreadyReported: true,
      persisted: true,
      report: {
        listingId: listing.id,
        reason: 'broken',
      },
    })
    expect(loadListings()[0].reportCount).toBe(1)
    expect(Object.keys(loadReports())).toEqual([listing.id])
  })

  it('validates listing id, reason, and required details for Other concern', () => {
    const listing = seedPublished()

    expect(submitListingReport('', { reason: 'broken' })).toMatchObject({ ok: false })
    expect(submitListingReport('__proto__', { reason: 'broken' })).toMatchObject({ ok: false })
    expect(submitListingReport(listing.id, { reason: 'nope' })).toMatchObject({ ok: false })
    expect(submitListingReport(listing.id, { reason: 'other', details: '   ' })).toMatchObject({
      ok: false,
    })

    const longDetails = 'x'.repeat(MAX_REPORT_DETAILS_LENGTH + 40)
    const otherResult = submitListingReport(listing.id, {
      reason: 'other',
      details: longDetails,
    })
    expect(otherResult.ok).toBe(true)
    expect(otherResult.report.details).toHaveLength(MAX_REPORT_DETAILS_LENGTH)
  })

  it('rejects missing listings by default but allows draft-origin reports when configured', () => {
    expect(submitListingReport('mkt_missing', { reason: 'broken' })).toMatchObject({
      ok: false,
      persisted: false,
    })

    const draftOrigin = submitListingReport(
      'mkt_deleted',
      { reason: 'broken', details: 'Fails to run after import.' },
      { requireListing: false }
    )
    expect(draftOrigin).toMatchObject({
      ok: true,
      alreadyReported: false,
      reportCount: null,
      report: {
        listingId: 'mkt_deleted',
        reason: 'broken',
      },
    })
  })

  it('fails cleanly when reports storage refuses writes', () => {
    const listing = seedPublished()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })

    const result = submitListingReport(listing.id, { reason: 'spam' })
    expect(result).toMatchObject({ ok: false, persisted: false })
    expect(localStorage.getItem(REPORTS_KEY)).toBeNull()
  })

  it('rolls back the personal report if updating the listing aggregate fails', () => {
    const listing = seedPublished()
    const origSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (matchesStorageKey(key, LISTINGS_KEY)) {
        throw new Error('QuotaExceededError')
      }
      return origSetItem.call(this, key, value)
    })

    const result = submitListingReport(listing.id, { reason: 'impersonation' })
    expect(result).toMatchObject({ ok: false, persisted: false })
    expect(loadReports()).toEqual({})
    expect(loadListings()[0].reportCount).toBe(0)
  })

  it('ignores malformed stored report entries', () => {
    localStorage.setItem(
      REPORTS_KEY,
      JSON.stringify({
        mkt_good: {
          listingId: 'mkt_good',
          reason: 'broken',
          details: 'Fails',
          reportedAt: '2026-01-01',
        },
        mkt_bad_reason: { listingId: 'mkt_bad_reason', reason: 'invalid' },
        mkt_array: [],
        constructor: { listingId: 'constructor', reason: 'spam' },
      })
    )

    expect(loadReports()).toEqual({
      mkt_good: {
        listingId: 'mkt_good',
        reason: 'broken',
        details: 'Fails',
        reportedAt: '2026-01-01',
      },
    })
    expect(getListingReport('mkt_bad_reason')).toBeNull()
  })
})
