import { afterEach, beforeEach, describe, it, expect } from 'vitest'
import { CATEGORIES } from '../agents/categories'
import {
  createAgentSnapshot,
  getAverageRating,
  filterListings,
  sanitizeAgentConfig,
  MARKETPLACE_CATEGORIES,
  getMarketplaceCategories,
  normalizeListing,
  publishAgent,
} from './marketplace'

describe('getAverageRating', () => {
  it('returns 0 when ratingCount is 0', () => {
    expect(getAverageRating({ ratingCount: 0, ratingTotal: 0 })).toBe(0)
  })

  it('returns 0 for undefined listing', () => {
    expect(getAverageRating(undefined)).toBe(0)
  })

  it('returns 0 for null listing', () => {
    expect(getAverageRating(null)).toBe(0)
  })

  it('calculates average rating correctly', () => {
    expect(getAverageRating({ ratingCount: 2, ratingTotal: 9 })).toBe(4.5)
  })

  it('rounds to 1 decimal place', () => {
    expect(getAverageRating({ ratingCount: 3, ratingTotal: 10 })).toBe(3.3)
  })

  it('returns 5.0 for all 5-star ratings', () => {
    expect(getAverageRating({ ratingCount: 4, ratingTotal: 20 })).toBe(5)
  })
})

describe('filterListings', () => {
  const listings = [
    { name: 'Blog Writer', category: 'Content Generation', tags: ['writing', 'content'] },
    { name: 'Data Extractor', category: 'Data Processing', tags: ['scraping', 'data'] },
    { name: 'Research Bot', category: 'Research', tags: ['search', 'analysis'] },
    { name: 'SEO Analyzer', category: 'Content Generation', tags: ['seo', 'content'] },
  ]

  it('returns all listings when no filters applied', () => {
    expect(filterListings(listings)).toHaveLength(4)
  })

  it('filters by category', () => {
    const result = filterListings(listings, { category: 'Content Generation' })
    expect(result).toHaveLength(2)
    expect(result.every((l) => l.category === 'Content Generation')).toBe(true)
  })

  it('filters by search term in name', () => {
    const result = filterListings(listings, { search: 'writer' })
    expect(result).toHaveLength(1)
    expect(result[0].name).toBe('Blog Writer')
  })

  it('filters by search term in tags', () => {
    const result = filterListings(listings, { search: 'seo' })
    expect(result).toHaveLength(1)
    expect(result[0].name).toBe('SEO Analyzer')
  })

  it('search is case-insensitive', () => {
    const result = filterListings(listings, { search: 'DATA' })
    expect(result.length).toBeGreaterThan(0)
  })

  it('combined category + search filter', () => {
    const result = filterListings(listings, { category: 'Content Generation', search: 'seo' })
    expect(result).toHaveLength(1)
    expect(result[0].name).toBe('SEO Analyzer')
  })

  it('returns empty array when nothing matches', () => {
    expect(filterListings(listings, { search: 'nonexistent_xyz' })).toHaveLength(0)
  })

  it('filters by extended preset and pre-existing custom categories', () => {
    const extendedListings = [
      { name: 'Code Helper', category: 'Engineering', tags: ['code'] },
      { name: 'Audio Transcriber', category: 'Audio Processing', tags: ['whisper'] },
      { name: 'Audio Cleaner', category: 'Audio Processing', tags: ['denoise'] },
    ]

    expect(
      filterListings(extendedListings, { category: 'Engineering' }).map((l) => l.name)
    ).toEqual(['Code Helper'])
    expect(
      filterListings(extendedListings, { category: 'Audio Processing' }).map((l) => l.name)
    ).toEqual(['Audio Transcriber', 'Audio Cleaner'])
    expect(
      filterListings(extendedListings, { category: 'Audio Processing', search: 'denoise' }).map(
        (l) => l.name
      )
    ).toEqual(['Audio Cleaner'])
  })
})

describe('sanitizeAgentConfig', () => {
  it('replaces api_key with placeholder', () => {
    const { config } = sanitizeAgentConfig({ api_key: 'sk-secret123' })
    expect(config.api_key).toContain('HERE')
    expect(config.api_key).not.toBe('sk-secret123')
  })

  it('leaves non-credential fields unchanged', () => {
    const { config } = sanitizeAgentConfig({ name: 'My Agent', temperature: 0.7 })
    expect(config.name).toBe('My Agent')
    expect(config.temperature).toBe(0.7)
  })

  it('reports sanitized field paths', () => {
    const { sanitizedFields } = sanitizeAgentConfig({ apiKey: 'sk-test' })
    expect(sanitizedFields).toContain('apiKey')
  })

  it('handles nested credential fields', () => {
    const { config } = sanitizeAgentConfig({ auth: { token: 'my-token' } })
    expect(config.auth.token).toContain('HERE')
  })

  it('returns empty sanitizedFields when no credentials', () => {
    const { sanitizedFields } = sanitizeAgentConfig({ name: 'Agent', model: 'gpt-4o' })
    expect(sanitizedFields).toHaveLength(0)
  })
})

