import { describe, expect, it } from 'vitest'
import {
  costSourceLabel,
  readCostProvenance,
  resolveCostComponent,
  summarizeSpend,
} from './spendProvenance'

describe('resolveCostComponent', () => {
  it('returns a valid explicit cost as reported with that amount', () => {
    expect(resolveCostComponent('gpt-4o', 1_000_000, 3.75, 'input')).toEqual({
      cost: 3.75,
      source: 'reported',
    })
    expect(resolveCostComponent('gpt-4o', 1_000_000, 0, 'output')).toEqual({
      cost: 0,
      source: 'reported',
    })
  })

  it('keeps a reported receipt even when the model or token count is unusable', () => {
    expect(resolveCostComponent('unpriced-model', 100, 2.5, 'input')).toEqual({
      cost: 2.5,
      source: 'reported',
    })
    expect(resolveCostComponent('gpt-4o', -1, 2.5, 'input')).toEqual({
      cost: 2.5,
      source: 'reported',
    })
  })

  it('estimates a missing explicit cost from a known model and a valid token count', () => {
    expect(resolveCostComponent('gpt-4o', 1_000_000, null, 'input')).toEqual({
      cost: 2.5,
      source: 'estimated',
    })
    expect(resolveCostComponent('gpt-4o', 1_000_000, undefined, 'output')).toEqual({
      cost: 10,
      source: 'estimated',
    })
    expect(resolveCostComponent('gpt-4o-mini', 500_000, null, 'input')).toEqual({
      cost: 0.075,
      source: 'estimated',
    })
  })

  it('treats an invalid explicit cost as missing and falls back to the estimate', () => {
    for (const explicitCost of [-1, NaN, Infinity, '3.5']) {
      expect(resolveCostComponent('gpt-4o', 1_000_000, explicitCost, 'input')).toEqual({
        cost: 2.5,
        source: 'estimated',
      })
    }
  })

  it('returns zero and unknown for an unknown model', () => {
    expect(resolveCostComponent('not-a-priced-model', 1_000_000, null, 'input')).toEqual({
      cost: 0,
      source: 'unknown',
    })
    expect(resolveCostComponent(undefined, 1_000_000, undefined, 'output')).toEqual({
      cost: 0,
      source: 'unknown',
    })
  })

  it('returns zero and unknown for a negative or non-finite token count', () => {
    for (const tokens of [-1, NaN, Infinity, '1000', null, undefined]) {
      expect(resolveCostComponent('gpt-4o', tokens, null, 'input')).toEqual({
        cost: 0,
        source: 'unknown',
      })
      expect(resolveCostComponent('gpt-4o', tokens, null, 'output')).toEqual({
        cost: 0,
        source: 'unknown',
      })
    }
  })

  it('treats an explicit zero token count as a valid estimate', () => {
    expect(resolveCostComponent('gpt-4o', 0, null, 'input')).toEqual({
      cost: 0,
      source: 'estimated',
    })
  })
})

describe('readCostProvenance', () => {
  it('returns unknown for both sides when the run is legacy or missing version 1', () => {
    const legacyRuns = [
      { inputCost: 0.1, outputCost: 0.2, totalCost: 0.3, inputTokens: 10, outputTokens: 5 },
      { costProvenance: { version: 2, input: 'reported', output: 'reported' } },
      { costProvenance: { input: 'estimated', output: 'estimated' } },
      {},
    ]
    for (const run of legacyRuns) {
      expect(readCostProvenance(run)).toEqual({ version: 1, input: 'unknown', output: 'unknown' })
    }
  })

  it('returns a valid stored provenance as stored', () => {
    expect(
      readCostProvenance({
        inputCost: 1,
        outputCost: 2,
        costProvenance: { version: 1, input: 'reported', output: 'estimated' },
      })
    ).toEqual({ version: 1, input: 'reported', output: 'estimated' })

    for (const source of ['reported', 'estimated', 'unknown']) {
      expect(
        readCostProvenance({
          inputCost: 1,
          outputCost: 2,
          costProvenance: { version: 1, input: source, output: source },
        })
      ).toEqual({ version: 1, input: source, output: source })
    }
  })

  it('falls back to unknown for invalid source strings', () => {
    expect(
      readCostProvenance({
        inputCost: 1,
        outputCost: 2,
        costProvenance: { version: 1, input: 'invented', output: 'reported' },
      })
    ).toEqual({ version: 1, input: 'unknown', output: 'reported' })

    expect(
      readCostProvenance({
        inputCost: 1,
        outputCost: 2,
        costProvenance: { version: 1, input: null, output: 'Estimated' },
      })
    ).toEqual({ version: 1, input: 'unknown', output: 'unknown' })
  })

  it('falls back to unknown when a known source has no valid matching cost', () => {
    expect(
      readCostProvenance({
        inputCost: '1',
        outputCost: NaN,
        costProvenance: { version: 1, input: 'reported', output: 'estimated' },
      })
    ).toEqual({ version: 1, input: 'unknown', output: 'unknown' })
  })
})

