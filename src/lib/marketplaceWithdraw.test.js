import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  publishAgent,
  importAgent,
  rateAgent,
  loadListings,
  loadDrafts,
  loadUserVotes,
  getImportedListingIds,
  withdrawListing,
} from './marketplace'

const LISTINGS_KEY = 'oa_marketplace_listings'
const DRAFTS_KEY = 'oa_marketplace_drafts'
const VOTES_KEY = 'oa_marketplace_votes'

const publish = (name = 'Pack') =>
  publishAgent({
    name,
    description: 'does things',
    category: 'Research',
    config: { baseAgentId: 'summarizer', provider: 'openai', systemPrompt: 'prompt' },
  })

describe('withdrawListing', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('removes only the chosen listing', () => {
    const keep = publish('Keep')
    const drop = publish('Drop')

    const result = withdrawListing(drop.id)

    expect(result.listing.id).toBe(drop.id)
    expect(result.draftCount).toBe(0)
    expect(loadListings().map((l) => l.id)).toEqual([keep.id])
  })

  it('returns null for a listing that is already gone and changes nothing', () => {
    const keep = publish('Keep')
    expect(withdrawListing('mkt_missing')).toBeNull()
    expect(loadListings().map((l) => l.id)).toEqual([keep.id])
  })

  it('removes the personal vote for the listing but leaves other votes', () => {
    const a = publish('A')
    const b = publish('B')
    rateAgent(a.id, 4)
    rateAgent(b.id, 5)

    withdrawListing(a.id)

    expect(loadUserVotes()).toEqual({ [b.id]: 5 })
    expect(JSON.parse(localStorage.getItem(VOTES_KEY))).toEqual({ [b.id]: 5 })
  })

  it('keeps imported drafts working and stamps them as from a withdrawn listing', () => {
    const listing = publish()
    const draft = importAgent(listing.id)
    const otherListing = publish('Other')
    const otherDraft = importAgent(otherListing.id)

    const result = withdrawListing(listing.id)

    expect(result.draftCount).toBe(1)
    const drafts = loadDrafts()
    const kept = drafts.find((d) => d.id === draft.id)
    expect(kept.config).toEqual(draft.config)
    expect(kept.readyToRun).toBe(draft.readyToRun)
    expect(Date.parse(kept.sourceListingWithdrawnAt)).not.toBeNaN()
    expect(drafts.find((d) => d.id === otherDraft.id).sourceListingWithdrawnAt).toBeUndefined()
    expect(getImportedListingIds().has(otherListing.id)).toBe(true)
  })

  it('does not rewrite the drafts store when nothing was imported', () => {
    const listing = publish()
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    withdrawListing(listing.id)

    expect(setItem.mock.calls.map(([key]) => key)).not.toContain(DRAFTS_KEY)
  })

  it('reports a storage failure and leaves listing and drafts untouched', () => {
    const listing = publish()
    importAgent(listing.id)
    const draftsBefore = localStorage.getItem(DRAFTS_KEY)
    const realSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === LISTINGS_KEY) throw new Error('quota')
      return realSetItem.call(this, key, value)
    })

    expect(withdrawListing(listing.id)).toEqual({ persisted: false })

    expect(loadListings().map((l) => l.id)).toEqual([listing.id])
    expect(JSON.parse(localStorage.getItem(DRAFTS_KEY))).toEqual(JSON.parse(draftsBefore))
  })

  it('stops before touching the listing when the drafts write fails', () => {
    const listing = publish()
    importAgent(listing.id)
    const realSetItem = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
      if (key === DRAFTS_KEY) throw new Error('quota')
      return realSetItem.call(this, key, value)
    })

    expect(withdrawListing(listing.id)).toEqual({ persisted: false })
    expect(loadListings().map((l) => l.id)).toEqual([listing.id])
  })
})