describe('createAgentSnapshot', () => {
  it('returns a detached serializable copy of the agent', () => {
    const agent = {
      id: 'agent-1',
      model: 'gpt-4o',
      inputs: [{ id: 'topic', type: 'text' }],
      run: () => 'not serializable',
    }

    const snapshot = createAgentSnapshot(agent)
    agent.inputs[0].id = 'changed'

    expect(snapshot).toEqual({
      id: 'agent-1',
      model: 'gpt-4o',
      inputs: [{ id: 'topic', type: 'text' }],
    })
  })

  it('returns null for invalid or circular input', () => {
    const circular = {}
    circular.self = circular

    expect(createAgentSnapshot(null)).toBeNull()
    expect(createAgentSnapshot([])).toBeNull()
    expect(createAgentSnapshot(circular)).toBeNull()
  })
})

describe('MARKETPLACE_CATEGORIES', () => {
  it('is an array of strings', () => {
    expect(Array.isArray(MARKETPLACE_CATEGORIES)).toBe(true)
    expect(MARKETPLACE_CATEGORIES.every((c) => typeof c === 'string')).toBe(true)
  })

  it('contains at least one category', () => {
    expect(MARKETPLACE_CATEGORIES.length).toBeGreaterThan(0)
  })

  it('preserves the three legacy categories with Data Processing as the default', () => {
    expect(MARKETPLACE_CATEGORIES[0]).toBe('Data Processing')
    expect(MARKETPLACE_CATEGORIES).toContain('Data Processing')
    expect(MARKETPLACE_CATEGORIES).toContain('Content Generation')
    expect(MARKETPLACE_CATEGORIES).toContain('Research')
  })

  it('includes all agent categories without duplicates', () => {
    expect(new Set(MARKETPLACE_CATEGORIES).size).toBe(MARKETPLACE_CATEGORIES.length)
    CATEGORIES.forEach((category) => {
      expect(MARKETPLACE_CATEGORIES).toContain(category)
    })
  })
})

describe('publishAgent category handling', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('accepts legacy, overlapping, and expanded preset categories', () => {
    expect(
      publishAgent({ name: 'Legacy', category: 'Content Generation', config: {} }).category
    ).toBe('Content Generation')
    expect(publishAgent({ name: 'Shared', category: 'Research', config: {} }).category).toBe(
      'Research'
    )
    expect(publishAgent({ name: 'Extended', category: 'Engineering', config: {} }).category).toBe(
      'Engineering'
    )
    expect(publishAgent({ name: 'Domain', category: 'Real Estate', config: {} }).category).toBe(
      'Real Estate'
    )
  })

  it('trims whitespace around valid preset categories', () => {
    expect(
      publishAgent({ name: 'Trimmed', category: '  Engineering  ', config: {} }).category
    ).toBe('Engineering')
  })

  it('falls back to the default category for blank, invalid, or unknown values', () => {
    const invalidValues = ['', '   ', null, undefined, 42, {}, 'Custom Bucket']
    invalidValues.forEach((category, index) => {
      const listing = publishAgent({ name: `Invalid ${index}`, category, config: {} })
      expect(listing.category).toBe(MARKETPLACE_CATEGORIES[0])
    })
  })
})

describe('normalizeListing category handling', () => {
  it('preserves legacy, expanded preset, and pre-existing custom categories', () => {
    expect(normalizeListing({ id: 'mkt_1', category: 'Data Processing' }).category).toBe(
      'Data Processing'
    )
    expect(normalizeListing({ id: 'mkt_2', category: 'Engineering' }).category).toBe('Engineering')
    expect(normalizeListing({ id: 'mkt_3', category: 'Audio Processing' }).category).toBe(
      'Audio Processing'
    )
    expect(normalizeListing({ id: 'mkt_4', category: '  Audio Processing  ' }).category).toBe(
      'Audio Processing'
    )
  })

  it('falls back to the default category for blank, whitespace-only, or non-string values', () => {
    const invalidValues = ['', '   ', null, undefined, 42, []]
    invalidValues.forEach((category, index) => {
      expect(normalizeListing({ id: `mkt_bad_${index}`, category }).category).toBe(
        MARKETPLACE_CATEGORIES[0]
      )
    })
  })
})

describe('getMarketplaceCategories', () => {
  it('returns the preset categories when listings are missing or malformed', () => {
    expect(getMarketplaceCategories()).toEqual(MARKETPLACE_CATEGORIES)
    expect(getMarketplaceCategories(null)).toEqual(MARKETPLACE_CATEGORIES)
    expect(getMarketplaceCategories('not-an-array')).toEqual(MARKETPLACE_CATEGORIES)
    expect(getMarketplaceCategories()).not.toBe(MARKETPLACE_CATEGORIES)
  })

  it('appends unique trimmed non-empty categories from existing listings after presets', () => {
    const categories = getMarketplaceCategories([
      null,
      { id: '1', category: 'Research' },
      { id: '2', category: 'Audio Processing' },
      { id: '3', category: '  Audio Processing  ' },
      { id: '4', category: '   ' },
      { id: '5', category: '' },
      { id: '6', category: 123 },
      { id: '7', category: 'Robotics' },
    ])

    expect(categories.slice(0, MARKETPLACE_CATEGORIES.length)).toEqual(MARKETPLACE_CATEGORIES)
    expect(categories.slice(MARKETPLACE_CATEGORIES.length)).toEqual([
      'Audio Processing',
      'Robotics',
    ])
    expect(new Set(categories).size).toBe(categories.length)
  })
})
