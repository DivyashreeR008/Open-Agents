// Token counts in session spend are either reported by the provider
// (usageSource 'reported') or estimated from text length. These helpers keep
// the two distinguishable wherever spend is listed.

/**
 * How many runs use estimated token counts. Runs recorded before reported
 * usage was kept have no usageSource and were always estimated.
 */
export function countEstimatedRuns(runs) {
  return (Array.isArray(runs) ? runs : []).filter((run) => run?.usageSource !== 'reported').length
}

/** One sentence saying which token counts are estimates, or null if none are. */
export function describeEstimatedRuns(runs) {
  const estimated = countEstimatedRuns(runs)
  if (estimated === 0) return null
  if (estimated === runs.length) {
    return 'Token counts are estimates (about 4 characters per token).'
  }
  return `${estimated} of ${runs.length} runs use estimated token counts (about 4 characters per token). The others use counts reported by the provider.`
}
