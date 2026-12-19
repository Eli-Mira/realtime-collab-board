/**
 * Fractional indexing for ordered lists, in the `DOUBLE PRECISION` space the
 * `cards.position` column uses.
 *
 * Inserting between two neighbours is the midpoint of their positions, so a
 * drag-and-drop reorder is a single-row UPDATE. Doubles run out of precision
 * after enough repeated midpoints; `needsRebalance` detects that and the caller
 * re-spaces the column with `rebalancedPositions`.
 */

/** Default spacing for a fresh list (and for appending at the end). */
export const POSITION_GAP = 1024

/** Below this distance between neighbours, re-spacing the column is advised. */
export const MIN_POSITION_GAP = 1e-4

/**
 * Compute a position strictly between `prev` and `next`.
 * `null` means "no neighbour on that side" (start or end of the list).
 */
export function positionBetween(prev: number | null, next: number | null): number {
  if (prev !== null && next !== null && prev >= next) {
    throw new RangeError(`prev (${prev}) must be less than next (${next})`)
  }
  if (prev === null && next === null) return POSITION_GAP
  if (prev === null) {
    if (next === null || next <= 0) throw new RangeError('next must be positive when prev is null')
    return next / 2
  }
  if (next === null) return prev + POSITION_GAP
  return (prev + next) / 2
}

/** True when the gap is too small to keep bisecting safely. */
export function needsRebalance(prev: number | null, next: number | null): boolean {
  if (prev === null || next === null) return false
  return next - prev < MIN_POSITION_GAP
}

/** Evenly spaced positions for `count` items, e.g. after a rebalance. */
export function rebalancedPositions(count: number): number[] {
  if (!Number.isInteger(count) || count < 0) throw new RangeError('count must be a non-negative integer')
  return Array.from({ length: count }, (_, index) => (index + 1) * POSITION_GAP)
}

/** Position for inserting at `index` in an already sorted list. */
export function insertPosition(items: readonly { position: number }[], index: number): number {
  if (!Number.isInteger(index) || index < 0 || index > items.length) {
    throw new RangeError(`index ${index} out of bounds for ${items.length} items`)
  }
  const prev = index > 0 ? (items[index - 1]?.position ?? null) : null
  const next = index < items.length ? (items[index]?.position ?? null) : null
  return positionBetween(prev, next)
}

/**
 * Positions for a list after inserting one item at `index`, in list order.
 * The inserted slot normally gets the midpoint of its neighbours; when that
 * gap is exhausted the whole list is re-spaced instead, so repeated midpoint
 * inserts can never silently collapse to equal doubles.
 */
export function insertPositions(items: readonly { position: number }[], index: number): number[] {
  if (!Number.isInteger(index) || index < 0 || index > items.length) {
    throw new RangeError(`index ${index} out of bounds for ${items.length} items`)
  }
  const prev = index > 0 ? (items[index - 1]?.position ?? null) : null
  const next = index < items.length ? (items[index]?.position ?? null) : null
  if (needsRebalance(prev, next)) return rebalancedPositions(items.length + 1)
  const position = insertPosition(items, index)
  return [
    ...items.slice(0, index).map((item) => item.position),
    position,
    ...items.slice(index).map((item) => item.position),
  ]
}

/** Stable comparator: position first, id as the deterministic tie-break. */
export function byPosition<T extends { position: number; id: string }>(a: T, b: T): number {
  if (a.position !== b.position) return a.position - b.position
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}