describe('summarizeSpend', () => {
  it('lands reported, estimated and unknown components in the right counters', () => {
    const summary = summarizeSpend([
      {
        inputCost: 1,
        outputCost: 2,
        totalCost: 3,
        costProvenance: { version: 1, input: 'reported', output: 'reported' },
      },
      {
        inputCost: 4,
        outputCost: 5,
        totalCost: 9,
        costProvenance: { version: 1, input: 'estimated', output: 'estimated' },
      },
      {
        inputCost: 99,
        outputCost: 99,
        totalCost: 1.5,
        costProvenance: { version: 1, input: 'unknown', output: 'unknown' },
      },
    ])

    expect(summary).toEqual({
      reported: 3,
      estimated: 9,
      unattributed: 1.5,
      reportedComponents: 2,
      estimatedComponents: 2,
      unknownComponents: 2,
    })
  })

  it('counts mixed sides independently', () => {
    const summary = summarizeSpend([
      {
        inputCost: 2,
        outputCost: 7,
        totalCost: 9,
        costProvenance: { version: 1, input: 'reported', output: 'estimated' },
      },
      {
        inputCost: 1.25,
        outputCost: 3,
        totalCost: 4.25,
        costProvenance: { version: 1, input: 'reported', output: 'unknown' },
      },
    ])

    expect(summary).toEqual({
      reported: 3.25,
      estimated: 7,
      unattributed: 3,
      reportedComponents: 2,
      estimatedComponents: 1,
      unknownComponents: 1,
    })
  })

  it('computes unattributed as totalCost minus attributed amounts', () => {
    const summary = summarizeSpend([
      {
        inputCost: 2,
        outputCost: 1,
        totalCost: 10,
        costProvenance: { version: 1, input: 'reported', output: 'reported' },
      },
      {
        inputCost: 0.5,
        outputCost: 0.25,
        totalCost: 2,
        costProvenance: { version: 1, input: 'estimated', output: 'estimated' },
      },
    ])

    expect(summary.reported).toBe(3)
    expect(summary.estimated).toBe(0.75)
    expect(summary.unattributed).toBe(8.25)
  })

  it('never lets unattributed go negative when totalCost is below the attributed amounts', () => {
    const summary = summarizeSpend([
      {
        inputCost: 2,
        outputCost: 3,
        totalCost: 0.5,
        costProvenance: { version: 1, input: 'reported', output: 'reported' },
      },
      {
        inputCost: 4,
        outputCost: null,
        totalCost: null,
        costProvenance: { version: 1, input: 'estimated', output: 'unknown' },
      },
    ])

    expect(summary.reported).toBe(5)
    expect(summary.estimated).toBe(4)
    expect(summary.unknownComponents).toBe(1)
    expect(summary.unattributed).toBe(0)
  })

  it('treats legacy runs as fully unattributed and accepts an empty list', () => {
    const legacy = summarizeSpend([
      { inputCost: 0.1, outputCost: 0.2, totalCost: 0.3 },
      { totalCost: 1.25 },
    ])
    expect(legacy).toMatchObject({
      reported: 0,
      estimated: 0,
      reportedComponents: 0,
      estimatedComponents: 0,
      unknownComponents: 4,
    })
    expect(legacy.unattributed).toBeCloseTo(1.55)
    expect(summarizeSpend([])).toEqual({
      reported: 0,
      estimated: 0,
      unattributed: 0,
      reportedComponents: 0,
      estimatedComponents: 0,
      unknownComponents: 0,
    })
  })
})

describe('costSourceLabel', () => {
  it('says Source unknown when both sides are unknown', () => {
    expect(costSourceLabel({})).toBe('Source unknown')
    expect(
      costSourceLabel({
        inputCost: 1,
        outputCost: 1,
        costProvenance: { version: 1, input: 'unknown', output: 'unknown' },
      })
    ).toBe('Source unknown')
  })

  it('labels a single known side as incomplete', () => {
    expect(
      costSourceLabel({
        inputCost: 1,
        outputCost: null,
        costProvenance: { version: 1, input: 'reported', output: 'unknown' },
      })
    ).toBe('Reported, incomplete')
    expect(
      costSourceLabel({
        inputCost: null,
        outputCost: 2,
        costProvenance: { version: 1, input: 'unknown', output: 'estimated' },
      })
    ).toBe('Estimated, incomplete')
  })

  it('labels two matching known sides without the incomplete suffix', () => {
    expect(
      costSourceLabel({
        inputCost: 1,
        outputCost: 2,
        costProvenance: { version: 1, input: 'reported', output: 'reported' },
      })
    ).toBe('Reported')
    expect(
      costSourceLabel({
        inputCost: 1,
        outputCost: 2,
        costProvenance: { version: 1, input: 'estimated', output: 'estimated' },
      })
    ).toBe('Estimated')
  })

  it('labels reported and estimated together as Mixed', () => {
    expect(
      costSourceLabel({
        inputCost: 1,
        outputCost: 2,
        costProvenance: { version: 1, input: 'reported', output: 'estimated' },
      })
    ).toBe('Mixed')
    expect(
      costSourceLabel({
        inputCost: 1,
        outputCost: 2,
        costProvenance: { version: 1, input: 'estimated', output: 'reported' },
      })
    ).toBe('Mixed')
  })
})
