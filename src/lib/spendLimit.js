export const MAX_SPEND_LIMIT = 1_000_000

/**
 * A usable limit is a finite amount of dollars above zero and at most MAX_SPEND_LIMIT.
 * Numbers and numeric strings are accepted; everything else means "no limit".
 *
 * @returns {number|null}
 */
export function normalizeSpendLimit(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || numeric <= 0 || numeric > MAX_SPEND_LIMIT) return null
  return numeric
}

